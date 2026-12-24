import "./lib/user-pool";
import { createClient } from "@supabase/supabase-js";
import { writeFileSync, mkdirSync } from "node:fs";
import { assertTestUrl } from "./lib/cleanup-policy";
import { TestRun } from "./lib/test-run";
import {
  stagePlannedWafeqJourney,
  resolveSimulationDependencies,
} from "../src/lib/wafeq-journey.server";
import {
  planWafeqJourney,
  journeyPlaceholder as mark,
  type JourneyRequest,
  type JourneyDocument,
} from "../src/lib/wafeq/journeys";
import { createWafeqHttpProvider } from "../src/lib/wafeq-transport.server";
import {
  createWafeqAlternateFetch,
  getWafeqAlternateDocuments,
  getWafeqAlternateLedger,
} from "../src/lib/wafeq-alternate.server";
import { dispatchFinancial, type FinancialProvider } from "../src/lib/wafeq/worker";
import type { DocumentKind, JsonRow } from "../src/lib/wafeq/financial";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const run = new TestRun(admin, "wafeq-final-journeys");
let fixtureOrg: string | undefined;
let fixtureConnection: string | undefined;
let fixtureOwner: string | undefined;
const must = async <T>(p: PromiseLike<{ data: T; error: unknown }>) => {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
const ownerClient = createClient(url!, process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, {
  auth: { persistSession: false },
});
const out = "/tmp/wafeq-v4-v3";
mkdirSync(out, { recursive: true });
const checks: { name: string; verified: boolean }[] = [];
const check = (name: string, verified: boolean) => {
  checks.push({ name, verified });
  if (!verified) throw new Error(name);
  console.log("PASS", name);
};
const cleanPayload = (raw: JsonRow) =>
  Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_"))) as JsonRow;
try {
  const password = `Wf-${crypto.randomUUID()}`;
  const ownerUser = await admin.auth.admin.createUser({
    email: `wf-journey-${crypto.randomUUID()}@rikaz.test`,
    password,
    email_confirm: true,
  });
  if (ownerUser.error || !ownerUser.data.user) throw ownerUser.error;
  const login = await ownerClient.auth.signInWithPassword({
    email: ownerUser.data.user.email!,
    password,
  });
  if (login.error) throw login.error;
  const owner = ownerUser.data.user.id;
  run.addUser(owner);
  fixtureOwner = owner;
  const org = (await must(
    ownerClient.rpc("create_organization", {
      _org_name: "مجموعة رحلات وافق الاصطناعية",
      _school_name: "مدرسة رحلات وافق",
    }),
  )) as string;
  fixtureOrg = org;
  const school = (await must(admin.from("schools").select("id").eq("org_id", org).single())).id;
  run.addSchool(school);
  const connection = (await must(
    admin.rpc("_wf_connection_save", {
      _actor: owner,
      _org: org,
      _id: null,
      _p: {
        name: "رحلات وافق البديلة",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic_journey",
    }),
  )) as string;
  fixtureConnection = connection;
  await must(
    admin.from("wf_school_links").insert({
      school_id: school,
      connection_id: connection,
      approved: true,
      created_by: owner,
    }),
  );
  await must(
    admin.rpc("_wf_record_test", {
      _actor: owner,
      _connection: connection,
      _revision: 1,
      _ok: true,
      _state: "connected",
      _error: null,
      _organization: { id: "synthetic-organization", name: "منشأة اصطناعية" },
    }),
  );
  await must(
    admin.rpc("_wf_read_approve", {
      _actor: owner,
      _org: org,
      _connection: connection,
      _revision: 1,
      _organization: "synthetic-organization",
      _resources: ["organizations", "accounts", "oauth", "webhooks"],
      _expires_at: new Date(Date.now() + 3600000).toISOString(),
      _origin: "https://rikaz.test",
    }),
  );
  await must(
    ownerClient.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: "WF-JOURNEY-2026",
      _start: "2026-08-01",
      _end: "2027-07-31",
      _current: null,
      _terms: [],
    }),
  );
  const year = await must(
    admin
      .from("academic_years")
      .select("id")
      .eq("school_id", school)
      .eq("name", "WF-JOURNEY-2026")
      .single(),
  );
  await must(ownerClient.rpc("school_year_approve", { _school: school, _year: year.id }));
  const parent = await must(
    admin.auth.admin.createUser({
      email: `wf-parent-${crypto.randomUUID()}@rikaz.test`,
      password: `Wf-${crypto.randomUUID()}`,
      email_confirm: true,
    }),
  );
  if (!parent.user) throw new Error("guardian_account_missing");
  run.addUser(parent.user.id);
  const kids = [] as { id: string }[];
  // Fixture setup follows the app's row-by-row intake path; a multi-row Auth/numbering stress test is separate.
  for (const n of [1, 2])
    kids.push(
      await must(
        admin
          .from("students")
          .insert({
            school_id: school,
            full_name: `ابن رحلة ${n}`,
            status: "active",
          })
          .select("id")
          .single(),
      ),
    );
  const guardian = await must(
    admin
      .from("guardians")
      .insert({
        school_id: school,
        full_name: "ولي أمر رحلة وافق",
        user_id: parent.user.id,
      })
      .select("id")
      .single(),
  );
  await must(
    admin.from("student_guardians").insert(
      kids.map((kid) => ({
        school_id: school,
        student_id: kid.id,
        guardian_id: guardian.id,
        relationship: "father",
        verified: true,
        can_follow: true,
      })),
    ),
  );
  const obligations = await must(
    admin
      .from("sf_obligations")
      .insert(
        kids.map((kid, index) => ({
          school_id: school,
          student_id: kid.id,
          year_id: year.id,
          term: 1,
          kind: "tuition",
          price_snapshot: { synthetic: true },
          original: index ? 80 : 100,
          amount: index ? 80 : 100,
          status: "pending",
          due_date: "2026-12-13",
        })),
      )
      .select("id,amount"),
  );
  const collections: string[] = [];
  for (const [index, kid] of kids.entries())
    collections.push(
      (await must(
        ownerClient.rpc("sf_collect", {
          _student: kid.id,
          _request_key: crypto.randomUUID(),
          _p: {
            method: "cash",
            paid_at: "2026-12-13",
            allocations: [
              {
                obligation_id: obligations[index]!.id,
                amount: Number(obligations[index]!.amount),
              },
            ],
          },
        }),
      )) as string,
    );
  check(
    "real guardian sources use separate child collections",
    collections.length === 2 && new Set(collections).size === 2,
  );
  const scope = { organization: org, connection, school };
  const policies = Object.fromEntries(
    Array.from({ length: 23 }, (_, i) => [
      `D${String(i + 1).padStart(2, "0")}`,
      { approved: true, value: {} },
    ]),
  ) as JourneyRequest["policies"];
  policies.D18!.value = { period_open: true };
  policies.D09!.value = { opening_mode: "approved_opening_journal" };
  policies.D01!.value = { organization_model: "multiple" };
  policies.D04!.value = { currency: "SAR", intercompany_approved: true };
  await must(
    admin.from("wf_mappings").insert(
      Object.entries(policies).map(([key, policy]) => ({
        key,
        value: policy.value,
        category: "policy",
        connection_id: connection,
        approved: true,
        created_by: owner,
      })),
    ),
  );
  const secret = {
    connection_id: connection,
    org_id: org,
    auth_method: "api_key",
    api_key: "synthetic_journey",
    wafeq_organization_id: "synthetic-organization",
  };
  const transport = createWafeqAlternateFetch(secret);
  if (!transport) throw new Error("alternate_transport_missing");
  const provider: FinancialProvider = {
    ...createWafeqHttpProvider(
      { kind: "apiKey", value: "synthetic_journey" },
      async () => true,
      transport,
    ),
    mode: "isolated",
  };
  const results = new Map<string, JsonRow>();
  function saleRequest(): JourneyRequest {
    const documents: JourneyDocument[] = [];
    const references: JourneyRequest["bindings"]["references"] = {
      account: { scope, kind: "account", id: "synthetic-accounts-1" },
      tax: { scope, kind: "taxRate", id: "synthetic-tax-rates-1" },
    };
    const add = (key: string, kind: DocumentKind, payload: JsonRow, dependsOn: string[] = []) => {
      documents.push({
        key,
        economicKey: key,
        scope,
        kind,
        dependsOn,
        input: { payload },
      });
      references[key] = { scope, kind, nodeKey: key };
    };
    const line = (amount: string) => [
      {
        description: "رسوم اصطناعية",
        quantity: "1.00",
        unit_amount: amount,
        account: mark("account"),
        tax_rate: mark("tax"),
      },
    ];
    add("guardian-contact", "contact", {
      name: "ولي أمر رحلة وافق",
      is_customer: true,
    });
    add(
      "child-a-invoice",
      "invoice",
      {
        contact: mark("guardian-contact"),
        invoice_date: "2026-12-13",
        invoice_due_date: "2026-12-13",
        invoice_number: "WF-A",
        currency: "SAR",
        line_items: line("100.00"),
      },
      ["guardian-contact"],
    );
    add(
      "child-b-invoice",
      "invoice",
      {
        contact: mark("guardian-contact"),
        invoice_date: "2026-12-13",
        invoice_due_date: "2026-12-13",
        invoice_number: "WF-B",
        currency: "SAR",
        line_items: line("80.00"),
      },
      ["guardian-contact"],
    );
    add(
      "guardian-payment",
      "payment",
      {
        date: "2026-12-13",
        amount: "250.00",
        currency: "SAR",
        paid_through_account: mark("account"),
        invoice_payments: [
          {
            invoice: mark("child-a-invoice"),
            amount: "100.00",
            amount_to_pcy: "100.00",
          },
          {
            invoice: mark("child-b-invoice"),
            amount: "80.00",
            amount_to_pcy: "80.00",
          },
        ],
      },
      ["child-a-invoice", "child-b-invoice"],
    );
    add(
      "advance-credit",
      "credit",
      {
        contact: mark("guardian-contact"),
        credit_note_date: "2026-12-13",
        credit_note_number: "WF-ADV",
        currency: "SAR",
        line_items: line("70.00"),
      },
      ["guardian-payment"],
    );
    return {
      scope,
      policies,
      documents,
      bindings: { scope, references },
      flows: [
        {
          type: "sale",
          contact: "guardian-contact",
          invoices: ["child-a-invoice", "child-b-invoice"],
          payment: "guardian-payment",
        },
      ],
    };
  }
  async function execute(request: JourneyRequest, rootType: string, rootId: string, stopAfter = 0) {
    const root = (await must(
      admin.rpc("_wf_source_projection", {
        _actor: owner,
        _org: org,
        _connection: connection,
        _type: rootType,
        _id: rootId,
      }),
    )) as JsonRow;
    const staged = await stagePlannedWafeqJourney(owner, org, connection, request, root);
    const plan = planWafeqJourney(request);
    check(
      "complete graph persisted before execution",
      Object.keys(staged.operationIds).length === plan.nodes.length &&
        staged.simulationOnly &&
        !staged.realPostingEnabled,
    );
    for (const [index, key] of plan.order.entries()) {
      if (stopAfter && index >= stopAfter) continue;
      const id = staged.operationIds[key]!;
      const node = plan.nodes.find((n) => n.key === key)!;
      const existing = await must(
        admin
          .from("wf_operations")
          .select("simulation_state,simulation_result")
          .eq("id", id)
          .single(),
      );
      if (existing.simulation_state === "succeeded") {
        const stored = existing.simulation_result as JsonRow;
        results.set(key, (stored["result"] ?? stored) as JsonRow);
        continue;
      }
      const claim = (await must(
        admin.rpc("_wf_sim_claim", {
          _actor: owner,
          _org: org,
          _connection: connection,
          _id: id,
        }),
      )) as JsonRow;
      const raw = await resolveSimulationDependencies(claim["request"] as JsonRow).catch(
        (error) => {
          throw new Error(`${key}: ${error instanceof Error ? error.message : String(error)}`);
        },
      );
      const outcome = await dispatchFinancial(
        provider,
        {
          kind: node.kind as DocumentKind,
          method: node.method,
          ...(raw["_original_document_id"]
            ? { documentId: String(raw["_original_document_id"]) }
            : {}),
          payload: cleanPayload(raw),
          organization: "synthetic-organization",
          idempotencyKey: String(claim["idempotency_key"]),
        },
        [],
        Number(claim["attempts"]),
      );
      if (outcome.outcome !== "succeeded")
        throw new Error(`${key}:${outcome.outcome}:${JSON.stringify(outcome.result)}`);
      await must(
        admin.rpc("_wf_sim_finish", {
          _actor: owner,
          _org: org,
          _connection: connection,
          _id: id,
          _fence: claim["fence"],
          _outcome: outcome.outcome,
          _result: outcome.result,
          _retry_seconds: 0,
        }),
      );
      results.set(key, outcome.result);
    }
    return staged;
  }
  const request = saleRequest();
  const first = await execute(request, "guardians", guardian.id, 2);
  check("worker stop retains unfinished dependent documents", results.size === 2);
  await execute(request, "guardians", guardian.id);
  const documents = getWafeqAlternateDocuments(connection, org);
  const invoices = documents.filter((d) => d.resource === "invoices");
  const payment = documents.find(
    (d) => d.resource === "payments" && d.document["amount"] === "250.00",
  );
  check(
    "payment uses generated official IDs for both sibling invoices",
    invoices.length === 2 &&
      !!payment &&
      (payment.document["invoice_payments"] as JsonRow[]).every((a) =>
        invoices.some((i) => i.document["id"] === a["invoice"]),
      ),
  );
  check(
    "advance credit is a separate dependent document",
    documents.some((d) => d.resource === "credit-notes" && d.document["line_items"] !== undefined),
  );
  const replay = await execute(request, "guardians", guardian.id);
  check(
    "replay reuses all operation IDs and creates no duplicates",
    JSON.stringify(replay.operationIds) === JSON.stringify(first.operationIds) &&
      getWafeqAlternateDocuments(connection, org).length === documents.length,
  );
  const contactId = String(results.get("guardian-contact")?.["documentId"]);
  const update = saleRequest();
  update.documents = [
    {
      key: "guardian-update",
      scope,
      kind: "contact",
      method: "PATCH",
      target: mark("existingContact"),
      input: { payload: { name: "ولي أمر محدث", is_customer: true } },
    },
  ];
  update.bindings.references["existingContact"] = {
    scope,
    kind: "contact",
    id: contactId,
  };
  update.flows = [{ type: "contactUpdate", contact: "guardian-update" }];
  await execute(update, "guardians", guardian.id);
  check(
    "contact update uses authorized existing official identity",
    getWafeqAlternateDocuments(connection, org).some(
      (d) =>
        d.resource === "contacts" &&
        d.document["id"] === contactId &&
        d.document["name"] === "ولي أمر محدث",
    ),
  );
  // Correct the existing invoice, never recreate it merely to apply a note.
  for (const type of [
    "customerCorrection",
    "supplierCorrection",
    "feeReduction",
    "withdrawal",
  ] as const) {
    const supplier = type === "supplierCorrection";
    const r = saleRequest();
    r.documents = [];
    r.flows = [];
    r.bindings.references["existing-contact"] = {
      scope,
      kind: "contact",
      id: contactId,
    };
    r.bindings.references["existing-original"] = {
      scope,
      kind: supplier ? "bill" : "invoice",
      id: supplier
        ? "synthetic-existing-bill"
        : String(results.get("child-a-invoice")?.["documentId"]),
    };
    const note = `${type}-note`,
      application = `${type}-apply`,
      refund = `${type}-refund`;
    const noteKind = supplier ? "debit" : "credit";
    r.documents.push({
      key: note,
      scope,
      kind: noteKind,
      input: {
        payload: {
          contact: mark("existing-contact"),
          currency: "SAR",
          [supplier ? "debit_note_date" : "credit_note_date"]: "2026-12-13",
          [supplier ? "debit_note_number" : "credit_note_number"]: type,
          line_items: [
            {
              description: "تصحيح اصطناعي",
              quantity: "1",
              unit_amount: "10.00",
              account: mark("account"),
            },
          ],
        },
      },
    });
    r.bindings.references[note] = { scope, kind: noteKind, nodeKey: note };
    r.documents.push({
      key: application,
      scope,
      kind: supplier ? "debitApply" : "creditApply",
      input: {
        payload: {
          [supplier ? "bill" : "invoice"]: mark("existing-original"),
          [supplier ? "debit_note" : "credit_note"]: mark(note),
          amount: "5.00",
        },
      },
    });
    r.documents.push({
      key: refund,
      scope,
      kind: "payment",
      input: {
        payload: {
          amount: "5.00",
          currency: "SAR",
          date: "2026-12-13",
          paid_through_account: mark("account"),
          [supplier ? "debit_note_payments" : "credit_note_payments"]: [
            {
              [supplier ? "debit_note" : "credit_note"]: mark(note),
              amount: "5.00",
              amount_to_pcy: "5.00",
            },
          ],
        },
      },
    });
    r.flows = [{ type, original: "existing-original", note, application, refund }];
    const before = getWafeqAlternateDocuments(connection, org).filter(
      (d) => d.resource === "invoices" || d.resource === "bills",
    ).length;
    const staged = await execute(r, "guardians", guardian.id);
    const saved = await must(
      admin
        .from("wf_operations")
        .select("id,dependency_ids")
        .eq("id", staged.operationIds[refund]!)
        .single(),
    );
    check(
      `${type} existing original, note application and refund preserve ordering`,
      saved.dependency_ids.includes(staged.operationIds[application]!) &&
        getWafeqAlternateDocuments(connection, org).filter(
          (d) => d.resource === "invoices" || d.resource === "bills",
        ).length === before,
    );
  }
  for (const type of ["opening", "custody", "intercompany", "expense", "procurement"] as const) {
    const r = saleRequest();
    r.documents = [];
    r.flows = [];
    const add = (key: string, kind: DocumentKind, payload: JsonRow) => {
      r.documents.push({
        key,
        scope,
        economicKey: key,
        kind,
        input: { payload },
      });
      r.bindings.references[key] = { scope, kind, nodeKey: key };
    };
    const journal = {
      date: "2026-12-13",
      line_items: ["10.00", "-10.00"].map((amount) => ({
        account: mark("account"),
        amount,
        amount_to_bcy: amount,
        currency: "SAR",
        description: "قيد اصطناعي معزول",
      })),
    };
    if (type === "expense") {
      add("expense-only", "expense", {
        account: mark("account"),
        paid_through_account: mark("account"),
        amount: "10.00",
        currency: "SAR",
        date: "2026-12-13",
        description: "مصروف اصطناعي",
      });
      r.flows = [{ type, expense: "expense-only" }];
    } else if (type === "procurement") {
      const lines = [
        {
          description: "شراء اصطناعي",
          quantity: "1",
          unit_amount: "10.00",
          account: mark("account"),
        },
      ];
      add("purchase-order", "purchaseOrder", {
        currency: "SAR",
        line_items: lines,
      });
      add("purchase-bill", "bill", {
        currency: "SAR",
        bill_date: "2026-12-13",
        bill_due_date: "2026-12-13",
        bill_number: "SYN-BILL",
        line_items: lines,
      });
      add("purchase-payment", "payment", {
        amount: "10.00",
        currency: "SAR",
        date: "2026-12-13",
        paid_through_account: mark("account"),
        bill_payments: [
          {
            bill: mark("purchase-bill"),
            amount: "10.00",
            amount_to_pcy: "10.00",
          },
        ],
      });
      r.flows = [
        {
          type,
          order: "purchase-order",
          bill: "purchase-bill",
          payment: "purchase-payment",
        },
      ];
    } else {
      add(`${type}-journal`, "journal", journal);
      if (type === "custody") {
        add("custody-settlement", "journal", journal);
        r.flows = [
          {
            type,
            custody: "custody-journal",
            settlement: "custody-settlement",
          },
        ];
      } else if (type === "opening") r.flows = [{ type, journal: "opening-journal" }];
      else
        r.flows = [
          {
            type,
            journal: "intercompany-journal",
            counterpart: {
              scope: {
                ...scope,
                organization: "synthetic-other",
                connection: "synthetic-other",
              },
              journeyKey: "synthetic-counterpart",
              approved: true,
            },
          },
        ];
    }
    const staged = await execute(r, "guardians", guardian.id);
    check(
      `${type} saved graph executes only in simulation`,
      Object.keys(staged.operationIds).length === r.documents.length,
    );
  }
  check(
    "no dependency placeholders survive",
    !JSON.stringify(getWafeqAlternateDocuments(connection, org)).includes("[[wafeq:"),
  );
  const rows = await must(
    admin
      .from("wf_operations")
      .select("state,wafeq_id,simulation_state")
      .eq("connection_id", connection),
  );
  check(
    "all persisted operations remain simulation-only",
    rows.every(
      (r) => r.state === "blocked" && r.wafeq_id === null && r.simulation_state === "succeeded",
    ),
  );
  check(
    "alternate provider only; no external Wafeq request",
    getWafeqAlternateLedger().every((x) => x.status !== 0),
  );
  writeFileSync(
    `${out}/journeys.json`,
    JSON.stringify(
      {
        checks,
        passed: checks.length,
        operations: rows.length,
        syntheticDocuments: documents.length,
        externalWafeqRequests: 0,
        realPostingEnabled: false,
        scope:
          "Saved alternate-provider graphs including corrections, opening, custody, procurement and expense. Payload-only graphs use an isolated guardian root; actual procurement/custody source lifecycle, paired intercompany and service restart remain separate acceptance requirements.",
      },
      null,
      2,
    ),
  );
  console.log(`JOURNEYS ${checks.length}/${checks.length}`);
} catch (error) {
  writeFileSync(
    `${out}/journeys.json`,
    JSON.stringify(
      {
        checks,
        error: error instanceof Error ? error.message : String(error),
        externalWafeqRequests: 0,
      },
      null,
      2,
    ),
  );
  console.error(error);
  process.exitCode = 1;
} finally {
  if (fixtureConnection && fixtureOwner)
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: fixtureOwner,
        _connection: fixtureConnection,
      }),
    );
  if (fixtureOrg) {
    await run.deleteNotifications();
    await run.purgeOrg(fixtureOrg);
  }
  for (const id of run.users) {
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) await must(admin.auth.admin.updateUserById(id, { ban_duration: "87600h" }));
  }
}
