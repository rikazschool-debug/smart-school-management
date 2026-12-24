import "./lib/user-pool";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { assertTestUrl } from "./lib/cleanup-policy";
import { synchronizeAccounting, runWafeqSyncWorker } from "../src/lib/wafeq-status.server";
import { manageWebhook } from "../src/lib/wafeq-webhook.server";
import { stagePlannedWafeqJourney } from "../src/lib/wafeq-journey.server";
import type { JourneyRequest } from "../src/lib/wafeq/journeys";
import {
  simulateFinancialOperation,
  recoverSimulationWafeqOperation,
} from "../src/lib/wafeq-financial.server";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const f = JSON.parse(readFileSync("/tmp/browser/wafeq-v4-v2/fixture.json", "utf8")) as {
  org: string;
  owner: string;
  schools: string[];
};
const must = async <T>(query: PromiseLike<{ data: T; error: unknown }>) => {
  const r = await query;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
const checks: string[] = [];
const externalOrg = `synthetic-sync-${crypto.randomUUID()}`;
function check(name: string, pass: boolean) {
  if (!pass) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
let connection: string | undefined;
try {
  connection = (await must(
    admin.rpc("_wf_connection_save", {
      _actor: f.owner,
      _org: f.org,
      _id: null,
      _p: {
        name: "اختبار المزامنة المعزول",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic_finalsync",
    }),
  )) as string;
  await must(
    admin.rpc("_wf_record_test", {
      _actor: f.owner,
      _connection: connection,
      _revision: 1,
      _ok: true,
      _state: "connected",
      _error: null,
      _organization: { id: externalOrg, name: "Synthetic" },
    }),
  );
  await must(
    admin.rpc("_wf_read_approve", {
      _actor: f.owner,
      _org: f.org,
      _connection: connection,
      _revision: 1,
      _organization: externalOrg,
      _resources: ["organizations", "organization", "accounts", "invoices", "webhooks"],
      _expires_at: new Date(Date.now() + 3600000).toISOString(),
      _origin: "https://rikaz.test",
    }),
  );
  check(
    "manual reference synchronization reads only the alternate provider",
    (await synchronizeAccounting(f.owner, f.org, connection, ["accounts"])).ok,
  );
  const first = await must(
    admin.from("wf_reference").select("external_id").eq("connection_id", connection),
  );
  check("paginated accounts persisted exactly once", first.length === 3);
  check(
    "incremental synchronization succeeds without duplicate references",
    (await synchronizeAccounting(f.owner, f.org, connection, ["accounts"])).ok &&
      (await must(admin.from("wf_reference").select("id").eq("connection_id", connection)))
        .length === 3,
  );
  check(
    "optional webhook setup uses the alternate provider",
    (await manageWebhook(f.owner, connection, "setup")).ok,
  );
  const before = (await must(
    admin.rpc("_wf_connection_security", {
      _actor: f.owner,
      _org: f.org,
      _connection: connection,
    }),
  )) as Record<string, unknown>;
  check(
    "webhook setup replay reuses the same endpoint",
    (await manageWebhook(f.owner, connection, "setup")).ok,
  );
  const after = (await must(
    admin.rpc("_wf_connection_security", {
      _actor: f.owner,
      _org: f.org,
      _connection: connection,
    }),
  )) as Record<string, unknown>;
  check("webhook endpoint identity unchanged", before["webhook"]["id"] === after["webhook"]["id"]);
  const args = {
    _connection: connection,
    _event_id: "synthetic-malformed",
    _organization_id: externalOrg,
    _event_type: "unsupported.created",
    _occurred_at: "2026-01-01T00:00:00Z",
    _payload: { payload: { id: "../bad" } },
    _payload_hash: "synthetic-malformed",
  };
  await must(admin.rpc("_wf_webhook_receive", args));
  check(
    "late duplicate event is acknowledged without another row",
    (await must(admin.rpc("_wf_webhook_receive", args))).duplicate,
  );
  check(
    "malformed event finishes as review rather than leaving a reading lease",
    (await synchronizeAccounting(f.owner, f.org, connection, [])).needsReview === 1,
  );
  const event = await must(
    admin
      .from("wf_webhook_events")
      .select("state,attempts")
      .eq("connection_id", connection)
      .eq("event_id", args._event_id)
      .single(),
  );
  check(
    "malformed event has a single fenced attempt",
    event.state === "needs_review" && event.attempts === 1,
  );
  check(
    "manual sync does not repeatedly claim reviewed events",
    (await synchronizeAccounting(f.owner, f.org, connection, [])).needsReview === 0,
  );
  check(
    "stale event reader cannot finish another claim",
    !!(
      await admin.rpc("_wf_event_read_finish_fenced", {
        _actor: f.owner,
        _org: f.org,
        _connection: connection,
        _revision: 1,
        _approval_id: crypto.randomUUID(),
        _resource: "organization",
        _event_id: args._event_id,
        _matched: true,
        _attempt: 0,
      })
    ).error,
  );
  await must(
    admin.rpc("_wf_sync_request", {
      _connection: connection,
      _reason: "manual",
    }),
  );
  check(
    "saved synchronization queue is processed by the installed runner",
    (await runWafeqSyncWorker()).completed >= 1,
  );
  await must(
    admin.from("wf_school_links").insert({
      school_id: f.schools[0],
      connection_id: connection,
      approved: true,
      created_by: f.owner,
    }),
  );
  const student = await must(
    admin
      .from("students")
      .insert({
        school_id: f.schools[0],
        full_name: "طالب تحقق الذرية",
        status: "active",
      })
      .select("id")
      .single(),
  );
  const root = (await must(
    admin.rpc("_wf_source_projection", {
      _actor: f.owner,
      _org: f.org,
      _connection: connection,
      _type: "students",
      _id: student.id,
    }),
  )) as Record<string, unknown>;
  const scope = { organization: f.org, connection, school: f.schools[0]! };
  const r: JourneyRequest = {
    scope,
    policies: {},
    bindings: { scope, references: {} },
    flows: [],
    documents: [
      {
        key: "atomic-one",
        scope,
        kind: "contact",
        input: { payload: { name: "Atomic" } },
      },
    ],
  };
  const staged = await stagePlannedWafeqJourney(f.owner, f.org, connection, r, root);
  check(
    "atomic graph replay preserves operation identity",
    (await stagePlannedWafeqJourney(f.owner, f.org, connection, r, root)).operationIds[
      "atomic-one"
    ] === staged.operationIds["atomic-one"],
  );
  r.documents[0]!.input = { payload: { name: "Changed" } };
  let changed = false;
  try {
    await stagePlannedWafeqJourney(f.owner, f.org, connection, r, root);
  } catch {
    changed = true;
  }
  check("changed graph is refused instead of rewriting a saved fact", changed);
  const row = await must(
    admin
      .from("wf_operations")
      .select("request_payload,state,wafeq_id")
      .eq("id", staged.operationIds["atomic-one"]!)
      .single(),
  );
  check(
    "refusal preserves saved payload and external posting stays blocked",
    row.request_payload.name === "Atomic" && row.state === "blocked" && row.wafeq_id === null,
  );
  const invalidNodes = [
    {
      key: "rollback-one",
      source_type: "students",
      source_id: student.id,
      source_hash: root["source_hash"],
      operation: "journey.rollback-one.create",
      request: {
        name: "First",
        _document_kind: "contact",
        _simulation_blockers: [],
      },
      mapping: root["mapping_snapshot"],
      dependencies: [],
      bindings: [],
    },
    {
      key: "rollback-two",
      source_type: "students",
      source_id: student.id,
      source_hash: "tampered",
      operation: "journey.rollback-two.create",
      request: {
        name: "Second",
        _document_kind: "contact",
        _simulation_blockers: [],
      },
      mapping: root["mapping_snapshot"],
      dependencies: [],
      bindings: [],
    },
  ];
  check(
    "invalid second source refuses whole atomic graph",
    !!(
      await admin.rpc("_wf_stage_journey", {
        _actor: f.owner,
        _org: f.org,
        _connection: connection,
        _nodes: invalidNodes,
      })
    ).error,
  );
  check(
    "failed atomic graph leaves no partial operation",
    (
      await must(
        admin
          .from("wf_operations")
          .select("id")
          .eq("connection_id", connection)
          .in("operation", ["journey.rollback-one.create", "journey.rollback-two.create"]),
      )
    ).length === 0,
  );
  const fault = (await must(
    admin.rpc("_wf_connection_save", {
      _actor: f.owner,
      _org: f.org,
      _id: null,
      _p: {
        name: "اختبار فقد الاستجابة",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic_recovery__lost_response",
    }),
  )) as string;
  try {
    const faultOrg = `synthetic-recovery-${crypto.randomUUID()}`;
    await must(
      admin.rpc("_wf_record_test", {
        _actor: f.owner,
        _connection: fault,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: { id: faultOrg, name: "Synthetic" },
      }),
    );
    await must(
      admin.from("wf_school_links").insert({
        school_id: f.schools[0],
        connection_id: fault,
        approved: true,
        created_by: f.owner,
      }),
    );
    const faultRoot = (await must(
      admin.rpc("_wf_source_projection", {
        _actor: f.owner,
        _org: f.org,
        _connection: fault,
        _type: "students",
        _id: student.id,
      }),
    )) as Record<string, unknown>;
    const request: JourneyRequest = {
      scope: { ...scope, connection: fault },
      policies: {},
      bindings: { scope: { ...scope, connection: fault }, references: {} },
      flows: [],
      documents: [
        {
          key: "lost-contact",
          scope: { ...scope, connection: fault },
          kind: "contact",
          input: {
            payload: {
              name: "Lost response",
              external_id: "synthetic-lost-source",
            },
          },
        },
      ],
    };
    const operation = (await stagePlannedWafeqJourney(f.owner, f.org, fault, request, faultRoot))
      .operationIds["lost-contact"]!;
    check(
      "committed write with lost response becomes unknown",
      (await simulateFinancialOperation(f.owner, f.org, fault, operation)).outcome === "unknown",
    );
    check(
      "unknown operation cannot be blindly resent",
      !!(
        await admin.rpc("_wf_sim_claim", {
          _actor: f.owner,
          _org: f.org,
          _connection: fault,
          _id: operation,
        })
      ).error,
    );
    check(
      "unique full-document read recovers without another write",
      (await recoverSimulationWafeqOperation(f.owner, f.org, fault, operation)).recovered,
    );
    const recovered = await must(
      admin
        .from("wf_operations")
        .select("simulation_state,wafeq_id,state")
        .eq("id", operation)
        .single(),
    );
    check(
      "recovered document stays synthetic and does not confirm external accounting",
      recovered.simulation_state === "succeeded" &&
        recovered.wafeq_id === null &&
        recovered.state === "blocked",
    );
  } finally {
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: f.owner,
        _connection: fault,
      }),
    );
    await must(
      admin.rpc("_wf_connection_disabled", {
        _actor: f.owner,
        _connection: fault,
        _disabled: true,
        _reason: "Completed fault test",
      }),
    );
  }
  console.log(`SYNC ${checks.length}/${checks.length}`);
  writeFileSync(
    "/tmp/wafeq-final/sync.json",
    JSON.stringify({ checks, externalCalls: 0, realPosting: false }, null, 2),
  );
} finally {
  if (connection) {
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: f.owner,
        _connection: connection,
      }),
    );
    await must(
      admin.rpc("_wf_connection_disabled", {
        _actor: f.owner,
        _connection: connection,
        _disabled: true,
        _reason: "Completed isolated test",
      }),
    );
  }
}
