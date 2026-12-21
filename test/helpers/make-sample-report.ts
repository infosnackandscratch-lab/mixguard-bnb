// Generates reports/sample-mock-report.{md,json} against the local mock infra (NOT real Nym traffic - labelled as such).
import { mkdirSync, writeFileSync } from "node:fs";
import { BypassGuard } from "../../src/guard.ts";
import { FlowRegistry } from "../../src/flows.ts";
import { Socks5MixnetTransport, DirectTransport } from "../../src/transports.ts";
import { buildReport, renderMarkdown } from "../../src/report.ts";
import { startInfra, CA } from "./infra.ts";

const infra = await startInfra();
const proxy = { host: "127.0.0.1", port: infra.ports.socks };
const g = new BypassGuard([proxy], true); g.install();
const rep = await buildReport({
  mix: new Socks5MixnetTransport(proxy, { ca: CA }), direct: new DirectTransport(g, "baseline comparison for the routing report", { ca: CA }), guard: g, registry: new FlowRegistry(),
  rpcEndpoints: ["https://localhost:" + infra.ports.https], token: "0x55d398326f99059fF775485246999027B3197955", address: "0x0000000000000000000000000000000000000001",
  echoUrl: "http://localhost:" + infra.ports.http + "/echo", apiUrl: "http://localhost:" + infra.ports.http + "/price", samples: 5, network: "MOCK BSC (local test servers, NOT real Nym traffic)", maskIp: false,
  notes: ["SAMPLE ONLY: produced against local mock servers with a mock SOCKS5 proxy that dials from 127.0.0.2. Run 'mixguard report' with nym-socks5-client for the real thing."],
});
g.uninstall();
mkdirSync("reports", { recursive: true });
writeFileSync("reports/sample-mock-report.json", JSON.stringify(rep, null, 2));
writeFileSync("reports/sample-mock-report.md", renderMarkdown(rep));
infra.stop();
console.log("ok");
