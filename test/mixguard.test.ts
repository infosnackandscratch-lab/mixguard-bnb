import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { parseResponse } from "../src/http.ts";
import { socks5Connector } from "../src/socks5.ts";
import { httpRequest } from "../src/http.ts";
import { BypassGuard, BypassBlocked } from "../src/guard.ts";
import { FlowRegistry } from "../src/flows.ts";
import { Socks5MixnetTransport, DirectTransport, TrackedTransport } from "../src/transports.ts";
import { BnbRpc, formatUnits, NETWORKS } from "../src/rpc.ts";
import { buildReport, renderMarkdown } from "../src/report.ts";
import { startInfra, CA, type Infra } from "./helpers/infra.ts";

let infra: Infra;
before(async () => { infra = await startInfra(); });
after(() => infra.stop());

const proxy = () => ({ host: "127.0.0.1", port: infra.ports.socks });
const rpcUrl = () => "https://localhost:" + infra.ports.https;

test("http parser: content-length and chunked bodies", () => {
  const a = parseResponse(Buffer.from("HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhelloEXTRA"));
  assert.equal(a.status, 200); assert.equal(a.body, "hello");
  const b = parseResponse(Buffer.from("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n"));
  assert.equal(b.body, "abcde");
});

test("socks5 connector sends the HOSTNAME to the proxy (remote DNS, no local resolution)", async () => {
  const r = await httpRequest("http://localhost:" + infra.ports.http + "/echo", { connect: socks5Connector(proxy().host, proxy().port) });
  assert.equal(r.status, 200);
  assert.ok((await infra.seenHosts()).includes("localhost:" + infra.ports.http));
});

test("BNB RPC over socks5 + TLS: block, balance, token, gas, nonce, raw broadcast", async () => {
  const reg = new FlowRegistry();
  const t = new TrackedTransport(new Socks5MixnetTransport(proxy(), { ca: CA }), reg);
  const rpc = new BnbRpc(t, [rpcUrl()]);
  assert.equal(await rpc.blockNumber(), 50_000_000);
  assert.equal(await rpc.chainId(), 56);
  assert.equal(await rpc.balanceWei("0x0000000000000000000000000000000000000001"), 10n ** 18n);
  assert.equal(formatUnits(await rpc.balanceWei("0x01")), "1.000000");
  assert.equal(await rpc.tokenBalance("0x55d398326f99059fF775485246999027B3197955", "0x0000000000000000000000000000000000000001"), 5n * 10n ** 18n);
  assert.equal(await rpc.gasPriceWei(), 5_000_000_000n);
  assert.equal(await rpc.nonce("0x01"), 7);
  assert.equal(await rpc.sendRaw("0x02f8"), "0x" + "ab".repeat(32));
  const s = reg.summary();
  assert.equal(s.clearnetApp, 0); assert.equal(s.coveragePct, 100); assert.ok(s.appFlows >= 8);
});

test("RPC endpoint failover: dead first endpoint, healthy second", async () => {
  const reg = new FlowRegistry();
  const t = new TrackedTransport(new Socks5MixnetTransport(proxy(), { ca: CA }, 5000), reg);
  const rpc = new BnbRpc(t, ["https://localhost:1", rpcUrl()]);
  assert.equal(await rpc.blockNumber(), 50_000_000);
  assert.equal(reg.flows.filter((f) => !f.ok).length, 1);
});

test("RPC error objects surface as RpcError (no silent failover on JSON-RPC errors)", async () => {
  const t = new TrackedTransport(new Socks5MixnetTransport(proxy(), { ca: CA }), new FlowRegistry());
  const rpc = new BnbRpc(t, [rpcUrl()]);
  await assert.rejects(rpc.call("eth_nope"), /method not found/);
});

