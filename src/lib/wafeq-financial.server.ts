import type {
  WafeqSourceProjection,
  WafeqFinancialClaim,
  WafeqSimulationClaim,
} from "./wafeq/rpc-results";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { postingYearAllowed } from "./wafeq/posting-scope";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "./wafeq/worker";
import { createIsolatedProvider } from "./wafeq/isolated-provider";
import {
  buildSourcePreview,
  requestHash,
  FINANCIAL_CONTRACTS,
  type DocumentKind,
  type JsonRow,
} from "./wafeq/financial";
import { createWafeqHttpProvider } from "./wafeq-transport.server";
import { liveReadRuntime, refreshOAuth, wafeqSecret } from "./wafeq.server";
import { isConnectionTestBackend } from "./connection-test-policy";
import { resolveSimulationDependencies } from "./wafeq-journey.server";
import { createWafeqAlternateFetch } from "./wafeq-alternate.server";
import { createDurableWafeqAlternateFetch } from "./wafeq-durable-alternate.server";
import { provePaymentSource, preflightStudentPayment } from "./wafeq/payment-proof";
import { safeWafeqOperationCode } from "./wafeq-operation-errors";
import { applyServiceItem, sendsRemovedServiceItem } from "./wafeq-service-item.server";
import { applyInvoiceGuardianFields } from "./wafeq-guardian-fields.server";
export { stagePlannedWafeqJourney } from "./wafeq-journey.server";
async function rpc<T = unknown>(fn: string, args: JsonRow): Promise<T> {
  const r = await supabaseAdmin.rpc(fn as never, args as never);
  if (r.error) throw new Error(safeWafeqOperationCode(r.error.message));
  return r.data as T;
}
export async function stageFinancialPreview(
  actor: string,
  org: string,
  connection: string,
  projection: JsonRow,
  invoiceDependenciesStaged = false,
) {
  const preview = buildSourcePreview(
    projection["source"] as JsonRow,
    projection["mapping_snapshot"] as JsonRow,
  );
  await applyServiceItem(connection, preview);
  await applyInvoiceGuardianFields(actor, org, connection, preview);
  if (invoiceDependenciesStaged)
    preview.blockers = preview.blockers.filter(
      (blocker) => blocker !== "invoice_dependency_unresolved",
    );
  const id = await rpc<string>("_wf_stage_preview", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _type: preview.source["source_type"],
    _id: preview.source["id"],
    _source_hash: projection["source_hash"],
    _operation: preview.operation,
    _request: {
      ...preview.payload,
      _simulation_blockers: preview.blockers,
      _document_kind: preview.kind,
    },
    _mapping: preview.mappingSnapshot,
  });
  return {
    id,
    blockers: preview.blockers,
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
/** Trusted source DAG: payment dependencies remain invoice facts, never receipt/bank-proof facts. */
export async function stageWafeqSourceJourney(
  actor: string,
  org: string,
  connection: string,
  sourceType: string,
  sourceId: string,
  event?: string,
) {
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  if (
    ["pc_expenses", "pc_refunds", "pc_requests", "pc_custodies", "pc_moves", "pc_disb"].includes(
      sourceType,
    )
  ) {
    const { stageWafeqProcurementJourney } = await import("./wafeq-procurement.server");
    return stageWafeqProcurementJourney(actor, org, connection, sourceType, sourceId);
  }
  const project = async (type: string, id: string) => {
    // PostgreSQL source hash must come from its own canonical representation.
    const projection = await rpc<WafeqSourceProjection>("_wf_source_projection", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _type: type,
      _id: id,
    });
    return projection;
  };
  if (sourceType === "sf_obligations") {
    const imported = await supabaseAdmin
      .from("sf_obligations")
      .select("invoice_manual_required,invoice_manual_requested_at,invoice_manual_connection_id")
      .eq("id", sourceId)
      .eq("status", "pending")
      .maybeSingle();
    if (imported.error) throw new Error("worker_queue_unavailable");
    if (
      imported.data?.invoice_manual_required &&
      (!imported.data.invoice_manual_requested_at ||
        imported.data.invoice_manual_connection_id !== connection)
    )
      throw new Error("import_invoice_manual_required");
  }
  const projection = await project(sourceType, sourceId);
  if (
    sourceType === "sf_collections" &&
    projection.source.wafeq_id &&
    projection.source.accounting_confirmed === true
  ) {
    const saved = await supabaseAdmin
      .from("wf_operations")
      .select("id,wafeq_id")
      .eq("connection_id", connection)
      .eq("source_type", sourceType)
      .eq("source_id", sourceId)
      .eq("operation", "payment.create")
      .eq("state", "succeeded")
      .eq("wafeq_id", projection.source.wafeq_id)
      .single();
    if (saved.error || !saved.data) throw new Error("payment_identity_conflict");
    return {
      id: saved.data.id,
      blockers: [],
      simulationOnly: true,
      realPostingEnabled: false,
      dependencies: [],
      externalPostingEnabled: false,
      replayed: true,
    };
  }
  if (sourceType === "sf_collections") {
    const approvals = buildSourcePreview(projection.source, projection.mapping_snapshot).blockers;
    const missing = approvals.find(
      (code) =>
        code === "accountant_approval_required" || code === "bank_matching_approval_required",
    );
    if (missing) throw new Error(missing); // Never freeze a bank-payment snapshot before its approval.
  }
  if (sourceType === "sf_pos_settlements") {
    const settlement = await rpc<{ issues: string[]; payload: JsonRow; tax_return: JsonRow }>(
      "_sf_pos_settlement_payload",
      {
        _settlement: sourceId,
        _connection: connection,
      },
    );
    const blockers = Array.isArray(settlement.issues)
      ? settlement.issues.map(String)
      : ["unverified_settlement"];
    const id = await rpc<string>("_wf_stage_preview", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _type: sourceType,
      _id: sourceId,
      _source_hash: projection.source_hash,
      _operation: "journal.create",
      _request: {
        ...settlement.payload,
        _simulation_blockers: [...blockers, "isolated_test_mode"],
        _tax_return_snapshot: settlement.tax_return,
      },
      _mapping: projection.mapping_snapshot,
    });
    return {
      id,
      blockers,
      simulationOnly: true,
      realPostingEnabled: false,
      dependencies: [],
      externalPostingEnabled: false,
    };
  }
  let source = projection.source as JsonRow;
  const nodes: JsonRow[] = [];
  const dependencyKeys = new Map<string, string>();
  let allocations = Array.isArray(source["allocations"])
    ? (source["allocations"] as JsonRow[])
    : [];
  if (
    sourceType === "sf_collections" &&
    allocations.some((a) => !a["wafeq_id"] && a["obligation_id"])
  ) {
    const linked = await supabaseAdmin
      .from("wf_operations")
      .select("source_id,wafeq_id")
      .eq("connection_id", connection)
      .eq("source_type", "sf_obligations")
      .eq("operation", "invoice.create")
      .eq("state", "succeeded")
      .in(
        "source_id",
        allocations.map((a) => String(a["obligation_id"])),
      );
    if (linked.error) throw new Error("dependencies_incomplete");
    allocations = allocations.map((a) => {
      const matches = linked.data.filter((d) => d.source_id === a["obligation_id"] && d.wafeq_id);
      return !a["wafeq_id"] && matches.length === 1 ? { ...a, wafeq_id: matches[0]!.wafeq_id } : a;
    });
    source = { ...source, allocations };
  }
  const add = async (
    key: string,
    projected: JsonRow,
    dependencies: string[] = [],
    bindings: JsonRow[] = [],
  ) => {
    const preview = buildSourcePreview(
      projected["source"] as JsonRow,
      projected["mapping_snapshot"] as JsonRow,
    );
    // The sent invoice carries the owner-approved per-grade item of the finance preview, never one Wafeq removed.
    await applyServiceItem(connection, preview);
    await applyInvoiceGuardianFields(actor, org, connection, preview);
    if (bindings.length)
      preview.blockers = preview.blockers.filter(
        (blocker) => blocker !== "invoice_dependency_unresolved",
      );
    nodes.push({
      key,
      source_type: preview.source["source_type"],
      source_id: preview.source["id"],
      source_hash: projected["source_hash"],
      operation: preview.operation,
      request: {
        ...preview.payload,
        _simulation_blockers: preview.blockers,
        _document_kind: preview.kind,
      },
      mapping: preview.mappingSnapshot,
      dependencies,
      bindings,
    });
    return preview;
  };
  if (sourceType === "sf_collections") {
    // Payments may use existing invoices only. Invoice creation is a separate explicit action.
    if (allocations.some((a) => !a["wafeq_id"]))
      throw new Error("payment_original_invoice_required");
    for (const allocation of allocations)
      if (!allocation["wafeq_id"] && allocation["obligation_id"]) {
        const obligation = String(allocation["obligation_id"]);
        if (!dependencyKeys.has(obligation)) {
          const key = `invoice:${obligation}`;
          dependencyKeys.set(obligation, key);
          await add(key, await project("sf_obligations", obligation));
        }
      }
  }
  const bindings = allocations.flatMap((allocation, index) => {
    const dependency = dependencyKeys.get(String(allocation["obligation_id"]));
    return dependency ? [{ path: `invoice_payments[${index}].invoice`, dependency }] : [];
  });
  const preview = await add(
    "root",
    { ...projection, source },
    [...dependencyKeys.values()],
    bindings,
  );
  const ids = await rpc<Record<string, string>>("_wf_stage_journey", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _nodes: nodes,
    _event: event ?? null,
  });
  return {
    id: ids["root"],
    blockers: preview.blockers,
    simulationOnly: true,
    realPostingEnabled: false,
    dependencies: [...dependencyKeys.values()].map((key) => ids[key]),
    externalPostingEnabled: false,
  };
}
/** Existing test control stages the same resource-specific journey as the real worker, never an envelope. */
export async function prepareSyntheticStudentJourneys(
  actor: string,
  org: string,
  connection: string,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  const current = await supabaseAdmin
    .from("wf_connections")
    .select("id,name,environment,status,financial_posting_enabled")
    .eq("id", connection)
    .eq("org_id", org)
    .single();
  if (
    current.error ||
    current.data.name !== "اختبار" ||
    current.data.environment !== "demo" ||
    current.data.status !== "connected" ||
    current.data.financial_posting_enabled
  )
    throw new Error("isolated_test_connection_required");
  const students = await supabaseAdmin
    .from("students")
    .select("id")
    .eq("school_id", "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427")
    .eq("is_synthetic", true);
  if (students.error || students.data.length !== 2)
    throw new Error("synthetic_student_scope_required");
  const collections = await supabaseAdmin
    .from("sf_collections")
    .select("id,student_id")
    .eq("school_id", "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427")
    .eq("org_id", org)
    .in(
      "student_id",
      students.data.map((s) => s.id),
    )
    .like("ref", "SYN-PHASE2-WORK-%")
    .is("wafeq_id", null)
    .neq("status", "reversed");
  if (collections.error) throw new Error("test_collections_unavailable");
  const items = [];
  let staged = 0,
    blocked = 0;
  for (const collection of collections.data) {
    try {
      const projection = await rpc<WafeqSourceProjection>("_wf_source_projection", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _type: "sf_collections",
        _id: collection.id,
      });
      const eligibility = buildSourcePreview(
        projection.source,
        projection.mapping_snapshot,
      ).blockers;
      if (
        eligibility.includes("accountant_approval_required") ||
        eligibility.includes("bank_matching_approval_required")
      ) {
        blocked++;
        items.push({ collection: collection.id, issues: eligibility });
        continue;
      }
      const result = await stageWafeqSourceJourney(
        actor,
        org,
        connection,
        "sf_collections",
        collection.id,
      );
      staged++;
      if (result.blockers.length) blocked++;
      items.push({
        collection: collection.id,
        staged: result.id,
        issues: result.blockers,
      });
    } catch {
      blocked++;
      items.push({
        collection: collection.id,
        issues: ["source_or_mapping_requires_review"],
      });
    }
  }
  return { staged, blocked, external_send: false, synthetic_only: true, items };
}
/** Consumes existing financial facts only; receipts and bank evidence never become new payment facts. */
export async function prepareWafeqOutbox(actor: string, org: string, connection: string) {
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  let prepared = 0,
    needsReview = 0;
  const issues: { eventId: string; code: string }[] = [];
  for (let offset = 0; offset < 10000; offset += 50) {
    const events = await supabaseAdmin
      .from("sf_events")
      .select("id,action,subject_id")
      .eq("org_id", org)
      .in("action", ["obligation_create", "collection_record", "transfer_approved"])
      .order("created_at", { ascending: true })
      .order("id")
      .range(offset, offset + 49);
    if (events.error) throw new Error("outbox_events_unavailable");
    for (const event of events.data) {
      const outbox = await supabaseAdmin
        .from("sf_outbox")
        .select("event_id")
        .eq("event_id", event.id)
        .maybeSingle();
      if (outbox.error) throw new Error("outbox_unavailable");
      if (!outbox.data || !event.subject_id) continue;
      const type = event.action === "obligation_create" ? "sf_obligations" : "sf_collections";
      let id = event.subject_id;
      if (event.action === "transfer_approved") {
        const transfer = await supabaseAdmin
          .from("sf_pending_transfers")
          .select("collection_id,status")
          .eq("id", id)
          .maybeSingle();
        if (
          transfer.error ||
          !transfer.data?.collection_id ||
          transfer.data.status !== "approved"
        ) {
          needsReview++;
          issues.push({
            eventId: event.id,
            code: "accountant_approval_required",
          });
          continue;
        }
        id = transfer.data.collection_id;
      }
      try {
        const result = await stageWafeqSourceJourney(actor, org, connection, type, id, event.id);
        if (result.blockers.length) {
          needsReview++;
          issues.push({
            eventId: event.id,
            code: result.blockers[0] ?? "source_requires_review",
          });
        } else prepared++;
      } catch (cause) {
        needsReview++;
        issues.push({
          eventId: event.id,
          code: safeWafeqOperationCode(cause instanceof Error ? cause.message : ""),
        });
      }
    }
    if (events.data.length < 50)
      return {
        prepared,
        needsReview,
        issues: issues.slice(0, 100),
        complete: true,
        externalPostingEnabled: false,
      };
  }
  return {
    prepared,
    needsReview,
    issues: issues.slice(0, 100),
    complete: false,
    reason: "outbox_scan_limit",
    externalPostingEnabled: false,
  };
}

