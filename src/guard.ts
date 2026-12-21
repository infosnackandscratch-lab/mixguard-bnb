import net from "node:net";
import dns from "node:dns";
import dgram from "node:dgram";
import { AsyncLocalStorage } from "node:async_hooks";

export class BypassBlocked extends Error {
  kind: string; target: string;
  constructor(kind: string, target: string) { super(`BYPASS BLOCKED: ${kind} to ${target} is not routed through the mixnet`); this.kind = kind; this.target = target; }
}
export interface Violation { kind: string; target: string; at: string; blocked: boolean }

/**
 * Runtime bypass guard. While installed, the ONLY outbound destination allowed is the local mixnet entry point
 * (SOCKS5 proxy of nym-socks5-client). Any other TCP connect, DNS lookup or UDP send from this process is recorded
 * and (strict mode) rejected. A clearnet baseline measurement must opt in explicitly via allowClearnet(reason, fn).
 */
export class BypassGuard {
  violations: Violation[] = [];
  private als = new AsyncLocalStorage<{ reason: string }>();
  private installed = false;
  private orig: { connect?: typeof net.Socket.prototype.connect; lookup?: typeof dns.lookup; send?: typeof dgram.Socket.prototype.send; fetch?: typeof globalThis.fetch } = {};
  clearnetAllowances: { reason: string; at: string }[] = [];
  private allowed: Array<{ host: string; port: number }>;
  private strict: boolean;
  constructor(allowed: Array<{ host: string; port: number }>, strict = true) { this.allowed = allowed; this.strict = strict; }

  private isAllowed(host: string | undefined, port: number | undefined) {
    return this.allowed.some((a) => a.port === port && (host === a.host || (a.host === "127.0.0.1" && host === "localhost")));
  }
  private check(kind: string, target: string, ok: boolean) {
    if (ok || this.als.getStore()) return;
    this.violations.push({ kind, target, at: new Date().toISOString(), blocked: this.strict });
    if (this.strict) throw new BypassBlocked(kind, target);
  }

  install() {
    if (this.installed) return; this.installed = true;
    const self = this;
    this.orig.connect = net.Socket.prototype.connect;
    net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
      // net.connect() hands Socket#connect a pre-normalised [options, cb] array
      const a0 = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
      let host: string | undefined, port: number | undefined, path: string | undefined;
      if (a0 && typeof a0 === "object") { const o = a0 as { host?: string; port?: number; path?: string }; host = o.host ?? "localhost"; port = o.port; path = o.path; }
      else if (typeof a0 === "number") { port = a0; host = typeof args[1] === "string" ? args[1] : "localhost"; }
      else if (typeof a0 === "string") path = a0;
      const target = path ? `unix:${path}` : `${host}:${port}`;
      try { self.check("tcp-connect", target, !path && self.isAllowed(host, port)); }
      catch (e) { queueMicrotask(() => this.destroy(e as Error)); return this; }
      return (self.orig.connect as Function).apply(this, args);
    } as typeof net.Socket.prototype.connect;

    this.orig.lookup = dns.lookup;
    dns.lookup = ((host: string, ...rest: unknown[]) => {
      const cb = rest[rest.length - 1] as (e: Error | null, ...r: unknown[]) => void;
      try { self.check("dns-lookup", host, false); } catch (e) { queueMicrotask(() => cb(e as Error)); return {} as dns.LookupAddress; }
      return (self.orig.lookup as Function)(host, ...rest);
    }) as typeof dns.lookup;

    // globalThis.fetch is wrapped too: undici keeps pooled keep-alive sockets, so a connect-level hook alone would miss reused connections.
    this.orig.fetch = globalThis.fetch;
    globalThis.fetch = ((input: unknown, init?: unknown) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as { url?: string }).url ?? "unknown";
      try { self.check("fetch", url, false); } catch (e) { return Promise.reject(e); }
      const call = () => (self.orig.fetch as Function)(input, init);
      return self.als.getStore() ? call() : self.als.run({ reason: "audited-fetch" }, call); // audit mode: already recorded, don't double count the inner connect
    }) as typeof globalThis.fetch;

    this.orig.send = dgram.Socket.prototype.send;
    dgram.Socket.prototype.send = function (this: dgram.Socket, ...args: unknown[]) {
      self.check("udp-send", "udp", false);
      return (self.orig.send as Function).apply(this, args);
    } as typeof dgram.Socket.prototype.send;
  }

  uninstall() {
    if (!this.installed) return; this.installed = false;
    if (this.orig.connect) net.Socket.prototype.connect = this.orig.connect;
    if (this.orig.lookup) dns.lookup = this.orig.lookup;
    if (this.orig.send) dgram.Socket.prototype.send = this.orig.send;
    if (this.orig.fetch) globalThis.fetch = this.orig.fetch;
  }

  /** Explicitly permitted clearnet window (baseline measurement only). Recorded in the report with its reason. */
  allowClearnet<T>(reason: string, fn: () => Promise<T>): Promise<T> {
    this.clearnetAllowances.push({ reason, at: new Date().toISOString() });
    return this.als.run({ reason }, fn);
  }

  /** Self-test used by the routing report: tries a raw direct connection and a DNS lookup; both MUST be blocked. */
  async selfTest(): Promise<{ directConnectBlocked: boolean; dnsLookupBlocked: boolean; udpBlocked: boolean }> {
    const before = this.violations.length;
    const wasStrict = this.strict; this.strict = true;
    const res = { directConnectBlocked: false, dnsLookupBlocked: false, udpBlocked: false };
    try {
      await new Promise<void>((resolve) => {
        const s = net.connect({ host: "192.0.2.1", port: 443 });
        s.once("error", (e) => { res.directConnectBlocked = e instanceof BypassBlocked; resolve(); });
        s.once("connect", () => { s.destroy(); resolve(); });
      });
      await new Promise<void>((resolve) => dns.lookup("selftest.invalid", (e) => { res.dnsLookupBlocked = e instanceof BypassBlocked; resolve(); }));
      try { const u = dgram.createSocket("udp4"); try { u.send(Buffer.from("x"), 9, "192.0.2.1"); } finally { u.close(); } } catch (e) { res.udpBlocked = e instanceof BypassBlocked; }
    } finally {
      this.strict = wasStrict;
      this.violations.splice(before); // self-test attempts are not real leaks
    }
    return res;
  }
}