test("flow registry: clearnet flows must carry a reason", () => {
  const reg = new FlowRegistry();
  assert.throws(() => reg.record({ label: "x", host: "h", port: 1, route: "clearnet", purpose: "app", ok: true, ms: 1 }), /reason/);
  reg.record({ label: "x", host: "h", port: 1, route: "mixnet", purpose: "app", ok: true, ms: 1 });
  reg.record({ label: "b", host: "h", port: 1, route: "clearnet", purpose: "baseline", reason: "baseline", ok: true, ms: 1 });
  assert.deepEqual(reg.summary(), { appFlows: 1, mixnet: 1, clearnetApp: 0, baselineFlows: 1, coveragePct: 100 });
});

test("guard (strict): blocks fetch(), raw TCP, DNS and UDP; allows the proxy; records violations", async () => {
  const g = new BypassGuard([proxy()], true); g.install();
  try {
    await assert.rejects(fetch("http://127.0.0.1:" + infra.ports.http + "/echo"));
    assert.ok(g.violations.some((v) => v.kind === "fetch"));
    const st = await g.selfTest();
    assert.deepEqual(st, { directConnectBlocked: true, dnsLookupBlocked: true, udpBlocked: true });
    // proxy path still works while the guard is on
    const r = await new Socks5MixnetTransport(proxy()).request("http://localhost:" + infra.ports.http + "/price");
    assert.equal(r.status, 200);
  } finally { g.uninstall(); }
  // after uninstall, direct works again
  const ok = await fetch("http://127.0.0.1:" + infra.ports.http + "/price"); assert.equal(ok.status, 200);
});

test("guard: clearnet is only possible inside an explicit allowClearnet() window", async () => {
  const g = new BypassGuard([proxy()], true); g.install();
  try {
    const d = new DirectTransport(g, "unit-test baseline");
    const r = await d.request("http://localhost:" + infra.ports.http + "/echo");
    assert.equal(r.status, 200);
    assert.equal(g.clearnetAllowances.length, 1);
    await assert.rejects(fetch("http://127.0.0.1:" + infra.ports.http + "/echo")); // outside the window: blocked again
  } finally { g.uninstall(); }
});

test("guard (audit mode): records leaks without blocking", async () => {
  const g = new BypassGuard([proxy()], false); g.install();
  try {
    const r = await fetch("http://127.0.0.1:" + infra.ports.http + "/price");
    assert.equal(r.status, 200);
    assert.equal(g.violations.length, 1); assert.equal(g.violations[0]!.blocked, false);
  } finally { g.uninstall(); }
});

test("routing report: 100% mixnet coverage, source IP differs, >=3 flows with latency, bypass self-test passes", async () => {
  const g = new BypassGuard([proxy()], true); g.install();
  try {
    const reg = new FlowRegistry();
    const rep = await buildReport({
      mix: new Socks5MixnetTransport(proxy(), { ca: CA }), direct: new DirectTransport(g, "baseline comparison", { ca: CA }), guard: g, registry: reg,
      rpcEndpoints: [rpcUrl()], token: "0x55d398326f99059fF775485246999027B3197955", address: "0x0000000000000000000000000000000000000001",
      echoUrl: "http://localhost:" + infra.ports.http + "/echo", apiUrl: "http://localhost:" + infra.ports.http + "/price", samples: 3, network: "mock-bsc", maskIp: false,
    });
    assert.equal(rep.coverage.coveragePct, 100);
    assert.equal(rep.coverage.clearnetApp, 0);
    assert.equal(rep.ip.viaMixnet, "127.0.0.2"); assert.equal(rep.ip.direct, "127.0.0.1"); assert.equal(rep.ip.differ, true);
    assert.ok(rep.latency.length >= 3);
    for (const l of rep.latency) { assert.equal(l.mixOk, 3); assert.equal(l.clearOk, 3); assert.ok(l.mixMedianMs !== null && l.clearMedianMs !== null); }
    assert.deepEqual(rep.bypass.selfTest, { directConnectBlocked: true, dnsLookupBlocked: true, udpBlocked: true });
    assert.equal(rep.bypass.realViolations, 0);
    assert.ok(rep.clearnetExceptions.length >= 1);
    const md = renderMarkdown(rep);
    for (const s of ["Network-flow coverage", "Source IP seen by echo service", "Bypass detection", "Latency: mixnet vs clearnet", "IPs differ"]) assert.ok(md.includes(s), s);
  } finally { g.uninstall(); }
});

