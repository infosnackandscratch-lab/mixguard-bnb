import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const CA = readFileSync(join(here, "fixtures/cert.pem"));

export interface Infra { ports: { http: number; https: number; socks: number; ctl: number }; proc: ChildProcess; seenHosts(): Promise<string[]>; stop(): void }

export async function startInfra(): Promise<Infra> {
  const proc = spawn(process.execPath, [join(here, "mock-infra.ts")], { stdio: ["pipe", "pipe", "inherit"] });
  const ports = await new Promise<Infra["ports"]>((res, rej) => {
    proc.stdout!.once("data", (d) => res(JSON.parse(String(d))));
    proc.once("error", rej); proc.once("exit", (c) => rej(new Error("mock infra exited " + c)));
  });
  return {
    ports, proc,
    async seenHosts() { const r = await fetch("http://127.0.0.1:" + ports.ctl); return (await r.json()) as string[]; },
    stop() { proc.stdin!.end(); proc.kill(); },
  };
}
