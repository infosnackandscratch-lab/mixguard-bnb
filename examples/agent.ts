/**
 * Example BNB Chain agent: polls gas + a treasury balance every N seconds, entirely over the Nym mixnet.
 * Run:  nym-socks5-client run --id mixguard   (listens on 127.0.0.1:1080)   then   node examples/agent.ts
 * Any accidental direct connection (e.g. a library calling fetch) throws BypassBlocked instead of leaking your IP.
 */
import { createMixguard } from "../src/index.ts";
import { formatUnits } from "../src/rpc.ts";

const watch = process.env.WATCH_ADDRESS ?? "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const m = createMixguard({ network: "bsc" });
for (let i = 0; i < 3; i++) {
  const [block, gas, bal] = await Promise.all([m.rpc.blockNumber(), m.rpc.gasPriceWei(), m.rpc.balanceWei(watch)]);
  console.log("block", block, "gas", formatUnits(gas, 9, 3), "gwei", "balance", formatUnits(bal), "BNB");
  console.log(JSON.stringify(m.registry.summary()));
  await new Promise((r) => setTimeout(r, 15_000));
}
m.close();
