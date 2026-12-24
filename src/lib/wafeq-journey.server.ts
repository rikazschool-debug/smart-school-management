import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { JourneyPlan, JourneyRequest } from "./wafeq/journeys";
import { planWafeqJourney } from "./wafeq/journeys";
import type { JsonRow } from "./wafeq/financial";
import { requestHash } from "./wafeq/financial";

async function rpc<T>(fn: string, args: JsonRow): Promise<T> {
  const result = await supabaseAdmin.rpc(fn as never, args as never);
  if (result.error) {
    if (args["_actor"] && args["_org"] && args["_connection"])
      await supabaseAdmin.rpc(
        "_wf_denied" as never,
        {
          _actor: args["_actor"],
          _org: args["_org"],
          _connection: args["_connection"],
          _action: fn.replace(/^_wf_/, "").replaceAll("_", "."),
          _code: "denied",
        } as never,
      );
    throw new Error(`wafeq_journey_request_failed:${fn}:${result.error.message}`);
  }
  return result.data as T;
}
type Binding = { path: string; dependency: string };
function markerKey(value: string): string | null {
  const match = /^\[\[wafeq:([^\]]+)\]\]$/.exec(value);
  return match ? decodeURIComponent(match[1]!) : null;
}
function convertPayload(plan: JourneyPlan, payload: JsonRow, operationIds: Record<string, string>) {
  const bindings: Binding[] = [];
  const visit = (value: unknown, path: string): unknown => {
    if (typeof value === "string") {
      const key = markerKey(value);
      if (key) {
        const reference = plan.bindings.references[key];
        if (!reference) throw new Error("undeclared_placeholder");
        if (reference.id) return reference.id;
        const dependency = reference.nodeKey ? operationIds[reference.nodeKey] : undefined;
        if (!dependency || !path) throw new Error("dependency_binding_unavailable");
        if (
          !/^(contact|invoice|bill|credit_note|debit_note|purchase_order|prepayment_invoice)$/.test(
            path,
          ) &&
          !/^(invoice_payments|bill_payments|credit_note_payments|debit_note_payments|prepayments)\[(0|[1-9][0-9]{0,2})\]\.(invoice|bill|credit_note|debit_note|prepayment_invoice)$/.test(
            path,
          )
        )
          throw new Error("dependency_path_not_allowed");
        bindings.push({ path, dependency });
        return { $wf_dependency: dependency };
      }
    }
    if (Array.isArray(value)) return value.map((entry, index) => visit(entry, `${path}[${index}]`));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          visit(entry, path ? `${path}.${key}` : key),
        ]),
      );
    return value;
  };
  const converted = visit(payload, "") as JsonRow;
  return { payload: converted, bindings };
}
/** Persist a complete trusted graph, including its future official-ID bindings, before any worker claim. */
export async function preparePlannedWafeqJourney(
  actor: string,
  org: string,
  connection: string,
  request: JourneyRequest,
  rootProjection: JsonRow,
  event?: string,
) {
  if (request.scope.organization !== org || request.scope.connection !== connection)
    throw new Error("journey_scope_changed");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  const plan = planWafeqJourney(request);
  const rootSource = rootProjection["source"] as JsonRow;
  const projections = new Map<string, JsonRow>([
    [`${String(rootSource["source_type"])}:${String(rootSource["id"])}`, rootProjection],
  ]);
  const semanticIds = Object.fromEntries(plan.nodes.map((node) => [node.key, node.key]));
  const stagedNodes: JsonRow[] = [];
  if (plan.blockers.length)
    throw new Error(`journey_has_blockers:${JSON.stringify(plan.blockers)}`);
  const sequence = plan.order;
  for (const key of sequence) {
    const node = plan.nodes.find((item) => item.key === key);
    if (!node || !node.key || /[\r\n]/.test(node.key)) throw new Error("invalid_journey_node");
    let projection = rootProjection;
    if (node.source) {
      const sourceKey = `${node.source.type}:${node.source.id}`;
      const cached = projections.get(sourceKey);
      if (cached) projection = cached;
      else {
        projection = await rpc<JsonRow>("_wf_source_projection", {
          _actor: actor,
          _org: org,
          _connection: connection,
          _type: node.source.type,
          _id: node.source.id,
        });
        projections.set(sourceKey, projection);
      }
    }
    const converted = convertPayload(plan, node.payload, semanticIds);
    let originalDocumentId: string | undefined;
    if (node.target) {
      const key = markerKey(node.target);
      const reference = key ? plan.bindings.references[key] : undefined;
      if (!reference) throw new Error("invalid_update_target");
      if (reference.id) originalDocumentId = reference.id;
      else {
        const dependency = reference.nodeKey ? semanticIds[reference.nodeKey] : undefined;
        if (!dependency) throw new Error("dependency_binding_unavailable");
        converted.bindings.push({ path: "_original_document_id", dependency });
        converted.payload["_original_document_id"] = {
          $wf_dependency: dependency,
        };
      }
    }
    // Keep existing short identities so upgrading never duplicates already staged facts.
    const identity = /^[A-Za-z0-9_.:-]{1,145}$/.test(node.key) ? node.key : requestHash(node.key);
    const operation = `journey.${identity}.${node.method === "PATCH" ? "update" : "create"}`;
    const projectedSource = projection["source"] as JsonRow;
    stagedNodes.push({
      key: node.key,
      source_type: projectedSource["source_type"],
      source_id: projectedSource["id"],
      source_hash: projection["source_hash"],
      operation,
      request: {
        ...converted.payload,
        _simulation_blockers: plan.blockers,
        _document_kind: node.kind,
        ...(originalDocumentId ? { _original_document_id: originalDocumentId } : {}),
      },
      mapping: projection["mapping_snapshot"],
      dependencies: node.dependsOn,
      bindings: converted.bindings,
    });
  }
  return {
    nodes: stagedNodes,
    order: sequence,
    blockers: plan.blockers,
    counterparts: plan.counterparts,
  };
}
export async function stagePlannedWafeqJourney(
  actor: string,
  org: string,
  connection: string,
  request: JourneyRequest,
  rootProjection: JsonRow,
  event?: string,
) {
  const prepared = await preparePlannedWafeqJourney(
    actor,
    org,
    connection,
    request,
    rootProjection,
    event,
  );
  const operationIds = await rpc<Record<string, string>>("_wf_stage_journey", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _nodes: prepared.nodes,
    _event: event ?? null,
  });
  return {
    operationIds,
    order: prepared.order,
    rootId: prepared.order.length ? operationIds[prepared.order.at(-1)!] : null,
    blockers: prepared.blockers,
    counterparts: prepared.counterparts,
    simulationOnly: true as const,
    realPostingEnabled: false as const,
  };
}
/** Resolve only persisted synthetic results after the database has checked dependency success. */
export async function resolveSimulationDependencies(raw: JsonRow): Promise<JsonRow> {
  const bindings = Array.isArray(raw["_dependency_bindings"])
    ? (raw["_dependency_bindings"] as JsonRow[])
    : [];
  if (!bindings.length) return raw;
  const ids = [...new Set(bindings.map((binding) => String(binding["dependency"])))];
  const result = await supabaseAdmin
    .from("wf_operations")
    .select("id,simulation_state,simulation_result")
    .in("id", ids);
  if (result.error || result.data.length !== ids.length) throw new Error("dependencies_incomplete");
  if (result.data.some((row) => row.simulation_state !== "succeeded"))
    throw new Error("dependencies_incomplete");
  const resolved = new Map(
    result.data.map((row) => {
      const stored = row.simulation_result as JsonRow | null;
      const nested = stored?.["result"];
      const value =
        nested && typeof nested === "object" && !Array.isArray(nested)
          ? (nested as JsonRow)
          : stored;
      return [row.id, String(value?.["documentId"] ?? value?.["document_id"] ?? "")];
    }),
  );
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      if ("$wf_dependency" in value) {
        const id = resolved.get(String((value as JsonRow)["$wf_dependency"]));
        if (!id) throw new Error("dependency_official_id_missing");
        return id;
      }
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, visit(entry)]));
    }
    return value;
  };
  return visit(raw) as JsonRow;
}
