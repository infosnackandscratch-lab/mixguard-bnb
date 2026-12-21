export * from "./http.ts";
export * from "./socks5.ts";
export * from "./flows.ts";
export * from "./guard.ts";
export * from "./transports.ts";
export * from "./rpc.ts";
export * from "./report.ts";

import { BypassGuard } from "./guard.ts";
import { FlowRegistry } from "./flows.ts";
import { Socks5MixnetTransport, MixFetchTransport, TrackedTransport, type Transport } from "./transports.ts";
import { BnbRpc, NETWORKS, type NetworkName } from "./rpc.ts";

export interface MixguardOptions { network?: NetworkName; proxy?: { host: string; port: number }; mode?: "socks5" | "mixfetch"; rpc?: string[]; strict?: boolean }

/** One-call setup: installs the bypass guard (only the mixnet entry point is reachable) and returns a tracked BNB RPC client. */
export function createMixguard(o: MixguardOptions = {}) {
  const net = NETWORKS[o.network ?? "bsc"];
  const proxy = o.proxy ?? { host: "127.0.0.1", port: 1080 };
  const mode = o.mode ?? "socks5";
  const registry = new FlowRegistry();
  const inner: Transport = mode === "socks5" ? new Socks5MixnetTransport(proxy) : new MixFetchTransport();
  // socks5: the only allowed destination is the local proxy. mix-fetch: connections to Nym gateways are made by the WASM client and are audited (non-strict).
  const guard = new BypassGuard(mode === "socks5" ? [proxy] : [], mode === "socks5" ? (o.strict ?? true) : false);
  guard.install();
  const transport = new TrackedTransport(inner, registry, "app");
  const rpc = new BnbRpc(transport, o.rpc ?? net.rpc);
  return { rpc, transport, registry, guard, network: net, close: () => guard.uninstall() };
}