/** Called after the RLS-bound collection action. A paused integration never stages or sends. */
export async function processRecordedCollection(actor: string, org: string, collectionId: string) {
  const postingEnv = postingEnvironment();
  if (!postingEnv) throw new Error("wafeq_test_backend_required");
  const saved = await supabaseAdmin
    .from("sf_collections")
    .select("id,org_id,method,status,wafeq_id,accounting_confirmed")
    .eq("id", collectionId)
    .eq("org_id", org)
    .single();
  if (saved.error || saved.data.status === "reversed") throw new Error("payment_source_mismatch");
  if (saved.data.wafeq_id && saved.data.accounting_confirmed)
    return {
      queued: false,
      postingEnabled: false,
      alreadyAccounted: true,
      documentId: saved.data.wafeq_id,
    };
  if (saved.data.method === "bank") {
    const review = await supabaseAdmin
      .from("sf_pending_transfers")
      .select("status")
      .eq("collection_id", collectionId)
      .maybeSingle();
    if (review.error || review.data?.status !== "approved")
      return { queued: true, postingEnabled: false, bankReviewRequired: true };
  }
  const connections = await supabaseAdmin
    .from("wf_connections")
    .select("financial_posting_enabled,status,environment")
    .eq("org_id", org);
  if (connections.error) throw new Error("worker_connections_unavailable");
  if (
    !connections.data.some(
      (c) =>
        c.financial_posting_enabled && c.status === "connected" && c.environment === postingEnv,
    )
  )
    return { queued: true, postingEnabled: false };
  const result = await runExternalWafeqWorker(actor, org, collectionId);
  const current = await supabaseAdmin
    .from("sf_collections")
    .select("wafeq_id,accounting_confirmed")
    .eq("id", collectionId)
    .eq("org_id", org)
    .single();
  const confirmed =
    !current.error && current.data.accounting_confirmed === true && !!current.data.wafeq_id;
  return {
    queued: true,
    postingEnabled: result.enabled,
    processed: result.processed,
    accountingConfirmed: confirmed,
    documentId: confirmed ? current.data!.wafeq_id : null,
  };
}
/** Called after the RLS-bound student save. Sends only this student's own unsent invoices, and only when the owner
 * opened sending for their academic year and the caller holds Wafeq authority; otherwise they stay held. */
