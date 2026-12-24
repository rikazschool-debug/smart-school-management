import { existsSync, writeFileSync, renameSync } from "node:fs";
import { runSyncScheduler } from "../../src/lib/banking/sync.server.ts";
import { configuration, rpcClient } from "./runtime.mjs";
/** @param {ReturnType<typeof configuration>} config @param {import('../../src/lib/banking/sync.server').SyncRpc} rpc @param {boolean|(()=>boolean)} stopped */
export async function workerCycle(config, rpc, stopped) {
  const stop = () => (typeof stopped === "function" ? stopped() : stopped);
  if (!config.enabled || stop()) return { state: "paused", scheduled: 0, results: [] };
  return runSyncScheduler(
    config.environment,
    async (name, args) => {
      if (stop()) throw new Error("bank_sync:paused");
      return rpc(name, args);
    },
    10,
  );
}
if (import.meta.main) {
  try {
    const config = configuration(),
      rpc = rpcClient(config);
    let stopping = false;
    process.on("SIGTERM", () => {
      stopping = true;
    });
    process.on("SIGINT", () => {
      stopping = true;
    });
    const heartbeat = process.env.BANK_HEARTBEAT ?? "/run/rikaz-bank/worker.json";
    while (!stopping) {
      let result;
      try {
        result = await workerCycle(config, rpc, () =>
          existsSync(config.stopFile ?? "/etc/rikaz-bank/STOP"),
        );
      } catch {
        result = { state: "unavailable", scheduled: 0, results: [] };
      }
      const safe = {
        at: new Date().toISOString(),
        state: result.state,
        scheduled: result.scheduled,
        processed: result.results.length,
      };
      writeFileSync(`${heartbeat}.tmp`, JSON.stringify(safe), { mode: 0o600 });
      renameSync(`${heartbeat}.tmp`, heartbeat);
      console.log(JSON.stringify(safe));
      if (process.env.BANK_WORKER_ONCE === "1") break;
      for (let i = 0; i < 30 && !stopping; i++) await new Promise((r) => setTimeout(r, 1000));
    }
  } catch {
    console.error('{"event":"worker_start_refused"}');
    process.exit(1);
  }
}
