import "./lib/user-pool";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../src/integrations/supabase/client.server";
import {
  simulateFinancialOperation,
  runSimulationWafeqWorker,
} from "../src/lib/wafeq-financial.server";
const f = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
if (process.env["WF_FOUR_TRACE"]) {
  const proto = SupabaseClient.prototype,
    original = proto.rpc;
  proto.rpc = function (name: string, args: unknown) {
    if (name === "_wf_alt_request")
      appendFileSync(
        process.env["WF_FOUR_TRACE"]!,
        JSON.stringify({ method: args._method }) + "\n",
      );
    return original.call(this, name, args);
  };
}
if (process.argv.includes("--kill-before-finish")) {
  const proto = SupabaseClient.prototype,
    original = proto.rpc;
  proto.rpc = function (name: string, args: unknown) {
    if (name === "_wf_sim_finish") {
      writeFileSync(
        process.argv[2] + ".committed",
        JSON.stringify({ operation: f.operation, pid: process.pid }),
      );
      console.log("COMMITTED_BEFORE_FINISH");
      process.kill(process.pid, "SIGKILL");
    }
    return original.call(this, name, args);
  };
  await simulateFinancialOperation(f.owner, f.org, f.connection, f.operation);
} else {
  let processed = 0,
    recovered = 0;
  for (let n = 0; n < 30; n++) {
    const r = await runSimulationWafeqWorker(f.owner, f.org, f.connection, 100);
    processed += r.processed;
    recovered += r.recovered;
    if (!r.processed && !r.recovered) break;
  }
  console.log(JSON.stringify({ processed, recovered }));
}
