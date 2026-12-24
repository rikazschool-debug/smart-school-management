// Local scheduled worker. Bounded process; deploy/run on a production VPS only after a separate approval (8.8).
import { createClient } from "@supabase/supabase-js";
import { runSyncScheduler, type SyncRpc } from "../src/lib/banking/sync.server";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !key) throw new Error("test service credentials required");
const a = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
  const { data, error } = await a.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
};
const ticks = Math.max(1, Math.min(3600, Number(process.env["BANK_SYNC_TICKS"] ?? 1)));
for (let i = 0; i < ticks; i++) {
  const r = await runSyncScheduler("test", rpc);
  console.log(JSON.stringify({ tick: i + 1, scheduled: r.scheduled, results: r.results }));
  if (i + 1 < ticks) await new Promise((resolve) => setTimeout(resolve, 1000));
}
