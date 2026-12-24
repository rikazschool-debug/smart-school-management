import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isConnectionTestBackend } from "./connection-test-policy";
import type { JsonRow } from "./wafeq/financial";
import { validateContract } from "./wafeq/financial";
export interface PairInput {
  leftOrg: string;
  leftConnection: string;
  rightOrg: string;
  rightConnection: string;
  key: string;
  leftNodes: JsonRow[];
  rightNodes: JsonRow[];
}
function validatePair(input: PairInput) {
  if (input.leftOrg === input.rightOrg || input.leftConnection === input.rightConnection)
    throw new Error("invalid_pair");
  for (const nodes of [input.leftNodes, input.rightNodes]) {
    if (!nodes.length || nodes.length > 100) throw new Error("invalid_pair_nodes");
    for (const node of nodes) {
      const request = node["request"] as JsonRow | undefined;
      if (
        !request ||
        request["_document_kind"] !== "journal" ||
        !Array.isArray(request["_simulation_blockers"]) ||
        request["_simulation_blockers"].length
      )
        throw new Error("pair_approved_journals_only");
      validateContract("journal", request);
    }
  }
}
async function call(name: string, args: JsonRow) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("test_backend_required");
  const result = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error) throw new Error(`pair_request_failed:${result.error.message}`);
  return result.data;
}
/** Actor always comes from the session middleware, never request data. */
export async function approveWafeqPairSide(actor: string, input: PairInput) {
  validatePair(input);
  await call("_wf_pair_approve", {
    _actor: actor,
    _org: input.leftOrg,
    _connection: input.leftConnection,
    _other_connection: input.rightConnection,
    _key: input.key,
    _local_nodes: input.leftNodes,
    _other_nodes: input.rightNodes,
  });
  return { approved: true, simulationOnly: true };
}
export async function stageApprovedWafeqPair(actor: string, input: PairInput) {
  validatePair(input);
  await call("_wf_connection_authorize", {
    _actor: actor,
    _org: input.leftOrg,
    _connection: input.leftConnection,
    _action: "manage",
  });
  const approvals = await supabaseAdmin
    .from("wf_pair_approvals")
    .select("connection_id,actor")
    .eq("pair_key", input.key)
    .in("connection_id", [input.leftConnection, input.rightConnection])
    .in("other_connection", [input.leftConnection, input.rightConnection]);
  if (approvals.error || approvals.data.length !== 2)
    throw new Error("pair_independent_approval_required");
  const left = approvals.data.find((row) => row.connection_id === input.leftConnection),
    right = approvals.data.find((row) => row.connection_id === input.rightConnection);
  if (!left || !right) throw new Error("pair_independent_approval_required");
  const pair = await call("_wf_stage_pair", {
    _left_actor: left.actor,
    _left_org: input.leftOrg,
    _left_connection: input.leftConnection,
    _right_actor: right.actor,
    _right_org: input.rightOrg,
    _right_connection: input.rightConnection,
    _key: input.key,
    _left_nodes: input.leftNodes,
    _right_nodes: input.rightNodes,
  });
  return { pair, simulationOnly: true, realPostingEnabled: false };
}
export async function readWafeqPairStatus(
  actor: string,
  input: Pick<PairInput, "leftOrg" | "leftConnection" | "rightConnection" | "key">,
) {
  await call("_wf_connection_authorize", {
    _actor: actor,
    _org: input.leftOrg,
    _connection: input.leftConnection,
    _action: "manage",
  });
  const pair = await supabaseAdmin
    .from("wf_journey_pairs")
    .select("left_ids,right_ids")
    .eq("left_connection", input.leftConnection)
    .eq("right_connection", input.rightConnection)
    .eq("pair_key", input.key)
    .single();
  if (pair.error) throw new Error("pair_unavailable");
  const ids = [
    ...Object.values(pair.data.left_ids as JsonRow),
    ...Object.values(pair.data.right_ids as JsonRow),
  ].map(String);
  const operations = await supabaseAdmin
    .from("wf_operations")
    .select("simulation_state,state,wafeq_id")
    .in("id", ids);
  if (operations.error || operations.data.length !== ids.length) throw new Error("pair_incomplete");
  return {
    complete: operations.data.every((row) => row.simulation_state === "succeeded"),
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
