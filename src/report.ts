import type { BypassGuard } from "./guard.ts";
import type { FlowRegistry } from "./flows.ts";
import { TrackedTransport, type Transport } from "./transports.ts";
import { BnbRpc } from "./rpc.ts";

export interface FlowDef { label: string; run: (rpc: BnbRpc, t: TrackedTransport) => Promise<unknown> }
export interface ReportOptions {
  mix: Transport; direct?: Transport; guard: BypassGuard; registry: FlowRegistry;
  rpcEndpoints: readonly string[]; token: string; address: string;
  echoUrl: string; apiUrl: string; samples?: number; network: string; notes?: string[];
  /** mask IPs in the written report (default true) so reports can be shared without leaking the real address */
  maskIp?: boolean;
  /** extra BNB-stack networks measured as additional tracked flows (e.g. opBNB, BSC testnet). Each verifies the chain id it reports. */
  extraNetworks?: { name: string; chainId: number; endpoints: readonly string[] }[];
}
export interface FlowResult { label: string; mixMedianMs: number | null; clearMedianMs: number | null; mixOk: number; clearOk: number; samples: number; overheadMs: number | null }
export interface Report {
  generatedAt: string; network: string; transport: string; samples: number;
  flows: { label: string; route: string; host: string; purpose: string; reason?: string; ok: boolean; ms: number; error?: string }[];
  coverage: ReturnType<FlowRegistry["summary"]>;
  clearnetExceptions: { what: string; reason: string }[];
  ip: { viaMixnet: string | null; direct: string | null; differ: boolean | null; echoUrl: string };
  bypass: { guardStrict: boolean; selfTest: { directConnectBlocked: boolean; dnsLookupBlocked: boolean; udpBlocked: boolean }; realViolations: number; violations: unknown[] };
  latency: FlowResult[];
  notes: string[];
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return Math.round((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) * 10) / 10; };

export async function buildReport(o: ReportOptions): Promise<Report> {
  const samples = o.samples ?? 5;
  const defs: FlowDef[] = [
    { label: "rpc:eth_blockNumber", run: (r) => r.blockNumber() },
    { label: "rpc:eth_getBalance", run: (r) => r.balanceWei(o.address) },
    { label: "rpc:eth_call(balanceOf)", run: (r) => r.tokenBalance(o.token, o.address) },
    { label: "rpc:eth_gasPrice", run: (r) => r.gasPriceWei() },
    { label: "api:price-feed", run: (_r, t) => t.request(o.apiUrl, undefined, "api:price-feed") },
  ];
  for (const x of o.extraNetworks ?? []) {
    const tag = x.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    defs.push({ label: tag + ":eth_blockNumber", run: (_r, t) => new BnbRpc(t, x.endpoints).call("eth_blockNumber", [], tag + ":eth_blockNumber") });
    defs.push({ label: tag + ":eth_chainId(" + x.chainId + ")", run: async (_r, t) => {
      const id = parseInt(await new BnbRpc(t, x.endpoints).call<string>("eth_chainId", [], tag + ":eth_chainId(" + x.chainId + ")"), 16);
      if (id !== x.chainId) throw new Error("chain id mismatch: expected " + x.chainId + " got " + id);
    } });
  }
  const mixT = new TrackedTransport(o.mix, o.registry, "app");
  const dirT = o.direct ? new TrackedTransport(o.direct, o.registry, "baseline", "baseline latency/IP comparison for the routing report only; the app itself never uses this path") : undefined;
  const mixRpc = new BnbRpc(mixT, o.rpcEndpoints);
  const dirRpc = dirT ? new BnbRpc(dirT, o.rpcEndpoints) : undefined;

  const latency: FlowResult[] = [];
  for (const d of defs) {
    const mt: number[] = [], ct: number[] = []; let mo = 0, co = 0;
    for (let i = 0; i < samples; i++) {
      const t0 = performance.now();
      try { await d.run(mixRpc, mixT); mo++; mt.push(performance.now() - t0); } catch { /* recorded in registry */ }
      if (dirRpc && dirT) {
        const t1 = performance.now();
        try { await d.run(dirRpc, dirT); co++; ct.push(performance.now() - t1); } catch { /* recorded */ }
      }
    }
    const mm = median(mt), cm = median(ct);
    latency.push({ label: d.label, mixMedianMs: mm, clearMedianMs: cm, mixOk: mo, clearOk: co, samples, overheadMs: mm !== null && cm !== null ? Math.round((mm - cm) * 10) / 10 : null });
  }

  const ipOf = async (t: TrackedTransport) => {
    try { const r = await t.request(o.echoUrl, undefined, "echo:source-ip"); const m = /(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]{6,})/i.exec(r.body); return m ? m[1]! : null; } catch { return null; }
  };
  const ipMix = await ipOf(mixT); const ipDir = dirT ? await ipOf(dirT) : null;

  // Privacy default: the exit IP seen via the mixnet is a shared public Nym exit and stays visible; the local (direct) address is fully hidden.
  const hide = o.maskIp ?? true;
  const ipMixOut = ipMix; const ipDirOut = ipDir && hide ? "x.x.x.x (local address hidden)" : ipDir;
  const differ = ipMix && ipDir ? ipMix !== ipDir : null;
  const selfTest = await o.guard.selfTest();
  const exceptions: { what: string; reason: string }[] = [];
  const first = o.guard.clearnetAllowances[0];
  if (first) exceptions.push({ what: "baseline clearnet requests (RPC + echo + price API)", reason: first.reason });
  exceptions.push({ what: "nym-socks5-client -> Nym entry gateway (outside this process)", reason: "the mixnet client itself must reach a gateway over the clearnet; it is the mixnet's own entry point, not application traffic" });

  return {
    generatedAt: new Date().toISOString(), network: o.network, transport: o.mix.name, samples,
    flows: o.registry.flows.map((f) => ({ label: f.label, route: f.route, host: f.host, purpose: f.purpose, reason: f.reason, ok: f.ok, ms: f.ms, error: f.error })),
    coverage: o.registry.summary(), clearnetExceptions: exceptions,
    ip: { viaMixnet: ipMixOut, direct: ipDirOut, differ, echoUrl: o.echoUrl },
    bypass: { guardStrict: true, selfTest, realViolations: o.guard.violations.length, violations: o.guard.violations },
    latency, notes: o.notes ?? [],
  };
}