export async function issueStudentInvoices(actor: string, org: string, studentId: string) {
  const postingEnv = postingEnvironment();
  if (!postingEnv) return { state: "closed" as const, total: 0, sent: 0 };
  const rows = await supabaseAdmin
    .from("sf_obligations")
    .select("id,year_id,wafeq_id,status,school_id,invoice_manual_required,schools!inner(org_id)")
    .eq("student_id", studentId)
    .eq("schools.org_id", org);
  if (rows.error) throw new Error("worker_queue_unavailable");
  const open = rows.data.filter(
    (o) =>
      !o.invoice_manual_required &&
      !o.wafeq_id &&
      !["cancelled", "void", "reversed"].includes(String(o.status)),
  );
  if (!open.length) return { state: "none" as const, total: 0, sent: 0 };
  const connections = await supabaseAdmin
    .from("wf_connections")
    .select("id,financial_posting_enabled,posting_year_ids,status,environment")
    .eq("org_id", org);
  if (connections.error) throw new Error("worker_connections_unavailable");
  const live = connections.data.filter(
    (c) => c.financial_posting_enabled && c.status === "connected" && c.environment === postingEnv,
  );
  if (!live.length) return { state: "closed" as const, total: open.length, sent: 0 };
  const targets = open.filter((o) =>
    live.some((c) =>
      postingYearAllowed(c.posting_year_ids as string[] | null, "sf_obligations", [
        o.year_id as string | null,
      ]),
    ),
  );
  if (!targets.length) return { state: "year_not_approved" as const, total: open.length, sent: 0 };
  // Owner decision (Dec 17 2026): opening the switch delegates sending to whoever saves the student. The worker runs under
  // the still-authorized owner who opened it, and the registrar who saved the student is recorded in the audit trail.
  const holds = async (user: string) => {
    const r = await supabaseAdmin.rpc(
      "_wf_allowed" as never,
      { _org: org, _actor: user, _action: "manage" } as never,
    );
    return !r.error && r.data === true;
  };
  let authority = actor;
  if (!(await holds(actor))) {
    const opened = await supabaseAdmin
      .from("wf_audit")
      .select("actor,connection_id")
      .eq("org_id", org)
      .eq("action", "posting.enabled")
      .in(
        "connection_id",
        live.map((c) => String(c.id)),
      )
      .order("created_at", { ascending: false })
      .limit(1);
    const opener = opened.error ? null : (opened.data[0]?.actor as string | null | undefined);
    if (!opener || !(await holds(opener)))
      return {
        state: "waiting_authority" as const,
        total: open.length,
        sent: 0,
      };
    authority = opener;
    for (const c of live)
      await rpc("_wf_audit", {
        _org: org,
        _connection: c.id,
        _actor: actor,
        _action: "worker.student_save_handoff",
        _before: null,
        _after: {
          student_id: studentId,
          obligation_ids: targets.map((o) => o.id),
          delegated_by: opener,
        },
        _reason: null,
      });
  }
  await runExternalWafeqWorker(
    authority,
    org,
    undefined,
    targets.map((o) => String(o.id)),
  );
  const after = await supabaseAdmin
    .from("sf_obligations")
    .select("id,wafeq_id")
    .in(
      "id",
      targets.map((o) => String(o.id)),
    );
  const sent = after.error ? 0 : after.data.filter((o) => !!o.wafeq_id).length;
  return {
    state: sent === targets.length ? ("sent" as const) : ("held" as const),
    total: open.length,
    sent,
  };
}
/** No fetch parameter and no live transport: synthetic outcome cannot become Wafeq confirmation. */
export async function simulateFinancialOperation(
  actor: string,
  org: string,
  connection: string,
  id: string,
) {
  const claim = await rpc<WafeqSimulationClaim>("_wf_sim_claim", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
  });
  const raw = await resolveSimulationDependencies(claim.request as JsonRow);
  const blockers = Array.isArray(raw["_simulation_blockers"])
    ? raw["_simulation_blockers"].map(String)
    : ["unverified_contract"];
  const source = claim.source as JsonRow;
  const operation = String(claim.operation ?? "");
  const kind = String(raw["_document_kind"] ?? operation.split(".")[0]) as DocumentKind;
  if (!(kind in FINANCIAL_CONTRACTS)) blockers.push("unsupported_document_kind");
  const payload = Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_")));
  const request: DispatchRequest = {
    kind,
    method: operation.endsWith(".update") ? "PATCH" : "POST",
    payload,
    idempotencyKey: String(claim.idempotency_key ?? ""),
    organization: String(claim.organization_id ?? ""),
    ...(raw["_original_document_id"] ? { documentId: String(raw["_original_document_id"]) } : {}),
  };
  const secret = await wafeqSecret(connection);
  const transport = secret
    ? (createDurableWafeqAlternateFetch({ ...secret, connection_id: connection }, actor) ??
      createWafeqAlternateFetch({ ...secret, connection_id: connection }))
    : null;
  const provider = transport
    ? {
        ...createWafeqHttpProvider(
          { kind: "apiKey" as const, value: String(secret["api_key"]) },
          async () => true,
          transport,
        ),
        mode: "isolated" as const,
      }
    : createIsolatedProvider();
  const result =
    kind in FINANCIAL_CONTRACTS
      ? await dispatchFinancial(provider, request, blockers, Number(claim.attempts ?? 1))
      : {
          outcome: "needs_review" as const,
          retrySeconds: 0,
          result: {
            synthetic: true,
            code: "unsupported_contract",
            noExternalRequest: true,
          },
        };
  await rpc("_wf_sim_finish", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
    _fence: claim.fence,
    _outcome: result.outcome,
    _result: { ...result.result, school_id: source["school_id"] },
    _retry_seconds: result.retrySeconds,
  });
  return {
    simulationOnly: true,
    outcome: result.outcome,
    realPostingEnabled: false,
  };
}
/** Uses the same saved operation claims as the UI; no external posting path is opened. */
export async function runSimulationWafeqWorker(
  actor: string,
  org: string,
  connection: string,
  limit = 20,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  await rpc("_wf_sim_recover_expired", {
    _actor: actor,
    _org: org,
    _connection: connection,
  });
  const unknown = await supabaseAdmin
    .from("wf_operations")
    .select("id")
    .eq("connection_id", connection)
    .eq("simulation_state", "unknown")
    .order("id")
    .limit(Math.max(1, Math.min(limit, 100)));
  if (unknown.error) throw new Error("simulation_queue_unavailable");
  let recovered = 0;
  for (const operation of unknown.data)
    try {
      if ((await recoverSimulationWafeqOperation(actor, org, connection, operation.id)).recovered)
        recovered++;
    } catch {
      /* Remains unknown; never dispatch. */
    }
  const queue = (await rpc("_wf_sim_runnable", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _limit: Math.max(1, Math.min(limit, 100)),
  })) as { id: string }[];
  let processed = 0,
    deferred = 0;
  for (const operation of queue) {
    try {
      await simulateFinancialOperation(actor, org, connection, operation.id);
      processed++;
    } catch {
      deferred++;
    }
  }
  return {
    processed,
    deferred,
    recovered,
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
/** Recover by reading a unique complete match; an unknown write is never dispatched again. */
export async function recoverSimulationWafeqOperation(
  actor: string,
  org: string,
  connection: string,
  id: string,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  const stored = await supabaseAdmin
    .from("wf_operations")
    .select("request_payload,operation,fence,idempotency_key,simulation_state")
    .eq("connection_id", connection)
    .eq("id", id)
    .single();
  if (stored.error || stored.data.simulation_state !== "unknown")
    throw new Error("unknown_operation_required");
  const secret = await wafeqSecret(connection);
  const transport =
    createDurableWafeqAlternateFetch({ ...secret, connection_id: connection }, actor) ??
    createWafeqAlternateFetch({ ...secret, connection_id: connection });
  if (!transport)
    return {
      recovered: false,
      reason: "alternate_provider_required",
      simulationOnly: true,
    };
  const raw = await resolveSimulationDependencies(stored.data.request_payload as JsonRow);
  const request: DispatchRequest = {
    kind: String(raw["_document_kind"]) as DocumentKind,
    method: stored.data.operation.endsWith(".update") ? "PATCH" : "POST",
    payload: Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_"))),
    idempotencyKey: stored.data.idempotency_key,
    organization: String(secret["wafeq_organization_id"]),
    ...(raw["_original_document_id"] ? { documentId: String(raw["_original_document_id"]) } : {}),
  };
  if (!(request.kind in FINANCIAL_CONTRACTS)) throw new Error("unsupported_document_kind");
  const provider = {
    ...createWafeqHttpProvider(
      { kind: "apiKey" as const, value: String(secret["api_key"]) },
      async () => true,
      transport,
    ),
    mode: "isolated" as const,
  };
  const outcome = await recoverFinancial(provider, request);
  if (outcome.outcome !== "succeeded")
    return {
      recovered: false,
      reason: "unique_match_not_proven",
      simulationOnly: true,
    };
  const document = await provider.retrieve(
    request.kind,
    String(outcome.result["documentId"]),
    request.organization,
  );
  if (!document)
    return {
      recovered: false,
      reason: "document_unavailable",
      simulationOnly: true,
    };
  const recovered = await rpc("_wf_sim_resolve", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
    _fence: stored.data.fence,
    _document: document,
  });
  return {
    recovered: recovered === true,
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
type InvoiceBatchScope = {
  connection: {
    id: string;
    org_id: string;
    financial_posting_enabled: boolean;
    posting_year_ids: string[] | null;
    status: string;
    environment: string;
  };
  schoolIds: string[];
};
/** Owner-only invoice scope: the exact open demo connection, approved year and its approved branch links. */
async function invoiceBatchScope(
  actor: string,
  org: string,
  connection: string,
  yearId: string,
): Promise<InvoiceBatchScope> {
  const postingEnv = postingEnvironment();
  if (!postingEnv) throw new Error("wafeq_test_backend_required");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  if ((await rpc("_wf_owner", { _org: org, _actor: actor })) !== true)
    throw new Error("owner_required");
  const current = await supabaseAdmin
    .from("wf_connections")
    .select("id,org_id,financial_posting_enabled,posting_year_ids,status,environment")
    .eq("id", connection)
    .eq("org_id", org)
    .single();
  if (
    current.error ||
    !current.data.financial_posting_enabled ||
    current.data.status !== "connected" ||
    current.data.environment !== postingEnv
  )
    throw new Error("financial_posting_disabled");
  if (
    !postingYearAllowed(current.data.posting_year_ids as string[] | null, "sf_obligations", [
      yearId,
    ])
  )
    throw new Error("posting_year_not_approved");
  const links = await supabaseAdmin
    .from("wf_school_links")
    .select("school_id")
    .eq("connection_id", connection)
    .eq("approved", true)
    .is("cancelled_at", null);
  if (links.error) throw new Error("worker_queue_unavailable");
  const schoolIds = links.data.map((link) => String(link.school_id));
  const year = schoolIds.length
    ? await supabaseAdmin
        .from("academic_years")
        .select("id")
        .eq("id", yearId)
        .in("school_id", schoolIds)
        .maybeSingle()
    : { data: null, error: null };
  if (year.error || !year.data) throw new Error("posting_year_not_approved");
  return { connection: current.data, schoolIds };
}
/** Read a bounded, exact backlog; this Supabase project disables PostgREST aggregate functions. */
export async function readWafeqInvoiceBacklog(
  actor: string,
  org: string,
  connection: string,
  yearId: string,
) {
  const scope = await invoiceBatchScope(actor, org, connection, yearId);
  const result = await supabaseAdmin
    .from("sf_obligations")
    .select("id,amount", { count: "exact" })
    .eq("year_id", yearId)
    .in("school_id", scope.schoolIds)
    .eq("status", "pending")
    .is("wafeq_id", null)
    .limit(10000);
  if (result.error) throw new Error("worker_queue_unavailable");
  if (result.count != null && result.count > result.data.length)
    throw new Error("backlog_incomplete_read");
  const ids = result.data.map((row) => String(row.id));
  const successful = ids.length
    ? await supabaseAdmin
        .from("wf_operations")
        .select("source_id")
        .eq("connection_id", connection)
        .eq("source_type", "sf_obligations")
        .eq("operation", "invoice.create")
        .eq("state", "succeeded")
        .not("wafeq_id", "is", null)
        .in("source_id", ids)
    : { data: [], error: null };
  if (successful.error) throw new Error("worker_queue_unavailable");
  const issued = new Set(successful.data.map((row) => String(row.source_id)));
  const waiting = result.data.filter((row) => !issued.has(String(row.id)));
  return {
    pending: waiting.length,
    amount: waiting.reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
    yearId,
    connectionId: connection,
  };
}
/** One cursor-bound DRAFT-invoice batch. Prior successes are reused, terminal failures stay held, and no payment is staged. */
export async function processWafeqInvoiceBatch(
  actor: string,
  org: string,
  connection: string,
  yearId: string,
  cursor: string | null,
  reason: string,
  limit = 10,
) {
  const scope = await invoiceBatchScope(actor, org, connection, yearId);
  const size = Math.max(1, Math.min(Math.trunc(limit), 10));
  let query = supabaseAdmin
    .from("sf_obligations")
    .select("id,amount,student_id,school_id")
    .eq("year_id", yearId)
    .in("school_id", scope.schoolIds)
    .eq("status", "pending")
    .is("wafeq_id", null)
    .order("id");
  if (cursor) query = query.gt("id", cursor);
  const selected = await query.limit(size);
  if (selected.error) throw new Error("worker_queue_unavailable");
  const rows = selected.data;
  const sourceIds = rows.map((row) => String(row.id));
  const prior = sourceIds.length
    ? await supabaseAdmin
        .from("wf_operations")
        .select("source_id,state,wafeq_id,last_error")
        .eq("connection_id", connection)
        .eq("source_type", "sf_obligations")
        .eq("operation", "invoice.create")
        .in("source_id", sourceIds)
    : { data: [], error: null };
  if (prior.error) throw new Error("worker_queue_unavailable");
  const priorSuccess = new Map(
    prior.data
      .filter((item) => item.state === "succeeded" && item.wafeq_id)
      .map((item) => [String(item.source_id), item]),
  );
  const targets = sourceIds.filter((id) => !priorSuccess.has(id));
  if (targets.length)
    await runExternalWafeqWorker(actor, org, undefined, targets, {
      connectionId: connection,
      prepareSources: false,
      limit: size,
    });
  const after = sourceIds.length
    ? await supabaseAdmin
        .from("wf_operations")
        .select("source_id,state,wafeq_id,last_error")
        .eq("connection_id", connection)
        .eq("source_type", "sf_obligations")
        .eq("operation", "invoice.create")
        .in("source_id", sourceIds)
    : { data: [], error: null };
  if (after.error) throw new Error("worker_queue_unavailable");
  const items = rows.map((row) => {
    const sourceId = String(row.id),
      existing = priorSuccess.get(sourceId),
      current =
        after.data.find(
          (item) =>
            String(item.source_id) === sourceId && item.state === "succeeded" && item.wafeq_id,
        ) ?? after.data.find((item) => String(item.source_id) === sourceId);
    const succeeded = !!(existing || (current?.state === "succeeded" && current.wafeq_id));
    return {
      sourceId,
      amount: Number(row.amount),
      state: succeeded ? "succeeded" : String(current?.state ?? "held"),
      documentId: existing?.wafeq_id ?? current?.wafeq_id ?? null,
      code: succeeded
        ? null
        : safeWafeqOperationCode(String(current?.last_error ?? "policy_or_dependency_missing")),
      reused: !!existing,
    };
  });
  const sent = items.filter((item) => item.state === "succeeded" && !item.reused).length;
  const review = items.filter((item) => item.state !== "succeeded").length;
  const nextCursor = rows.length ? String(rows[rows.length - 1]!.id) : cursor;
  const done = rows.length < size;
  const audit = await supabaseAdmin.rpc(
    "_wf_audit" as never,
    {
      _org: org,
      _connection: connection,
      _actor: actor,
      _action: "worker.invoice_batch",
      _before: null,
      _after: { year_id: yearId, scanned: items.length, sent, review, done },
      _reason: reason,
    } as never,
  );
  return {
    items,
    scanned: items.length,
    sent,
    review,
    done,
    nextCursor,
    auditRecorded: !audit.error,
  };
}
/** Existing scheduler: recover/process already-staged financial operations only; new facts still use their source handoff. */
export async function runScheduledWafeqFinancialWorker(limit = 5) {
  const postingEnv = postingEnvironment();
  if (!postingEnv)
    return {
      enabled: false as const,
      connections: 0,
      processed: 0,
      deferred: 0,
      stagedSourcesOnly: true,
      reason: "wafeq_test_backend_required",
    };
  const live = await supabaseAdmin
    .from("wf_connections")
    .select("id,org_id")
    .eq("financial_posting_enabled", true)
    .eq("status", "connected")
    .eq("environment", postingEnv);
  if (live.error) throw new Error("worker_connections_unavailable");
  let processed = 0,
    deferred = 0;
  for (const connection of live.data) {
    const opened = await supabaseAdmin
      .from("wf_audit")
      .select("actor")
      .eq("org_id", connection.org_id)
      .eq("connection_id", connection.id)
      .eq("action", "posting.enabled")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      opened.error ||
      !opened.data?.actor ||
      (await rpc("_wf_owner", {
        _org: connection.org_id,
        _actor: opened.data.actor,
      })) !== true
    ) {
      deferred++;
      continue;
    }
    try {
      const result = await runExternalWafeqWorker(
        String(opened.data.actor),
        String(connection.org_id),
        undefined,
        undefined,
        { connectionId: String(connection.id), prepareSources: false, limit },
      );
      processed += result.processed;
      deferred += "deferred" in result ? result.deferred : 0;
    } catch {
      deferred++;
    }
  }
  return {
    enabled: true as const,
    connections: live.data.length,
    processed,
    deferred,
    stagedSourcesOnly: true,
  };
}

/** Installed real worker entry. The database posting gate and owner-approved years stay authoritative. */
export async function runExternalWafeqWorker(
  actor: string,
  org: string,
  recordedCollectionId?: string,
  obligationIds?: string[],
  options?: { connectionId?: string; prepareSources?: boolean; limit?: number },
) {
  const postingEnv = postingEnvironment();
  if (!postingEnv) throw new Error("wafeq_test_backend_required");
  const listed = await supabaseAdmin
    .from("wf_connections")
    .select(
      "id,revision,financial_posting_enabled,posting_year_ids,status,environment,wafeq_organization_id",
    )
    .eq("org_id", org);
  if (listed.error) throw new Error("worker_connections_unavailable");
  const connections = listed.data.filter(
    (c) =>
      c.financial_posting_enabled &&
      c.status === "connected" &&
      c.environment === postingEnv &&
      (!options?.connectionId || c.id === options.connectionId),
  );
  if (!connections.length)
    return {
      enabled: false as const,
      processed: 0,
      deferred: 0,
      reason: "financial_posting_disabled",
    };
  let processed = 0;
  let deferred = 0;
  for (const connection of connections) {
    await rpc("_wf_connection_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection.id,
      _action: "manage",
    });
    // Immediate collection handoff visits only its own graph, not the entire historical backlog.
    let targetIds: string[] | undefined;
    let approvedSince: string | undefined;
    if (postingEnv === "live") {
      const eligible = await rpc<{
        since: string;
        facts: Array<{ id: string; source: string; kind: string }>;
      }>("_wf_live_facts", {
        _actor: actor,
        _org: org,
        _connection: connection.id,
        _limit: options?.limit ?? 5,
      });
      if (!Number.isFinite(Date.parse(eligible.since)))
        throw new Error("posting_approval_required");
      approvedSince = eligible.since;
      if (!recordedCollectionId && !obligationIds) {
        for (const fact of eligible.facts) {
          try {
            await stageWafeqSourceJourney(
              actor,
              org,
              connection.id,
              fact.kind,
              fact.source,
              fact.id,
            );
          } catch {
            deferred++;
          }
        }
      }
    }
    if (recordedCollectionId) {
      const event = await supabaseAdmin
        .from("sf_events")
        .select("id")
        .eq("org_id", org)
        .eq("subject_id", recordedCollectionId)
        .eq("action", "collection_record")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (event.error || !event.data) {
        deferred++;
        continue;
      }
      try {
        const target = await stageWafeqSourceJourney(
          actor,
          org,
          connection.id,
          "sf_collections",
          recordedCollectionId,
          event.data.id,
        );
        targetIds = [target.id, ...target.dependencies].filter(
          (id): id is string => typeof id === "string",
        );
      } catch {
        deferred++;
        continue;
      }
    } else if (obligationIds) {
      // Student-save and bulk handoffs visit only their selected invoices; a source that cannot be staged stays held.
      targetIds = [];
      for (const obligation of obligationIds) {
        try {
          targetIds.push(
            String(
              (
                await stageWafeqSourceJourney(
                  actor,
                  org,
                  connection.id,
                  "sf_obligations",
                  obligation,
                )
              ).id,
            ),
          );
        } catch {
          deferred++;
        }
      }
      if (!targetIds.length) continue;
    } else if (postingEnv === "demo" && options?.prepareSources !== false)
      await prepareWafeqOutbox(actor, org, connection.id);
    await rpc("_wf_fin_recover_expired", {
      _actor: actor,
      _org: org,
      _connection: connection.id,
    });
    let pending = supabaseAdmin
      .from("wf_operations")
      .select("id,state,operation,request_payload,source_type,source_id,dependency_ids")
      .eq("connection_id", connection.id)
      .in("state", ["blocked", "pending", "failed", "unknown"])
      .or("state.eq.unknown,and(attempts.lt.5,or(last_error.is.null,last_error.neq.dead_letter))")
      .or(`next_retry_at.is.null,next_retry_at.lte.${new Date().toISOString()}`);
    if (approvedSince)
      pending = pending
        .gte("created_at", approvedSince)
        .in("source_type", ["sf_obligations", "sf_collections"]);
    if (targetIds) pending = pending.in("id", targetIds);
    const queue = await pending
      .order("created_at")
      .limit(Math.max(1, Math.min(options?.limit ?? 20, 20)));
    if (queue.error) throw new Error("worker_queue_unavailable");
    for (const item of queue.data) {
      try {
        if (item.source_type === "sf_obligations") {
          const imported = await supabaseAdmin
            .from("sf_obligations")
            .select(
              "invoice_manual_required,invoice_manual_requested_at,invoice_manual_connection_id",
            )
            .eq("id", item.source_id)
            .single();
          if (
            imported.error ||
            (imported.data.invoice_manual_required &&
              (!imported.data.invoice_manual_requested_at ||
                imported.data.invoice_manual_connection_id !== connection.id))
          ) {
            deferred++;
            continue;
          }
        }
        // Owner-approved scope: only student documents of the approved academic years leave Rikaz.
        if (
          !postingYearAllowed(
            connection.posting_year_ids as string[] | null,
            item.source_type,
            await sourceYears(item.source_type, item.source_id),
          )
        ) {
          deferred++;
          continue;
        }
        // A request staged before Wafeq removed its service item is never sent; it waits for a fresh preview.
        if (
          item.operation === "invoice.create" &&
          item.state !== "unknown" &&
          (await sendsRemovedServiceItem(connection.id, (item.request_payload ?? {}) as JsonRow))
        ) {
          await rpc("_wf_audit", {
            _org: org,
            _connection: connection.id,
            _actor: actor,
            _action: "worker.pre_send_refused",
            _before: null,
            _after: {
              operation_id: item.id,
              stage: "before_claim",
              code: "service_item_removed",
              provider_request_sent: false,
            },
            _reason: null,
          });
          deferred++;
          continue;
        }
        if (item.state === "blocked")
          await rpc("_wf_fin_resolve", {
            _actor: actor,
            _org: org,
            _connection: connection.id,
            _id: item.id,
          });
        const claim = await rpc<WafeqFinancialClaim>(
          item.state === "unknown" ? "_wf_fin_recovery_claim" : "_wf_fin_claim",
          {
            _actor: actor,
            _org: org,
            _connection: connection.id,
            _id: item.id,
          },
        );
        const verifyLive = async () => {
          if (postingEnv !== "live") return;
          if (!liveReadRuntime()) throw new Error("wafeq_environment");
          const ok = await rpc<boolean>("_wf_live_dispatch_check", {
            _actor: actor,
            _org: org,
            _connection: connection.id,
            _id: item.id,
            _revision: claim.revision,
            _fence: claim.fence,
          });
          if (ok !== true) throw new Error("financial_posting_disabled");
        };
        await verifyLive();
        const secret = await wafeqSecret(connection.id);
        if (
          postingEnv === "live" &&
          secret["auth_method"] === "oauth" &&
          (!secret["token_expires_at"] ||
            Date.parse(String(secret["token_expires_at"])) <= Date.now() + 30000)
        ) {
          await refreshOAuth({ ...secret, connection_id: connection.id }, fetch, actor);
          Object.assign(secret, await wafeqSecret(connection.id));
        }
        const authorize = async () => {
          await verifyLive();
          await rpc("_wf_connection_authorize", {
            _actor: actor,
            _org: org,
            _connection: connection.id,
            _action: "manage",
          });
          const current = await supabaseAdmin
            .from("wf_connections")
            .select("revision,status,financial_posting_enabled,wafeq_organization_id")
            .eq("id", connection.id)
            .single();
          return (
            !current.error &&
            current.data.financial_posting_enabled &&
            current.data.status === "connected" &&
            current.data.revision === claim.revision &&
            current.data.wafeq_organization_id === claim.organization
          );
        };
        const provider = createWafeqHttpProvider(
          secret["auth_method"] === "oauth"
            ? { kind: "bearer", value: String(secret["access_token"] ?? "") }
            : { kind: "apiKey", value: String(secret["api_key"] ?? "") },
          authorize,
        );
        const raw = claim.request as JsonRow;
        const kind = String(
          raw["_document_kind"] ?? String(claim.operation).split(".")[0],
        ) as DocumentKind;
        if (!(kind in FINANCIAL_CONTRACTS)) throw new Error("worker_contract_unavailable");
        const request: DispatchRequest = {
          kind,
          method: String(claim.operation).endsWith(".update") ? "PATCH" : "POST",
          payload: Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_"))),
          idempotencyKey: String(claim.idempotency_key),
          organization: String(claim.organization),
          ...(raw["_original_document_id"]
            ? { documentId: String(raw["_original_document_id"]) }
            : {}),
        };
        if (
          kind === "payment" &&
          item.source_type === "sf_collections" &&
          item.state !== "unknown"
        ) {
          try {
            await checkStudentPayment(
              actor,
              org,
              connection.id,
              item.source_id,
              provider,
              request,
              true,
            );
          } catch (cause) {
            const code = safeWafeqOperationCode(cause instanceof Error ? cause.message : "");
            await rpc("_wf_audit", {
              _org: org,
              _connection: connection.id,
              _actor: actor,
              _action: "worker.pre_send_refused",
              _before: null,
              _after: {
                operation_id: item.id,
                code,
                provider_request_sent: false,
              },
              _reason: null,
            });
            // An undecided invoice approval keeps the payment resumable: the next run verifies Wafeq by read before anything else.
            await rpc("_wf_fin_finish", {
              _actor: actor,
              _org: org,
              _connection: connection.id,
              _id: item.id,
              _revision: claim.revision,
              _fence: claim.fence,
              _outcome: code === "invoice_finalize_unknown" ? "retry" : "needs_review",
              _document: null,
              _retry_seconds: code === "invoice_finalize_unknown" ? 120 : 0,
            });
            deferred++;
            continue;
          }
        }
        const outcome =
          item.state === "unknown"
            ? await recoverFinancial(provider, request)
            : await dispatchFinancial(provider, request, [], Number(claim.attempts));
        await rpc("_wf_fin_finish", {
          _actor: actor,
          _org: org,
          _connection: connection.id,
          _id: item.id,
          _revision: claim.revision,
          _fence: claim.fence,
          _outcome: outcome.outcome,
          _document: outcome.result["documentId"] ?? null,
          _retry_seconds: outcome.retrySeconds,
        });
        processed++;
      } catch {
        // A contested claim or unfinished dependency must not stop unrelated work.
        // If a claim already started, its durable lease is recovered as unknown, never resent.
        deferred++;
      }
    }
  }
  return {
    enabled: true as const,
    processed,
    deferred,
    reason: "authorized_worker",
  };
}

