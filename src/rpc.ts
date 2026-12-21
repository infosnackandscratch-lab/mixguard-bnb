import type { Transport } from "./transports.ts";

export const NETWORKS = {
  bsc: { chainId: 56, name: "BNB Smart Chain", rpc: ["https://bsc-dataseed.bnbchain.org", "https://bsc-rpc.publicnode.com"], usdt: "0x55d398326f99059fF775485246999027B3197955" },
  "bsc-testnet": { chainId: 97, name: "BNB Smart Chain Testnet", rpc: ["https://bsc-testnet-rpc.publicnode.com", "https://data-seed-prebsc-1-s1.bnbchain.org:8545"], usdt: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd" },
  opbnb: { chainId: 204, name: "opBNB Mainnet", rpc: ["https://opbnb-mainnet-rpc.bnbchain.org", "https://opbnb-rpc.publicnode.com"], usdt: "0x9e5AAC1Ba1a2e6aEd6b32689DFcF62A509Ca96f3" },
} as const;
export type NetworkName = keyof typeof NETWORKS;

export class RpcError extends Error { code: number; constructor(code: number, msg: string) { super("RPC error " + code + ": " + msg); this.code = code; } }

/** JSON-RPC client for BNB Chain over any Transport, with endpoint failover. Never touches the network except via the transport. */
export class BnbRpc {
  private id = 0;
  private t: Transport;
  endpoints: readonly string[];
  constructor(t: Transport, endpoints: readonly string[]) { this.t = t; this.endpoints = endpoints; }

  async call<T = string>(method: string, params: unknown[] = [], label = "rpc:" + method): Promise<T> {
    let last: Error | undefined;
    for (const url of this.endpoints) {
      try {
        const r = await this.t.request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params }) }, label);
        if (r.status !== 200) throw new Error("HTTP " + r.status);
        const j = JSON.parse(r.body) as { result?: T; error?: { code: number; message: string } };
        if (j.error) throw new RpcError(j.error.code, j.error.message);
        return j.result as T;
      } catch (e) { last = e as Error; if (e instanceof RpcError) throw e; }
    }
    throw last ?? new Error("no endpoints");
  }
  chainId() { return this.call("eth_chainId").then((x) => parseInt(x, 16)); }
  blockNumber() { return this.call("eth_blockNumber").then((x) => parseInt(x, 16)); }
  gasPriceWei() { return this.call("eth_gasPrice").then((x) => BigInt(x)); }
  balanceWei(addr: string) { return this.call("eth_getBalance", [addr, "latest"]).then((x) => BigInt(x)); }
  nonce(addr: string) { return this.call("eth_getTransactionCount", [addr, "pending"]).then((x) => parseInt(x, 16)); }
  receipt(hash: string) { return this.call<unknown>("eth_getTransactionReceipt", [hash]); }
  /** BEP-20 balanceOf(address) */
  async tokenBalance(token: string, holder: string): Promise<bigint> {
    const data = "0x70a08231" + holder.toLowerCase().replace(/^0x/, "").padStart(64, "0");
    return BigInt(await this.call("eth_call", [{ to: token, data }, "latest"], "rpc:eth_call(balanceOf)"));
  }
  /** Broadcast an already-signed transaction (signing stays offline; the tool never sees a key). */
  sendRaw(rawTx: string) { return this.call("eth_sendRawTransaction", [rawTx]); }
}

export function formatUnits(v: bigint, decimals = 18, digits = 6): string {
  const base = 10n ** BigInt(decimals); const whole = v / base; const frac = (v % base).toString().padStart(decimals, "0").slice(0, digits);
  return whole + "." + frac;
}
