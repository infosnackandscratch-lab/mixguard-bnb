// Runs in a CHILD process so the test process's bypass guard never sees these sockets.
// Starts: JSON-RPC (HTTP), JSON-RPC (HTTPS, self-signed), IP-echo, and a SOCKS5 proxy that dials out from 127.0.0.2
// (so an echo service sees a DIFFERENT source ip via the proxy than directly, like a mixnet exit would).
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const key = readFileSync(join(here, "fixtures/key.pem")); const cert = readFileSync(join(here, "fixtures/cert.pem"));

const rpcHandler: http.RequestListener = (req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
    if (req.url === "/echo") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ ip: req.socket.remoteAddress?.replace("::ffff:", "") })); }
    if (req.url === "/price") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ binancecoin: { usd: 612.5 } })); }
    const j = JSON.parse(b || "{}") as { id: number; method: string; params: unknown[] };
    const r: Record<string, unknown> = { eth_chainId: "0x38", eth_blockNumber: "0x2faf080", eth_gasPrice: "0x12a05f200", eth_getBalance: "0xde0b6b3a7640000", eth_call: "0x" + (5n * 10n ** 18n).toString(16).padStart(64, "0"), eth_getTransactionCount: "0x7" };
    res.setHeader("content-type", "application/json");
    if (j.method === "eth_sendRawTransaction") return res.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: "0x" + "ab".repeat(32) }));
    if (!(j.method in r)) return res.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, error: { code: -32601, message: "method not found" } }));
    res.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: r[j.method] }));
  });
};
const httpSrv = http.createServer(rpcHandler);
const httpsSrv = https.createServer({ key, cert }, rpcHandler);

// SOCKS5 proxy (no auth, CONNECT, domain/ipv4 ATYP). Every requested host is recorded; hostnames are mapped to loopback.
const seenHosts: string[] = [];
const socks = net.createServer((c) => {
  c.once("data", (g) => {
    if (g[0] !== 5) return c.destroy();
    c.write(Buffer.from([5, 0]));
    c.once("data", (q) => {
      const atyp = q[3]; let host: string, off: number;
      if (atyp === 3) { const l = q[4]!; host = q.subarray(5, 5 + l).toString(); off = 5 + l; }
      else if (atyp === 1) { host = [...q.subarray(4, 8)].join("."); off = 8; }
      else return c.destroy();
      const port = q.readUInt16BE(off);
      seenHosts.push(host + ":" + port);
      const target = host === "localhost" || host.endsWith(".test") ? "127.0.0.1" : host;
      const up = net.connect({ host: target, port, localAddress: "127.0.0.2" });
      up.once("connect", () => { c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); c.pipe(up); up.pipe(c); });
      up.once("error", () => { c.write(Buffer.from([5, 5, 0, 1, 0, 0, 0, 0, 0, 0])); c.destroy(); });
      c.once("error", () => up.destroy()); up.once("close", () => c.destroy());
    });
  });
});
const ctl = http.createServer((_q, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(seenHosts)); });

const listen = (s: net.Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as net.AddressInfo).port)));
const ports = { http: await listen(httpSrv), https: await listen(httpsSrv), socks: await listen(socks), ctl: await listen(ctl) };
console.log(JSON.stringify(ports));
process.stdin.resume(); process.stdin.on("end", () => process.exit(0));