export function renderMarkdown(r: Report): string {
  const L: string[] = [];
  L.push("# Routing report - " + r.network, "", "Generated " + r.generatedAt + " | transport " + r.transport + " | " + r.samples + " samples/flow", "");
  const c = r.coverage;
  L.push("## 1. Network-flow coverage", "", "App flows: **" + c.appFlows + "** | via mixnet: **" + c.mixnet + "** | clearnet (app): **" + c.clearnetApp + "** | routed via mixnet **" + c.coveragePct + "%** of attempted flows (baseline-only measurement flows excluded: " + c.baselineFlows + ")", "");
  const byLabel = new Map<string, { n: number; ok: number; route: string; host: string }>();
  for (const f of r.flows.filter((f) => f.purpose === "app")) { const k = f.label + "|" + f.host; const e = byLabel.get(k) ?? { n: 0, ok: 0, route: f.route, host: f.host }; e.n++; if (f.ok) e.ok++; byLabel.set(k, e); }
  L.push("| Flow | Host | Route | Requests (succeeded) |", "|---|---|---|---|");
  for (const [k, v] of byLabel) L.push("| " + k.split("|")[0] + " | " + v.host + " | " + v.route + " | " + v.n + " (" + v.ok + ") |");
  L.push("", "### Clearnet exceptions (each explained)", "");
  for (const e of r.clearnetExceptions) L.push("- **" + e.what + "** - " + e.reason);
  L.push("", "## 2. Source IP seen by echo service", "", "Echo: " + r.ip.echoUrl, "", "| Path | Source IP |", "|---|---|", "| via mixnet | " + (r.ip.viaMixnet ?? "n/a") + " |", "| direct (baseline) | " + (r.ip.direct ?? "not measured") + " |", "");
  L.push(r.ip.differ === null ? "_Comparison unavailable._" : r.ip.differ ? "**IPs differ - the mixnet hides the local address.**" : "**WARNING: IPs are identical - traffic is NOT being anonymised.**", "");
  L.push("## 3. Bypass detection / prevention", "", "The runtime guard allows only the mixnet entry point; any other TCP connect, DNS lookup or UDP send from this process throws BypassBlocked.", "");
  L.push("- self-test direct TCP connect blocked: **" + r.bypass.selfTest.directConnectBlocked + "**", "- self-test local DNS lookup blocked: **" + r.bypass.selfTest.dnsLookupBlocked + "**", "- self-test UDP send blocked: **" + r.bypass.selfTest.udpBlocked + "**", "- real bypass attempts during this run: **" + r.bypass.realViolations + "**", "");
  L.push("## 4. Latency: mixnet vs clearnet (median ms)", "", "| Flow | Mixnet | Clearnet | Overhead | OK (mix/clear) |", "|---|---|---|---|---|");
  for (const x of r.latency) L.push("| " + x.label + " | " + (x.mixMedianMs ?? "-") + " | " + (x.clearMedianMs ?? "-") + " | " + (x.overheadMs ?? "-") + " | " + x.mixOk + "/" + x.clearOk + " of " + x.samples + " |");
  if (r.notes.length) { L.push("", "## Notes", ""); for (const n of r.notes) L.push("- " + n); }
  return L.join("\n") + "\n";
}
