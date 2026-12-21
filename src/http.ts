import net from "node:net";
import tls from "node:tls";

export interface HttpResult { status: number; headers: Record<string, string>; body: string }
export type Connector = (host: string, port: number) => Promise<net.Socket>;

export interface HttpOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  connect: Connector;
  /** extra TLS options (tests use a self-signed CA) */
  tls?: tls.ConnectionOptions;
  timeoutMs?: number;
}

/** Minimal HTTP/1.1 client over an arbitrary socket factory. No DNS is done locally: the connector gets the hostname. */
export async function httpRequest(rawUrl: string, o: HttpOptions): Promise<HttpResult> {
  const u = new URL(rawUrl);
  const https = u.protocol === "https:";
  const port = u.port ? Number(u.port) : https ? 443 : 80;
  const timeoutMs = o.timeoutMs ?? 30_000;
  let sock: net.Socket = await withTimeout(o.connect(u.hostname, port), timeoutMs, "connect");
  if (https) {
    const t = tls.connect({ socket: sock, servername: u.hostname, ...(o.tls ?? {}) });
    await withTimeout(new Promise<void>((res, rej) => { t.once("secureConnect", () => res()); t.once("error", rej); }), timeoutMs, "tls");
    sock = t;
  }
  const body = o.body ?? "";
  const headers: Record<string, string> = {
    Host: u.host, "User-Agent": "mixguard-bnb/0.1", Accept: "*/*", "Accept-Encoding": "identity", Connection: "close",
    ...(body ? { "Content-Length": String(Buffer.byteLength(body)) } : {}),
    ...(o.headers ?? {}),
  };
  const head = `${o.method ?? (body ? "POST" : "GET")} ${u.pathname}${u.search} HTTP/1.1\r\n` +
    Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n";
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((res, rej) => {
    sock.on("data", (d) => chunks.push(d as Buffer));
    sock.once("end", () => res(Buffer.concat(chunks)));
    sock.once("close", () => res(Buffer.concat(chunks)));
    sock.once("error", rej);
  });
  sock.write(head + body);
  const raw = await withTimeout(done, timeoutMs, "response");
  sock.destroy();
  return parseResponse(raw);
}

export function parseResponse(raw: Buffer): HttpResult {
  const sep = raw.indexOf("\r\n\r\n");
  if (sep < 0) throw new Error("malformed HTTP response");
  const lines = raw.subarray(0, sep).toString("latin1").split("\r\n");
  const m = /^HTTP\/1\.[01] (\d{3})/.exec(lines[0] ?? "");
  if (!m) throw new Error("malformed HTTP status line");
  const headers: Record<string, string> = {};
  for (const l of lines.slice(1)) { const i = l.indexOf(":"); if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  let payload = raw.subarray(sep + 4);
  if ((headers["transfer-encoding"] ?? "").toLowerCase().includes("chunked")) payload = dechunk(payload);
  else if (headers["content-length"]) payload = payload.subarray(0, Number(headers["content-length"]));
  return { status: Number(m[1]), headers, body: payload.toString("utf8") };
}

function dechunk(b: Buffer): Buffer {
  const out: Buffer[] = []; let p = 0;
  while (p < b.length) {
    const e = b.indexOf("\r\n", p); if (e < 0) break;
    const size = parseInt(b.subarray(p, e).toString("latin1").split(";")[0]!, 16);
    if (!Number.isFinite(size) || size === 0) break;
    out.push(b.subarray(e + 2, e + 2 + size)); p = e + 2 + size + 2;
  }
  return Buffer.concat(out);
}

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`timeout: ${what} after ${ms}ms`)), ms); })]).finally(() => clearTimeout(t));
}
