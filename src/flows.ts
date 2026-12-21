export type Route = "mixnet" | "clearnet";
export interface Flow {
  id: number; label: string; host: string; port: number; route: Route;
  /** "app" = traffic the wallet/agent really needs; "baseline" = clearnet measurement used ONLY by the routing report */
  purpose: "app" | "baseline";
  /** why a clearnet flow exists (required for clearnet) */
  reason?: string; ok: boolean; ms: number; status?: number; error?: string; at: string;
}

/** Records every outbound flow the app makes, labelled mixnet or clearnet. */
export class FlowRegistry {
  flows: Flow[] = [];
  private n = 0;
  record(f: Omit<Flow, "id" | "at">): Flow {
    if (f.route === "clearnet" && !f.reason) throw new Error("clearnet flows must carry a reason (routing report requires it)");
    const flow: Flow = { ...f, id: ++this.n, at: new Date().toISOString() };
    this.flows.push(flow);
    return flow;
  }
  /** coverage is computed over app flows only; baseline flows are listed separately */
  summary() {
    const app = this.flows.filter((f) => f.purpose === "app");
    const mix = app.filter((f) => f.route === "mixnet").length;
    const clear = app.length - mix;
    const base = this.flows.filter((f) => f.purpose === "baseline").length;
    return { appFlows: app.length, mixnet: mix, clearnetApp: clear, baselineFlows: base, coveragePct: app.length ? Math.round((mix / app.length) * 1000) / 10 : 100 };
  }
}