/** Academic years billed by a student source; an unreadable or unknown source yields no year and is therefore held. */
async function sourceYears(sourceType: string, sourceId: string): Promise<(string | null)[]> {
  if (sourceType === "sf_obligations") {
    const row = await supabaseAdmin
      .from("sf_obligations")
      .select("year_id")
      .eq("id", sourceId)
      .maybeSingle();
    return row.error || !row.data ? [] : [row.data.year_id as string | null];
  }
  if (sourceType !== "sf_collections") return [];
  const allocations = await supabaseAdmin
    .from("sf_allocations")
    .select("obligation_id")
    .eq("collection_id", sourceId);
  if (allocations.error || !allocations.data.length) return [];
  const ids = [...new Set(allocations.data.map((a) => String(a.obligation_id)))];
  const rows = await supabaseAdmin.from("sf_obligations").select("id,year_id").in("id", ids);
  if (rows.error || rows.data.length !== ids.length) return [];
  return rows.data.map((r) => r.year_id as string | null);
}

/** One owner-approved test operation. General posting remains false and no queue is drained. */
export async function runApprovedWafeqTestOperation(
  actor: string,
  org: string,
  connection: string,
  id: string,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  if (
    (await rpc("_wf_test_operation_allowed", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    })) !== true
  )
    throw new Error("scoped_test_operation_required");
  const stored = await supabaseAdmin
    .from("wf_operations")
    .select(
      "id,state,wafeq_id,last_error,attempts,source_type,source_id,request_payload,dependency_ids",
    )
    .eq("id", id)
    .eq("connection_id", connection)
    .single();
  if (stored.error) throw new Error("test_operation_unavailable");
  if (stored.data.state === "succeeded" && stored.data.wafeq_id)
    return {
      operationId: id,
      outcome: "succeeded" as const,
      documentId: stored.data.wafeq_id,
      replay: true,
      externalSend: false,
      generalPostingEnabled: false,
    };
  if (stored.data.last_error === "dead_letter") {
    await rpc("_wf_audit", {
      _org: org,
      _connection: connection,
      _actor: actor,
      _action: "worker.pre_send_refused",
      _before: null,
      _after: {
        operation_id: id,
        stage: "before_claim",
        code: "operation_terminal_failure",
        attempts: stored.data.attempts,
        provider_request_sent: false,
        http_status: null,
      },
      _reason: null,
    });
    throw new Error("operation_terminal_failure");
  }
  if (!["blocked", "pending", "failed", "unknown"].includes(stored.data.state))
    throw new Error("operation_not_claimable");
  if (stored.data.state === "blocked") {
    // A never-attempted blocked preview may predate later owner decisions (due date, tax identity, period): re-read the source first.
    // _wf_stage_preview refreshes only untouched synthetic test previews and returns the same operation; anything else is refused there.
    if (
      ["sf_obligations", "sf_collections"].includes(String(stored.data.source_type)) &&
      stored.data.source_id &&
      !stored.data.attempts
    ) {
      const staged = await stageWafeqSourceJourney(
        actor,
        org,
        connection,
        String(stored.data.source_type),
        String(stored.data.source_id),
      );
      if (staged.id !== id) throw new Error("operation_not_claimable");
    }
    await rpc("_wf_fin_resolve", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    });
  }
  if (!(stored.data.state === "unknown")) {
    const ready = await supabaseAdmin
      .from("wf_operations")
      .select("operation,request_payload")
      .eq("id", id)
      .eq("connection_id", connection)
      .single();
    if (ready.error) throw new Error("test_operation_unavailable");
    if (
      ready.data.operation === "invoice.create" &&
      (await sendsRemovedServiceItem(connection, (ready.data.request_payload ?? {}) as JsonRow))
    ) {
      await rpc("_wf_audit", {
        _org: org,
        _connection: connection,
        _actor: actor,
        _action: "worker.pre_send_refused",
        _before: null,
        _after: {
          operation_id: id,
          stage: "before_claim",
          code: "service_item_removed",
          provider_request_sent: false,
        },
        _reason: null,
      });
      throw new Error("service_item_removed");
    }
  }
  const secret = await wafeqSecret(connection);
  const recovering = stored.data.state === "unknown";
  const claim = await rpc<WafeqFinancialClaim>(
    recovering ? "_wf_fin_recovery_claim" : "_wf_fin_claim",
    { _actor: actor, _org: org, _connection: connection, _id: id },
  );
  const authorize = async () => {
    const allowed = await rpc("_wf_test_operation_allowed", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    });
    const current = await supabaseAdmin
      .from("wf_connections")
      .select("revision,status,environment,financial_posting_enabled,wafeq_organization_id")
      .eq("id", connection)
      .eq("org_id", org)
      .single();
    return (
      allowed === true &&
      !current.error &&
      current.data.status === "connected" &&
      current.data.environment === "demo" &&
      !current.data.financial_posting_enabled &&
      current.data.revision === claim.revision &&
      current.data.wafeq_organization_id === claim.organization
    );
  };
  const recordDiagnostic = async (diagnostic: JsonRow) => {
    await rpc("_wf_audit", {
      _org: org,
      _connection: connection,
      _actor: actor,
      _action: "worker.provider_response",
      _before: null,
      _after: {
        operation_id: id,
        fence: claim.fence,
        attempt: claim.attempts,
        ...diagnostic,
      },
      _reason: null,
    });
  };
  const provider = createWafeqHttpProvider(
    secret["auth_method"] === "oauth"
      ? { kind: "bearer", value: String(secret["access_token"] ?? "") }
      : { kind: "apiKey", value: String(secret["api_key"] ?? "") },
    authorize,
    fetch,
    recordDiagnostic,
  );
  const raw = claim.request as JsonRow;
  const kind = String(
    raw["_document_kind"] ?? String(claim.operation).split(".")[0],
  ) as DocumentKind;
  if (!(kind in FINANCIAL_CONTRACTS)) throw new Error("worker_contract_unavailable");
  const request: DispatchRequest = {
    kind,
    method: String(claim.operation).endsWith(".update") ? "PATCH" : "POST",
    payload: Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_"))),
    idempotencyKey: String(claim.idempotency_key),
    organization: String(claim.organization),
    ...(raw["_original_document_id"] ? { documentId: String(raw["_original_document_id"]) } : {}),
  };
  if (kind === "payment" && stored.data.source_type === "sf_collections" && !recovering) {
    try {
      await checkStudentPayment(actor, org, connection, stored.data.source_id, provider, request);
    } catch (cause) {
      const code = safeWafeqOperationCode(cause instanceof Error ? cause.message : "");
      await rpc("_wf_audit", {
        _org: org,
        _connection: connection,
        _actor: actor,
        _action: "worker.pre_send_refused",
        _before: null,
        _after: { operation_id: id, code, provider_request_sent: false },
        _reason: null,
      });
      await rpc("_wf_fin_finish", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _id: id,
        _revision: claim.revision,
        _fence: claim.fence,
        _outcome: "needs_review",
        _document: null,
        _retry_seconds: 0,
      });
      throw new Error(code);
    }
  }
  const outcome = recovering
    ? await recoverFinancial(provider, request)
    : await dispatchFinancial(provider, request, [], Number(claim.attempts));
  await rpc("_wf_audit", {
    _org: org,
    _connection: connection,
    _actor: actor,
    _action: "worker.diagnostic",
    _before: null,
    _after: {
      operation_id: id,
      fence: claim.fence,
      attempt: claim.attempts,
      outcome: outcome.outcome,
      code: outcome.result["code"] ?? null,
      status: outcome.result["status"] ?? null,
    },
    _reason: null,
  });
  await rpc("_wf_fin_finish", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
    _revision: claim.revision,
    _fence: claim.fence,
    _outcome: outcome.outcome,
    _document: outcome.result["documentId"] ?? null,
    _retry_seconds: outcome.retrySeconds,
  });
  return {
    operationId: id,
    outcome: outcome.outcome,
    code: safeWafeqOperationCode(String(outcome.result["code"] ?? "")),
    documentId:
      typeof outcome.result["documentId"] === "string" ? outcome.result["documentId"] : null,
    replay: false,
    externalSend: outcome.result["noExternalRequest"] !== true,
    generalPostingEnabled: false,
  };
}

