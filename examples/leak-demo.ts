// Demonstrates BypassGuard failing closed. Nothing leaves the machine: the direct connection is refused before any packet is sent.
import { createMixguard } from "../src/index.ts";

const m = createMixguard({ network: "bsc" }); // guard installed: only 127.0.0.1:1080 (the Nym SOCKS5 client) is reachable
console.log("guard installed, allowed destination: 127.0.0.1:1080 only");
try {
  console.log("app code does a plain fetch() to the BSC RPC (a clearnet leak)...");
  await fetch("https://bsc-dataseed.bnbchain.org", { method: "POST", body: "{}" });
  console.log("LEAK: request went out");
  process.exitCode = 1;
} catch (e) {
  const err = e as Error & { cause?: unknown };
  const msg = (err.cause instanceof Error ? err.cause.message : err.message);
  console.log("blocked ->", err.name + ":", msg);
}
console.log("violations recorded:", m.guard.violations.length, "| blocked:", m.guard.violations.filter((v) => v.blocked).length);
m.close();
