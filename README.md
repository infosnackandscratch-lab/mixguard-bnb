# mixguard-bnb

**Live:** [site](https://infosnackandscratch-lab.github.io/mixguard-bnb/) · [demo video](https://infosnackandscratch-lab.github.io/mixguard-bnb/demo.html) · [HackQuest](https://www.hackquest.io/projects/MixGuard-BNB-glXnXK) · [X post](https://x.com/Nulltracelabs/status/2135044587081355773)

BNB Chain wallet/agent RPC client that sends **all** traffic through the [Nym mixnet](https://nym.com/docs/developers/clients/socks5), fails closed on accidental leaks, and writes the routing report the BNB Chain Privacy Hackathon (Nym track) asks for.

~~~bash
npm install                      # dev deps only (typescript); runtime has zero deps
npm test                         # 15 tests, mock SOCKS5 + RPC servers in a child process
nym-socks5-client run --id mixguard   # separate terminal: listens on 127.0.0.1:1080
node src/cli.ts report --samples 5    # writes reports/routing-report.{md,json}
node src/cli.ts balance 0xYourAddr
node src/cli.ts block --network opbnb   # opBNB mainnet (chain 204) via the mixnet
node src/cli.ts selftest              # proves the guard blocks direct TCP / DNS / UDP
~~~

Library use:

~~~ts
import { createMixguard } from "./src/index.ts";
const m = createMixguard({ network: "bsc" });     // guard installed: only 127.0.0.1:1080 is reachable
console.log(await m.rpc.blockNumber());
await fetch("https://example.com");              // throws BypassBlocked instead of leaking your IP
~~~

Design: see [src/guard.ts](src/guard.ts), [src/transports.ts](src/transports.ts) and the [routing report](reports/routing-report.md). Signing is out of scope on purpose (feed pre-signed raw txs to broadcast); no keys ever enter the tool.

## Networks

| Preset | Chain ID | RPC |
|---|---|---|
| bsc | 56 | bsc-dataseed.bnbchain.org, bsc-rpc.publicnode.com |
| bsc-testnet | 97 | bsc-testnet-rpc.publicnode.com, data-seed-prebsc-1-s1.bnbchain.org:8545 |
| opbnb | 204 | opbnb-mainnet-rpc.bnbchain.org, opbnb-rpc.publicnode.com |

`report` also measures opBNB and BSC testnet as extra tracked flows (disable with --no-extra) and verifies the chain id each endpoint reports.

## Evidence

- reports/routing-report.{md,json}: REAL run over the Nym mainnet (see reports/NYM_RUN_NOTES.md)
- reports/sample-mock-report.*: mock sample, NOT real Nym traffic
- docs/index.html: app website (GitHub Pages); demo/mixguard-bnb-demo.mp4: demo video