async function checkStudentPayment(
  actor: string,
  org: string,
  connection: string,
  sourceId: string,
  provider: import("./wafeq/worker").FinancialProvider,
  request: DispatchRequest,
  finalizeDrafts = false,
) {
  const projection = await rpc<WafeqSourceProjection>("_wf_source_projection", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _type: "sf_collections",
    _id: sourceId,
  });
  const source = projection.source as JsonRow;
  const obligationIds = (
    Array.isArray(source["allocations"]) ? (source["allocations"] as JsonRow[]) : []
  ).map((a) => String(a["obligation_id"]));
  const dependencies = await supabaseAdmin
    .from("wf_operations")
    .select("source_type,source_id,state,wafeq_id")
    .eq("connection_id", connection)
    .eq("source_type", "sf_obligations")
    .eq("operation", "invoice.create")
    .eq("state", "succeeded")
    .in("source_id", obligationIds);
  if (dependencies.error) throw new Error("dependencies_incomplete");
  const proof = provePaymentSource(
    request.payload,
    projection.source,
    projection.mapping_snapshot,
    dependencies.data,
  );
  // Only the owner-enabled worker approves a draft before its payment; the single scoped trial keeps its explicit approval step.
  if (finalizeDrafts) {
    const { finalizePaymentOriginals } = await import("./wafeq-payment-finalization.server");
    const resolvedSource = {
      ...source,
      allocations: (Array.isArray(source["allocations"])
        ? (source["allocations"] as JsonRow[])
        : []
      ).map((a) => ({
        ...a,
        wafeq_id:
          a["wafeq_id"] ??
          dependencies.data.find((d) => d.source_id === a["obligation_id"])?.wafeq_id,
      })),
    };
    await finalizePaymentOriginals(
      actor,
      org,
      connection,
      provider,
      request.payload,
      request.organization,
      proof.contact,
      resolvedSource,
    );
  }
  await preflightStudentPayment(provider, request.payload, request.organization, proof.contact);
}

