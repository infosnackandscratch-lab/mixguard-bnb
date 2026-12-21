# SUBMISSION PACK - BNB Chain Privacy Hackathon, Nym track

Deadline: **2027-01-15 23:59 UTC** (= 2027-01-16 00:59 Amsterdam). Nothing here has been pushed or submitted; everything is local and waiting for approval.
Placeholders in <angle brackets> must be filled by the account holder at submission time.

## HackQuest fields (copy-paste)

**Project Name**
mixguard-bnb

**Track**
Nym - Network Privacy for Wallets, Apps and Agents

**Tagline** (under 100 chars)
Every BNB Chain RPC call through the Nym mixnet - and a guard that blocks anything that isn't.

**Short description**
mixguard-bnb is a zero-dependency BNB Chain RPC client, CLI and agent library that sends all of its network traffic through the Nym mixnet, fails closed on accidental leaks, and generates the required routing report automatically.

**Full description**
Public BNB Chain RPC providers see the IP address behind every balance lookup, nonce query and transaction broadcast, which ties a wallet to a network identity. Proxies don't fix this reliably: a single forgotten fetch() or a local DNS lookup bypasses them.

mixguard-bnb makes the mixnet the only reachable destination. It talks to BNB Chain (BSC mainnet, BSC testnet and opBNB mainnet, BEP-20 contract calls, gas price, nonce, and broadcast of pre-signed transactions) through the official nym-socks5-client. A BypassGuard patches net.Socket#connect, dns.lookup, UDP send and fetch(); in strict mode anything except the local Nym SOCKS5 entry point throws BypassBlocked. Hostnames are sent to the proxy as SOCKS5 domain names, so DNS is resolved remotely. A FlowRegistry labels every outbound request as mixnet or clearnet, and a clearnet flow without a written reason throws.

The CLI command `mixguard report` produces the routing report the brief asks for: (1) every flow labelled mixnet or clearnet with each clearnet exception explained, (2) the source IP an echo service sees via the mixnet vs directly, (3) the bypass-detection self-test and real violation count, (4) mixnet vs clearnet latency for 9 flows (BSC mainnet RPC calls, BEP-20 eth_call, opBNB mainnet, BSC testnet, price API). Signing stays offline: no keys ever enter the tool.

**Real results (live Nym mainnet run, 2026-12-21, official nym-socks5-client 1.1.91, no credentials needed)**
- 46 of 46 app requests via the mixnet, 0 clearnet app requests, 0 real bypass attempts
- Echo service saw a Nym exit IP (185.100.84.186) via the mixnet vs a different address directly
- 9 flows x 5 samples: mixnet median 1.6 s to 5.6 s vs 28 ms to 243 ms clearnet (the mixnet adds seconds by design: 3 hops with random delays and cover traffic)
- Guard self-test: direct TCP, local DNS and UDP all blocked; 15/15 tests pass, tsc clean
Limits: one run with 5 samples per flow; the mix-fetch (WASM) transport is implemented but only the SOCKS5 transport was run live.

**Technical architecture**
App / agent (BnbRpc, TrackedTransport) -> BypassGuard (strict allow-list: 127.0.0.1:1080 only) -> nym-socks5-client (local SOCKS5, remote DNS) -> Nym mixnet (3 hops, Sphinx, cover traffic) -> exit gateway (network requester) -> BNB RPC / echo / price API.
Modules: src/guard.ts (BypassGuard), src/flows.ts (FlowRegistry), src/socks5.ts + src/http.ts (zero-dependency SOCKS5 + TLS + HTTP), src/transports.ts (Socks5MixnetTransport, MixFetchTransport, DirectTransport for the baseline only), src/rpc.ts (BnbRpc, presets), src/report.ts (routing report), src/cli.ts.

**BNB stack used**
BNB Smart Chain mainnet (chain 56) and testnet (97), opBNB mainnet (chain 204, chain id verified in every report), BEP-20 balanceOf via eth_call (USDT), gas price, nonce, transaction broadcast, endpoint failover across BNB Chain public RPCs.

**Network-flow coverage / clearnet exceptions**
All app flows go via the mixnet. The only clearnet items are (a) the baseline comparison requests made inside an explicit allowClearnet(reason) window, used only to measure IP and latency without the mixnet, and (b) the Nym client's own connection to its entry gateway, which is outside the app process.

**Links to fill in**
- Repository: <https://github.com/infosnackandscratch-lab/mixguard-bnb>
- App website: <https://infosnackandscratch-lab.github.io/mixguard-bnb/>
- Video pitch: <upload demo/mixguard-bnb-demo.mp4 to YouTube/X and paste link>
- X post: <link after posting>

## X post draft
Built mixguard-bnb for the BNB Chain Privacy Hackathon (Nym track): a BNB Chain RPC client where every request goes through the @nymproject mixnet and anything else throws BypassBlocked. Real run: 46/46 flows via mixnet, source IP swapped for a Nym exit, latency table for BSC + opBNB. <repo link> <video link> #BNBChain #Nym

## Repo and GitHub Pages push commands (NOT run - needs the account holder)
~~~bash
cd mixguard-bnb
git init -b main && git add . && git commit -m "mixguard-bnb: BNB Chain over the Nym mixnet with a bypass guard"
# create an empty PUBLIC repo named mixguard-bnb on GitHub first, then:
git remote add origin https://github.com/infosnackandscratch-lab/mixguard-bnb.git
git push -u origin main
# GitHub Pages: repo Settings -> Pages -> Source: "Deploy from a branch" -> main / docs
# site URL: https://infosnackandscratch-lab.github.io/mixguard-bnb/
~~~
Before pushing: add a LICENSE file (MIT, with the holder name of your choice). `package.json` already says MIT. `node_modules` is git-ignored; `demo/mixguard-bnb-demo.mp4` is about 1.2 MB and can be committed.

## Files
- Code: src/, test/, examples/ (agent.ts, leak-demo.ts)
- Real routing report: reports/routing-report.md and reports/routing-report.json (live Nym run); how it was run: reports/NYM_RUN_NOTES.md
- Mock sample (labelled, not real Nym traffic): reports/sample-mock-report.md / .json
- Website: docs/index.html (self-contained, reads docs/routing-report.json with inline fallback)
- Video: demo/mixguard-bnb-demo.mp4 (1280x720, about 85 s, silent; real CLI output and the real report)
- Rebuild: `python3 scripts/build-site.py`, `python3 scripts/make_video.py`

## Remaining checklist
- [ ] Register on HackQuest for the BNB Chain Privacy Hackathon and pick the Nym track (the account holder is already signed in with Google)
- [ ] Create the public GitHub repo and push (commands above); add a LICENSE file
- [ ] Enable GitHub Pages (main /docs) and open the site once to confirm the table renders
- [ ] Upload the video (YouTube or X) and paste the link
- [ ] Post on X and paste the post link (draft above)
- [ ] Paste the fields above into HackQuest and submit before 2027-01-15 23:59 UTC
- [ ] Optional: re-run the live report right before submitting for fresh numbers (reports/NYM_RUN_NOTES.md, steps 3 and 4), then python3 scripts/build-site.py
- [ ] Optional stretch: exercise the mix-fetch transport live; add BNB Greenfield as another tracked flow
