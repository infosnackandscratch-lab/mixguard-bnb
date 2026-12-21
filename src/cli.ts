#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { BypassGuard } from "./guard.ts";
import { FlowRegistry } from "./flows.ts";
import { Socks5MixnetTransport, MixFetchTransport, DirectTransport, type Transport } from "./transports.ts";
import { NETWORKS, formatUnits, type NetworkName } from "./rpc.ts";
import { buildReport, renderMarkdown } from "./report.ts";
import { createMixguard } from "./index.ts";

const argv = process.argv.slice(2);
const cmd = argv[0] ?? "help";
const flag = (n: string, d?: string) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const has = (n: string) => argv.includes("--" + n);
const network = (flag("network", "bsc") as NetworkName);
const [ph, pp] = (flag("proxy", "127.0.0.1:1080") as string).split(":");
const proxy = { host: ph!, port: Number(pp) };
const mode = (flag("mode", "socks5") as "socks5" | "mixfetch");
const rpcOverride = flag("rpc") ? [flag("rpc") as string] : undefined;

const HELP = [
  "mixguard - BNB Chain wallet/agent RPC over the Nym mixnet, with bypass guard + routing report",
  "",
  "  mixguard report  [--network bsc|bsc-testnet|opbnb] [--no-extra] [--samples 5] [--out reports] [--no-baseline] [--show-ip] [--address 0x..] [--rpc URL]",
  "  mixguard block | gas | chain",
  "  mixguard balance <address>          BNB balance",
  "  mixguard token <token> <address>    BEP-20 balance (18 decimals shown)",
  "  mixguard broadcast <rawTxHex>       send an already-signed tx (no keys ever enter this tool)",
  "  mixguard selftest                   prove the bypass guard blocks direct TCP / DNS / UDP",
  "",
  "options: --proxy host:port (default 127.0.0.1:1080, the nym-socks5-client)   --mode socks5|mixfetch",
].join("\n");

async function main() {
  if (cmd === "help" || cmd === "--help") { console.log(HELP); return; }
  if (cmd === "selftest") {
    const g = new BypassGuard([proxy], true); g.install();
    const r = await g.selfTest(); g.uninstall(); console.log(JSON.stringify(r, null, 2));
    process.exit(r.directConnectBlocked && r.dnsLookupBlocked && r.udpBlocked ? 0 : 1);
  }
  if (cmd === "report") {
    const net = NETWORKS[network];
    const registry = new FlowRegistry();
    const guard = new BypassGuard(mode === "socks5" ? [proxy] : [], mode === "socks5");
    guard.install();
    const mix: Transport = mode === "socks5" ? new Socks5MixnetTransport(proxy) : new MixFetchTransport();
    const direct = has("no-baseline") ? undefined : new DirectTransport(guard, "baseline comparison for the routing report");
    const rep = await buildReport({
      mix, direct, guard, registry, network: net.name, rpcEndpoints: rpcOverride ?? net.rpc,
      extraNetworks: has("no-extra") ? [] : (["opbnb", "bsc-testnet"] as NetworkName[]).filter((k) => k !== network).map((k) => ({ name: NETWORKS[k].name, chainId: NETWORKS[k].chainId, endpoints: NETWORKS[k].rpc })), token: net.usdt,
      address: flag("address", "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c") as string,
      echoUrl: flag("echo", "https://api.ipify.org?format=json") as string,
      apiUrl: flag("api", "https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd") as string,
      samples: Number(flag("samples", "5")), maskIp: !has("show-ip"),
      notes: mode === "mixfetch" ? ["mix-fetch mode: the in-process WASM client opens its own connection to a Nym gateway, which the guard can only audit, not block."] : [],
    });
    guard.uninstall();
    const out = flag("out", "reports") as string; mkdirSync(out, { recursive: true });
    writeFileSync(out + "/routing-report.json", JSON.stringify(rep, null, 2));
    writeFileSync(out + "/routing-report.md", renderMarkdown(rep));
    console.log(renderMarkdown(rep)); console.log("written to " + out + "/routing-report.{md,json}");
    return;
  }
  const m = createMixguard({ network, proxy, mode, rpc: rpcOverride });
  try {
    if (cmd === "block") console.log(await m.rpc.blockNumber());
    else if (cmd === "chain") console.log(await m.rpc.chainId());
    else if (cmd === "gas") console.log(formatUnits(await m.rpc.gasPriceWei(), 9, 3) + " gwei");
    else if (cmd === "balance") console.log(formatUnits(await m.rpc.balanceWei(argv[1]!)) + " BNB");
    else if (cmd === "token") console.log(formatUnits(await m.rpc.tokenBalance(argv[1]!, argv[2]!)));
    else if (cmd === "broadcast") console.log(await m.rpc.sendRaw(argv[1]!));
    else { console.log(HELP); process.exitCode = 2; }
    console.error(JSON.stringify(m.registry.summary()));
  } finally { m.close(); }
}
main().catch((e) => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