test("report flags a leak: a stray direct request during the run shows up as a real violation", async () => {
  const g = new BypassGuard([proxy()], false); g.install();
  try {
    await fetch("http://127.0.0.1:" + infra.ports.http + "/price"); // simulated buggy dependency
    const rep = await buildReport({
      mix: new Socks5MixnetTransport(proxy()), guard: g, registry: new FlowRegistry(), rpcEndpoints: ["http://localhost:" + infra.ports.http], token: "0x1", address: "0x1",
      echoUrl: "http://localhost:" + infra.ports.http + "/echo", apiUrl: "http://localhost:" + infra.ports.http + "/price", samples: 1, network: "mock",
    });
    assert.equal(rep.bypass.realViolations, 1);
    assert.equal(rep.ip.direct, null);
  } finally { g.uninstall(); }
});

test("CLI: selftest exits 0 and help prints usage", () => {
  const a = spawnSync(process.execPath, ["src/cli.ts", "selftest"], { encoding: "utf8" });
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /"directConnectBlocked": true/);
  const h = spawnSync(process.execPath, ["src/cli.ts", "help"], { encoding: "utf8" });
  assert.match(h.stdout, /mixguard report/);
});

test("report hides the local address by default", async () => {
  const g = new BypassGuard([proxy()], true); g.install();
  try {
    const rep = await buildReport({
      mix: new Socks5MixnetTransport(proxy()), direct: new DirectTransport(g, "baseline"), guard: g, registry: new FlowRegistry(), rpcEndpoints: ["http://localhost:" + infra.ports.http],
      token: "0x1", address: "0x1", echoUrl: "http://localhost:" + infra.ports.http + "/echo", apiUrl: "http://localhost:" + infra.ports.http + "/price", samples: 1, network: "mock",
    });
    assert.equal(rep.ip.direct, "x.x.x.x (local address hidden)"); assert.equal(rep.ip.viaMixnet, "127.0.0.2"); assert.equal(rep.ip.differ, true);
  } finally { g.uninstall(); }
});

test("opBNB preset: chain id 204, mainnet RPC, exposed as a selectable network", () => {
  assert.equal(NETWORKS.opbnb.chainId, 204);
  assert.equal(NETWORKS.opbnb.rpc[0], "https://opbnb-mainnet-rpc.bnbchain.org");
  assert.equal(NETWORKS.bsc.chainId, 56); assert.equal(NETWORKS["bsc-testnet"].chainId, 97);
});

test("report tracks extra BNB-stack networks (opBNB-style) as separate mixnet flows and verifies chain id", async () => {
  const g = new BypassGuard([proxy()], true); g.install();
  try {
    const reg = new FlowRegistry();
    // mock RPC answers chain id 56, so declare 56 for the passing extra network and 204 for the mismatching one
    const rep = await buildReport({
      mix: new Socks5MixnetTransport(proxy(), { ca: CA }), guard: g, registry: reg,
      rpcEndpoints: [rpcUrl()], token: "0x1", address: "0x1",
      echoUrl: "http://localhost:" + infra.ports.http + "/echo", apiUrl: "http://localhost:" + infra.ports.http + "/price", samples: 2, network: "mock",
      extraNetworks: [{ name: "extra-ok", chainId: 56, endpoints: [rpcUrl()] }, { name: "extra-bad", chainId: 204, endpoints: [rpcUrl()] }],
    });
    const byLabel = Object.fromEntries(rep.latency.map((l) => [l.label, l]));
    assert.equal(byLabel["extra-ok:eth_blockNumber"]!.mixOk, 2);
    assert.equal(byLabel["extra-ok:eth_chainId(56)"]!.mixOk, 2);
    assert.equal(byLabel["extra-bad:eth_chainId(204)"]!.mixOk, 0, "chain id mismatch must fail the flow");
    assert.equal(rep.coverage.clearnetApp, 0);
  } finally { g.uninstall(); }
});
