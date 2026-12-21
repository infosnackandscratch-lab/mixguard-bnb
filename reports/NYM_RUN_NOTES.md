# Live Nym run notes

**Result: LIVE run succeeded.** `reports/routing-report.md` and `reports/routing-report.json` are from a real run on 2026-12-21 (13:49 Europe/Amsterdam = 12:49 UTC) over the Nym mainnet. Nothing in those two files is mocked or simulated. `reports/sample-mock-report.*` is a separate, clearly labelled mock sample (local servers, not real Nym traffic).

## Credentials / cost

None needed. No account, no payment, no zk-nym ticket. The official client logs, at gateway connect:

~~~
The client is running in disabled credentials mode - attempting to claim bandwidth without a credential
managed to claim testnet bandwidth
~~~

This matches the Nym docs (zk-nym overview): "SDK integrations currently connect to the Mixnet without requiring credentials." (zk-nyms are used for NymVPN today.) If Nym starts enforcing credentials for SOCKS5 clients later, the run would fail at that log line; that had not happened as of this run.

## Exact commands used

~~~bash
# 1. official release binary (Linux x86_64), v2026.24-kyoto, nym-socks5-client 1.1.91
curl -sL -o nym-socks5-client https://github.com/nymtech/nym/releases/download/nym-binaries-v2026.24-kyoto/nym-socks5-client && chmod +x nym-socks5-client

# 2. pick an exit gateway (network requester) from the public Nym API: nodes with declared_role.exit_nr = true
curl -s 'https://validator.nymtech.net/api/v1/nym-nodes/described?per_page=500'   # .data[].description.network_requester.address
#    used node_id 3225:
#    4xVh1Ut8EapCHv6uzGoP7r3EQrzjKhpk1SfijNerKnQx.8LMXopVqPZFLHpoYu97pQd7T3Z4WJjpvNHxPqqyVkaYs@6t2viJunc7J4KeDW7v8RkPcXvtXKhBnc7JvS5DUj7mxv

# 3. init (random entry gateway, registered for free) and run; keys stay local in $HOME/.nym
./nym-socks5-client init --id mixguard --use-reply-surbs true --port 1080 --provider <address above>
./nym-socks5-client run --id mixguard        # listens on 127.0.0.1:1080

# 4. the report (BSC mainnet RPC, opBNB mainnet, BSC testnet, price API, echo service)
node src/cli.ts report --samples 5
~~~

Note: `run` does not accept `--no-banner` in v1.1.91.

## What the real run measured

- Echo service https://api.ipify.org?format=json : via mixnet the source IP was **185.100.84.186** (a Nym exit); the direct baseline was the box's own address, which differs. The report hides the direct (local) address on purpose ("x.x.x.x (local address hidden)"). The comparison result (`differ: true`) is computed on the unmasked values.
- 9 flows, 5 samples each, all succeeded over the mixnet (5/5) and clearnet (5/5): median mixnet latency 1.6 s to 5.6 s vs 28 ms to 243 ms clearnet (see the report table). 46 of 46 app requests went via the mixnet; 0 clearnet app requests; 0 real bypass attempts; the guard self-test blocks direct TCP, DNS and UDP.
- A first run earlier the same day (before the report's IP-hiding change) gave the same picture: 5.3 s to 6.8 s median for BSC RPC calls over the mixnet. Latency varies run to run with the random path.
- The clearnet baseline was measured from this box in Europe; mixnet latency includes 3 mix hops with random delays plus the exit's own request.

## Known limits (honest)

- Single run of 5 samples per flow; medians, not a statistical benchmark.
- `MixFetchTransport` (@nymproject/mix-fetch) is implemented but was not exercised against the live mixnet. The live run uses the SOCKS5 transport only.
- The Nym client process itself connects to its entry gateway over the clearnet. That is outside this process and is listed as the one clearnet exception in the report.
- Re-run before submitting if you want fresh numbers: start the client (step 3) and run step 4.
