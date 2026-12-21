import net from "node:net";
import type tls from "node:tls";
import { httpRequest, type HttpResult } from "./http.ts";
import { socks5Connector } from "./socks5.ts";
import type { BypassGuard } from "./guard.ts";
import type { FlowRegistry, Route } from "./flows.ts";

export interface Req { method?: string; headers?: Record<string, string>; body?: string }
export interface Transport { readonly name: string; readonly route: Route; request(url: string, req?: Req, label?: string): Promise<HttpResult> }

/** Route through nym-socks5-client (default 127.0.0.1:1080). Remote DNS, so nothing resolves locally. */
export class Socks5MixnetTransport implements Transport {
  readonly name = "nym-socks5"; readonly route = "mixnet" as const;
  private proxy: { host: string; port: number }; private tlsOpts?: tls.ConnectionOptions; private timeoutMs: number;
  constructor(proxy = { host: "127.0.0.1", port: 1080 }, tlsOpts?: tls.ConnectionOptions, timeoutMs = 60_000) { this.proxy = proxy; this.tlsOpts = tlsOpts; this.timeoutMs = timeoutMs; }
  request(url: string, req: Req = {}) {
    return httpRequest(url, { ...req, connect: socks5Connector(this.proxy.host, this.proxy.port), tls: this.tlsOpts, timeoutMs: this.timeoutMs });
  }
}

/** Route through @nymproject/mix-fetch (in-process WASM mixnet client). Optional dependency, loaded lazily. */
export class MixFetchTransport implements Transport {
  readonly name = "nym-mix-fetch"; readonly route = "mixnet" as const;
  private ready?: Promise<(u: string, i?: unknown) => Promise<Response>>;
  private load() {
    this.ready ??= (async () => {
      const spec = "@nymproject/mix-fetch";
      const mod: any = await import(spec);
      await mod.setupMixTunnel();
      return mod.mixFetch as (u: string, i?: unknown) => Promise<Response>;
    })();
    return this.ready;
  }
  async request(url: string, req: Req = {}): Promise<HttpResult> {
    const f = await this.load();
    const res = await f(url, { method: req.method, headers: req.headers, body: req.body });
    const headers: Record<string, string> = {}; res.headers.forEach((v, k) => { headers[k] = v; });
    return { status: res.status, headers, body: await res.text() };
  }
}

/** Plain clearnet. Only usable inside guard.allowClearnet(); exists for the baseline comparison in the routing report. */
export class DirectTransport implements Transport {
  readonly name = "direct"; readonly route = "clearnet" as const;
  private guard: BypassGuard; private reason: string; private tlsOpts?: tls.ConnectionOptions;
  constructor(guard: BypassGuard, reason: string, tlsOpts?: tls.ConnectionOptions) { this.guard = guard; this.reason = reason; this.tlsOpts = tlsOpts; }
  request(url: string, req: Req = {}) {
    return this.guard.allowClearnet(this.reason, () => httpRequest(url, {
      ...req, tls: this.tlsOpts, timeoutMs: 30_000,
      connect: (h, p) => new Promise<net.Socket>((res, rej) => { const s = net.connect({ host: h, port: p }); s.once("connect", () => res(s)); s.once("error", rej); }),
    }));
  }
}

/** Wraps a transport so every request is recorded as a labelled flow. */
export class TrackedTransport implements Transport {
  private inner: Transport; private reg: FlowRegistry; private purpose: "app" | "baseline"; private reason?: string;
  constructor(inner: Transport, reg: FlowRegistry, purpose: "app" | "baseline" = "app", reason?: string) { this.inner = inner; this.reg = reg; this.purpose = purpose; this.reason = reason; }
  get name() { return this.inner.name; }
  get route() { return this.inner.route; }
  async request(url: string, req?: Req, label = "http") {
    const u = new URL(url); const t0 = performance.now();
    const rec = (ok: boolean, status?: number, error?: string) => this.reg.record({
      label, host: u.hostname, port: u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80, route: this.inner.route, purpose: this.purpose,
      reason: this.inner.route === "clearnet" ? (this.reason ?? "clearnet transport") : undefined, ok, ms: Math.round((performance.now() - t0) * 10) / 10, status, error,
    });
    try { const r = await this.inner.request(url, req); rec(r.status >= 200 && r.status < 300, r.status); return r; }
    catch (e) { rec(false, undefined, String((e as Error).message)); throw e; }
  }
}
