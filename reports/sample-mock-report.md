# Routing report - MOCK BSC (local test servers, NOT real Nym traffic)

Generated 2026-12-21T13:58:55.251Z | transport nym-socks5 | 5 samples/flow

## 1. Network-flow coverage

App flows: **26** | via mixnet: **26** | clearnet (app): **0** | routed via mixnet **100%** of attempted flows (baseline-only measurement flows excluded: 26)

| Flow | Host | Route | Requests (succeeded) |
|---|---|---|---|
| rpc:eth_blockNumber | localhost | mixnet | 5 (5) |
| rpc:eth_getBalance | localhost | mixnet | 5 (5) |
| rpc:eth_call(balanceOf) | localhost | mixnet | 5 (5) |
| rpc:eth_gasPrice | localhost | mixnet | 5 (5) |
| api:price-feed | localhost | mixnet | 5 (5) |
| echo:source-ip | localhost | mixnet | 1 (1) |

### Clearnet exceptions (each explained)

- **baseline clearnet requests (RPC + echo + price API)** - baseline comparison for the routing report
- **nym-socks5-client -> Nym entry gateway (outside this process)** - the mixnet client itself must reach a gateway over the clearnet; it is the mixnet's own entry point, not application traffic

## 2. Source IP seen by echo service

Echo: http://localhost:33703/echo

| Path | Source IP |
|---|---|
| via mixnet | 127.0.0.2 |
| direct (baseline) | 127.0.0.1 |

**IPs differ - the mixnet hides the local address.**

## 3. Bypass detection / prevention

The runtime guard allows only the mixnet entry point; any other TCP connect, DNS lookup or UDP send from this process throws BypassBlocked.

- self-test direct TCP connect blocked: **true**
- self-test local DNS lookup blocked: **true**
- self-test UDP send blocked: **true**
- real bypass attempts during this run: **0**

## 4. Latency: mixnet vs clearnet (median ms)

| Flow | Mixnet | Clearnet | Overhead | OK (mix/clear) |
|---|---|---|---|---|
| rpc:eth_blockNumber | 6.2 | 5.1 | 1.1 | 5/5 of 5 |
| rpc:eth_getBalance | 4.3 | 3.3 | 1 | 5/5 of 5 |
| rpc:eth_call(balanceOf) | 3.8 | 3.4 | 0.4 | 5/5 of 5 |
| rpc:eth_gasPrice | 4.5 | 4 | 0.5 | 5/5 of 5 |
| api:price-feed | 1.2 | 0.9 | 0.3 | 5/5 of 5 |

## Notes

- SAMPLE ONLY: produced against local mock servers with a mock SOCKS5 proxy that dials from 127.0.0.2. Run 'mixguard report' with nym-socks5-client for the real thing.
