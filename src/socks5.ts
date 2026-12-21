import net from "node:net";
import type { Connector } from "./http.ts";

/** SOCKS5 CONNECT with *remote* DNS (ATYP=domain): the hostname never gets resolved on this machine, so no DNS leak. */
export function socks5Connector(proxyHost = "127.0.0.1", proxyPort = 1080): Connector {
  return (host, port) => new Promise<net.Socket>((resolve, reject) => {
    const s = net.connect({ host: proxyHost, port: proxyPort });
    let stage: "greet" | "reply" = "greet";
    let buf = Buffer.alloc(0);
    const fail = (e: Error) => { s.destroy(); reject(e); };
    s.once("error", fail);
    s.on("connect", () => s.write(Buffer.from([0x05, 0x01, 0x00])));
    const onData = (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (stage === "greet") {
        if (buf.length < 2) return;
        if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error("SOCKS5: proxy refused no-auth method"));
        buf = buf.subarray(2); stage = "reply";
        const hb = Buffer.from(host, "utf8");
        if (hb.length > 255) return fail(new Error("hostname too long"));
        const req = Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, hb.length]), hb, Buffer.from([port >> 8, port & 0xff])]);
        s.write(req);
      }
      if (stage === "reply") {
        if (buf.length < 4) return;
        const atyp = buf[3];
        const need = atyp === 1 ? 10 : atyp === 4 ? 22 : atyp === 3 ? 7 + (buf[4] ?? 0) : 4;
        if (buf.length < need) return;
        if (buf[1] !== 0) return fail(new Error(`SOCKS5 connect failed, reply code ${buf[1]}`));
        s.off("data", onData); s.off("error", fail);
        const rest = buf.subarray(need);
        if (rest.length) s.unshift(rest);
        resolve(s);
      }
    };
    s.on("data", onData);
  });
}