/** One owner-approved resend of the single rejected test invoice. SQL fixes the operation, scope, proof freshness,
 * what may change (the service item only) and the sending budget; this function only gathers the read-only proof. */
export async function requalifyRejectedWafeqInvoice(
  actor: string,
  org: string,
  connection: string,
  id: string,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  let organization = "";
  const authorize = async () => {
    const allowed = await rpc("_wf_test_operation_allowed", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    });
    const current = await supabaseAdmin
      .from("wf_connections")
      .select("environment,status,financial_posting_enabled,wafeq_organization_id")
      .eq("id", connection)
      .eq("org_id", org)
      .single();
    if (current.error) return false;
    organization = String(current.data.wafeq_organization_id ?? "");
    return (
      allowed === true &&
      current.data.environment === "demo" &&
      current.data.status === "connected" &&
      !current.data.financial_posting_enabled &&
      !!organization
    );
  };
  if (!(await authorize())) throw new Error("scoped_test_operation_required");
  const stored = await supabaseAdmin
    .from("wf_operations")
    .select("source_type,source_id,operation,state,last_error,wafeq_id,request_payload")
    .eq("id", id)
    .eq("connection_id", connection)
    .single();
  if (
    stored.error ||
    stored.data.operation !== "invoice.create" ||
    stored.data.source_type !== "sf_obligations" ||
    stored.data.state !== "failed" ||
    stored.data.last_error !== "dead_letter" ||
    stored.data.wafeq_id
  )
    throw new Error("existing_rejected_invoice_required");
  const projection = await rpc<WafeqSourceProjection>("_wf_source_projection", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _type: "sf_obligations",
    _id: stored.data.source_id,
  });
  const preview = buildSourcePreview(
    projection.source as JsonRow,
    projection.mapping_snapshot as JsonRow,
  );
  await applyServiceItem(connection, preview);
  if (preview.blockers.length)
    throw new Error(
      preview.blockers.find((code) => code.startsWith("service_item_")) ??
        "policy_or_dependency_missing",
    );
  const old = stored.data.request_payload as JsonRow;
  const lines = preview.payload["line_items"] as JsonRow[];
  const request: JsonRow = { ...old, line_items: lines };
  const secret = await wafeqSecret(connection);
  const provider = createWafeqHttpProvider(
    secret["auth_method"] === "oauth"
      ? { kind: "bearer", value: String(secret["access_token"] ?? "") }
      : { kind: "apiKey", value: String(secret["api_key"] ?? "") },
    authorize,
  );
  // Read-only: the rejected invoice must be provably absent in Wafeq before it may be sent once more.
  const found = await provider.search("invoice", String(old["external_id"] ?? ""), organization);
  if (!found.complete) throw new Error("invoice_absence_unproven");
  if (found.documents.length) throw new Error("invoice_already_exists");
  await rpc("_wf_invoice_once_requalify", {
    _actor: actor,
    _proof: {
      duplicateSearchComplete: true,
      noExistingInvoice: true,
      verifiedAt: new Date(Date.now() - 3000).toISOString(),
    },
    _request: request,
  });
  return {
    operationId: id,
    itemId: String(lines[0]?.["item"] ?? ""),
    requalified: true as const,
    externalSend: false as const,
  };
}
/** Read-only current-source/provider preview; never claims, resolves, resets or dispatches. */
export async function inspectExistingWafeqPayment(
  actor: string,
  org: string,
  connection: string,
  id: string,
) {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  const authorize = async () => {
    const allowed = await rpc("_wf_test_operation_allowed", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    });
    const current = await supabaseAdmin
      .from("wf_connections")
      .select("environment,status,financial_posting_enabled,wafeq_organization_id")
      .eq("id", connection)
      .eq("org_id", org)
      .single();
    return (
      allowed === true &&
      !current.error &&
      current.data.environment === "demo" &&
      current.data.status === "connected" &&
      !current.data.financial_posting_enabled &&
      current.data.wafeq_organization_id === "org_jCBmR86vFM3esU"
    );
  };
  if (!(await authorize())) throw new Error("scoped_test_operation_required");
  const stored = await supabaseAdmin
    .from("wf_operations")
    .select(
      "source_type,source_id,operation,state,last_error,wafeq_id,request_payload,dependency_ids,source_hash,mapping_snapshot",
    )
    .eq("id", id)
    .eq("connection_id", connection)
    .single();
  if (
    stored.error ||
    stored.data.source_type !== "sf_collections" ||
    stored.data.operation !== "payment.create"
  )
    throw new Error("test_operation_unavailable");
  const projection = await rpc<WafeqSourceProjection>("_wf_source_projection", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _type: "sf_collections",
    _id: stored.data.source_id,
  });
  const source = projection.source as JsonRow;
  const sourceAllocations = (
    Array.isArray(source["allocations"]) ? source["allocations"] : []
  ) as JsonRow[];
  const dependencies = await supabaseAdmin
    .from("wf_operations")
    .select("source_type,source_id,state,wafeq_id")
    .eq("connection_id", connection)
    .eq("source_type", "sf_obligations")
    .eq("operation", "invoice.create")
    .eq("state", "succeeded")
    .in(
      "source_id",
      sourceAllocations.map((a) => String(a["obligation_id"])),
    );
  if (dependencies.error) throw new Error("dependencies_incomplete");
  // Resolve only in this preview from trusted saved dependencies, without changing the saved operation.
  const allocations = sourceAllocations;
  const resolvedSource = {
    ...source,
    allocations: allocations.map((a) => ({
      ...a,
      wafeq_id:
        a["wafeq_id"] ??
        dependencies.data.find(
          (d) =>
            d.source_type === "sf_obligations" &&
            d.source_id === a["obligation_id"] &&
            d.state === "succeeded",
        )?.wafeq_id,
    })),
  };
  const preview = buildSourcePreview(resolvedSource, projection.mapping_snapshot);
  const secret = await wafeqSecret(connection);
  const provider = createWafeqHttpProvider(
    secret["auth_method"] === "oauth"
      ? { kind: "bearer", value: String(secret["access_token"] ?? "") }
      : { kind: "apiKey", value: String(secret["api_key"] ?? "") },
    authorize,
  );
  let duplicateSearchComplete = false,
    noExistingReceipt = false;
  const blockers = [...preview.blockers];
  if (
    stored.data.source_hash !== projection.source_hash ||
    requestHash(stored.data.mapping_snapshot) !== requestHash(projection.mapping_snapshot)
  )
    blockers.push("source_or_mapping_changed");
  try {
    const proof = provePaymentSource(
      preview.payload,
      resolvedSource,
      projection.mapping_snapshot,
      dependencies.data,
    );
    await preflightStudentPayment(provider, preview.payload, "org_jCBmR86vFM3esU", proof.contact);
    duplicateSearchComplete = true;
    noExistingReceipt = true;
  } catch (cause) {
    blockers.push(safeWafeqOperationCode(cause instanceof Error ? cause.message : ""));
  }
  if (stored.data.last_error === "dead_letter") blockers.push("operation_terminal_failure");
  if (stored.data.wafeq_id || stored.data.state === "succeeded") blockers.push("already_accounted");
  const dtoRows = (value: unknown): JsonRow[] => (Array.isArray(value) ? (value as JsonRow[]) : []);
  return {
    operationId: id,
    collectionId: stored.data.source_id,
    amount: String(source["amount"] ?? ""),
    currency: String(preview.payload["currency"] ?? ""),
    date: String(source["date"] ?? ""),
    method: String(source["method"] ?? ""),
    accountId: String(preview.payload["paid_through_account"] ?? ""),
    contactId: String(preview.payload["contact"] ?? ""),
    allocations: dtoRows(preview.payload["invoice_payments"]).map((a) => ({
      invoice: String(a["invoice"] ?? ""),
      amount: String(a["amount"] ?? ""),
      amount_to_pcy: String(a["amount_to_pcy"] ?? ""),
    })),
    advance: dtoRows(preview.payload["credit_notes"]).map((a) => ({
      amount: String(a["amount"] ?? ""),
    })),
    blockers: [...new Set(blockers)],
    duplicateSearchComplete,
    noExistingReceipt,
    providerWrites: 0,
    financialPostingEnabled: false,
    requiresSeparateApproval: true,
  };
}

function postingEnvironment() {
  if (process.env["RIKAZ_PAYMENT_RUNTIME"] === "production")
    return liveReadRuntime() ? "live" : null;
  return isConnectionTestBackend(process.env["SUPABASE_URL"]) ? "demo" : null;
}
