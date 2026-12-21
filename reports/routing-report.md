# Routing report - BNB Smart Chain

Generated 2026-12-21T12:49:41.772Z | transport nym-socks5 | 5 samples/flow

## 1. Network-flow coverage

App flows: **46** | via mixnet: **46** | clearnet (app): **0** | routed via mixnet **100%** of attempted flows (baseline-only measurement flows excluded: 46)

| Flow | Host | Route | Requests (succeeded) |
|---|---|---|---|
| rpc:eth_blockNumber | bsc-dataseed.bnbchain.org | mixnet | 5 (5) |
| rpc:eth_getBalance | bsc-dataseed.bnbchain.org | mixnet | 5 (5) |
| rpc:eth_call(balanceOf) | bsc-dataseed.bnbchain.org | mixnet | 5 (5) |
| rpc:eth_gasPrice | bsc-dataseed.bnbchain.org | mixnet | 5 (5) |
| api:price-feed | api.coingecko.com | mixnet | 5 (5) |
| opbnb-mainnet:eth_blockNumber | opbnb-mainnet-rpc.bnbchain.org | mixnet | 5 (5) |
| opbnb-mainnet:eth_chainId(204) | opbnb-mainnet-rpc.bnbchain.org | mixnet | 5 (5) |
| bnb-smart-chain-testnet:eth_blockNumber | bsc-testnet-rpc.publicnode.com | mixnet | 5 (5) |
| bnb-smart-chain-testnet:eth_chainId(97) | bsc-testnet-rpc.publicnode.com | mixnet | 5 (5) |
| echo:source-ip | api.ipify.org | mixnet | 1 (1) |

### Clearnet exceptions (each explained)

- **baseline clearnet requests (RPC + echo + price API)** - baseline comparison for the routing report
- **nym-socks5-client -> Nym entry gateway (outside this process)** - the mixnet client itself must reach a gateway over the clearnet; it is the mixnet's own entry point, not application traffic

## 2. Source IP seen by echo service

Echo: https://api.ipify.org?format=json

| Path | Source IP |
|---|---|
| via mixnet | 185.100.84.186 |
| direct (baseline) | x.x.x.x (local address hidden) |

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
| rpc:eth_blockNumber | 5338.4 | 28.3 | 5310.1 | 5/5 of 5 |
| rpc:eth_getBalance | 5284.9 | 33.6 | 5251.3 | 5/5 of 5 |
| rpc:eth_call(balanceOf) | 5115.5 | 49.6 | 5065.9 | 5/5 of 5 |
| rpc:eth_gasPrice | 5164.6 | 37.6 | 5127 | 5/5 of 5 |
| api:price-feed | 1757.9 | 41.2 | 1716.7 | 5/5 of 5 |
| opbnb-mainnet:eth_blockNumber | 5552.7 | 242.6 | 5310.1 | 5/5 of 5 |
| opbnb-mainnet:eth_chainId(204) | 5618.7 | 42.1 | 5576.6 | 5/5 of 5 |
| bnb-smart-chain-testnet:eth_blockNumber | 1645.3 | 45 | 1600.3 | 5/5 of 5 |
| bnb-smart-chain-testnet:eth_chainId(97) | 1643.6 | 37.3 | 1606.3 | 5/5 of 5 |
