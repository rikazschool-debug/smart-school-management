import { describe, it, expect } from "vitest";
import {
  planWafeqJourney,
  resolveJourneyPayload,
  journeyPlaceholder as mark,
  journeyNodeKey,
  type JourneyRequest,
  type JourneyDocument,
  type JourneyFlow,
  type JourneyResolvedIds,
  type PolicyId,
} from "../lib/wafeq/journeys";
import type { DocumentKind, JsonRow } from "../lib/wafeq/financial";
const scope = {
  organization: "org",
  connection: "connection",
  school: "school",
};
const date = "2026-01-01";
const line = [
  {
    description: "fee",
    quantity: 1,
    unit_amount: "10",
    account: mark("account"),
  },
];
function fixture(): JourneyRequest {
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
  return {
    scope,
    policies,
    documents: [],
    flows: [],
    bindings: {
      scope,
      references: {
        account: { scope, kind: "account", id: "official-account" },
      },
    },
  };
}
function payload(kind: DocumentKind): JsonRow {
  const common = {
    currency: "SAR",
    line_items: line,
    contact: mark("contact"),
  };
  switch (kind) {
    case "contact":
      return { name: "Synthetic guardian" };
    case "invoice":
      return {
        ...common,
        invoice_date: date,
        invoice_due_date: date,
        invoice_number: "INV",
      };
    case "bill":
      return {
        ...common,
        bill_date: date,
        bill_due_date: date,
        bill_number: "BILL",
      };
    case "credit":
      return { ...common, credit_note_date: date, credit_note_number: "CN" };
    case "debit":
      return { ...common, debit_note_date: date, debit_note_number: "DN" };
    case "creditApply":
      return {
        credit_note: mark("note"),
        invoice: mark("original"),
        amount: "5",
      };
    case "debitApply":
      return { debit_note: mark("note"), bill: mark("original"), amount: "5" };
    case "payment":
      return {
        amount: "5",
        currency: "SAR",
        date,
        paid_through_account: mark("account"),
      };
    case "purchaseOrder":
      return { currency: "SAR", line_items: line };
    case "expense":
      return {
        amount: "10",
        currency: "SAR",
        date,
        description: "Synthetic expense",
        account: mark("account"),
        paid_through_account: mark("account"),
      };
    case "journal":
      return {
        date,
        line_items: ["10", "-10"].map((amount) => ({
          account: mark("account"),
          amount,
          amount_to_bcy: amount,
          currency: "SAR",
          description: "Synthetic opening",
        })),
      };
    default:
      throw new Error("test_kind");
  }
}
function add(
  r: JourneyRequest,
  key: string,
  kind: DocumentKind,
  overrides: JsonRow = {},
): JourneyDocument {
  const doc: JourneyDocument = {
    key,
    economicKey: key,
    kind,
    scope,
    input: { payload: { ...payload(kind), ...overrides } },
  };
  r.documents.push(doc);
  r.bindings.references[key] = { scope, kind, nodeKey: key };
  return doc;
}
function alloc(field: string, key: string) {
  return [{ [field]: mark(key), amount: "5", amount_to_pcy: "5" }];
}
function execute(r: JourneyRequest) {
  const before = JSON.stringify(r);
  const plan = planWafeqJourney(r);
  expect(plan.blockers).toEqual([]);
  expect(JSON.stringify(r)).toBe(before);
  expect(new Set(plan.order).size).toBe(r.documents.length);
  const ids: JourneyResolvedIds = {};
  for (const key of plan.order) {
    const node = plan.nodes.find((n) => n.key === key)!;
    for (const dep of node.dependsOn) expect(ids[dep]).toBeDefined();
    const resolved = resolveJourneyPayload(node.payload, plan.bindings, ids);
    expect(JSON.stringify(resolved)).not.toContain("[[wafeq:");
    ids[key] = { scope, kind: node.kind, id: `official-${key}` };
  }
  return { plan, ids };
}
function correction(
  type: "customerCorrection" | "supplierCorrection" | "feeReduction" | "withdrawal",
) {
  const r = fixture();
  const supplier = type === "supplierCorrection";
  add(r, "contact", "contact");
  add(r, "original", supplier ? "bill" : "invoice");
  add(r, "note", supplier ? "debit" : "credit");
  add(r, "application", supplier ? "debitApply" : "creditApply");
  add(r, "refund", "payment", {
    [supplier ? "debit_note_payments" : "credit_note_payments"]: alloc(
      supplier ? "debit_note" : "credit_note",
      "note",
    ),
  });
  r.flows = [
    {
      type,
      original: "original",
      note: "note",
      application: "application",
      refund: "refund",
    },
  ];
  return r;
}
describe("pure multi-document journey plans", () => {
  it("executes a shared guardian → sibling invoices → single payment graph with real ID substitution", () => {
    const r = fixture();
    add(r, "contact", "contact");
    add(r, "sibling-a", "invoice");
    add(r, "sibling-b", "invoice");
    add(r, "payment", "payment", {
      invoice_payments: [...alloc("invoice", "sibling-a"), ...alloc("invoice", "sibling-b")],
      amount: "10",
    });
    r.flows = [
      {
        type: "sale",
        contact: "contact",
        invoices: ["sibling-a", "sibling-b"],
        payment: "payment",
      },
    ];
    const { plan, ids } = execute(r);
    const resolved = resolveJourneyPayload(
      plan.nodes.find((n) => n.key === "payment")!.payload,
      plan.bindings,
      ids,
    );
    expect(resolved["invoice_payments"]).toEqual([
      { invoice: "official-sibling-a", amount: "5", amount_to_pcy: "5" },
      { invoice: "official-sibling-b", amount: "5", amount_to_pcy: "5" },
    ]);
    expect(plan.nodes.filter((n) => n.kind === "contact")).toHaveLength(1);
  });
  it.each(["customerCorrection", "supplierCorrection", "feeReduction", "withdrawal"] as const)(
    "executes complete %s note → application → refund graph",
    (type) => {
      const r = correction(type);
      const { plan } = execute(r);
      expect(plan.nodes.find((n) => n.key === "refund")!.dependsOn).toContain("application");
    },
  );
  it.each(["customerCorrection", "supplierCorrection", "feeReduction", "withdrawal"] as const)(
    "consumes an existing original for %s without recreating the old invoice or bill",
    (type) => {
      const r = correction(type);
      r.documents = r.documents.filter((doc) => doc.key !== "original");
      r.bindings.references["original"] = {
        scope,
        kind: type === "supplierCorrection" ? "bill" : "invoice",
        id: "existing-original",
      };
      const { plan, ids } = execute(r);
      expect(plan.order).not.toContain("original");
      expect(
        resolveJourneyPayload(
          plan.nodes.find((node) => node.key === "application")!.payload,
          plan.bindings,
          ids,
        )[type === "supplierCorrection" ? "bill" : "invoice"],
      ).toBe("existing-original");
    },
  );
  it.each(["advance", "unallocated"] as const)(
    "executes %s → later invoice application without mistaking payment ID for credit ID",
    (type) => {
      const r = fixture();
      add(r, "contact", "contact");
      add(r, "invoice", "invoice");
      add(r, "payment", "payment", { credit_notes: [{ amount: "5" }] });
      r.bindings.references["generatedCredit"] = {
        scope,
        kind: "credit",
        id: "official-generated-credit",
      };
      add(r, "application", "creditApply", {
        invoice: mark("invoice"),
        credit_note: mark("generatedCredit"),
      });
      r.flows = [
        {
          type,
          payment: "payment",
          invoice: "invoice",
          application: "application",
          credit: mark("generatedCredit"),
        },
      ];
      execute(r);
    },
  );
  it("executes fee increase, opening, custody and settlement graphs", () => {
    const r = fixture();
    add(r, "contact", "contact");
    add(r, "original", "invoice");
    add(r, "increase", "invoice");
    add(r, "opening", "journal");
    add(r, "custody", "journal");
    add(r, "settlement", "journal");
    r.flows = [
      { type: "feeIncrease", original: "original", invoice: "increase" },
      { type: "opening", journal: "opening" },
      { type: "custody", custody: "custody", settlement: "settlement" },
    ];
    execute(r);
  });
  it("executes PO → bill → payment and a separate expense, never duplicate representations", () => {
    const r = fixture();
    add(r, "contact", "contact");
    add(r, "order", "purchaseOrder");
    add(r, "bill", "bill");
    add(r, "payment", "payment", { bill_payments: alloc("bill", "bill") });
    add(r, "expense", "expense");
    r.flows = [
      { type: "procurement", order: "order", bill: "bill", payment: "payment" },
      { type: "expense", expense: "expense" },
    ];
    execute(r);
  });
  it("updates an existing contact with a declared scoped target", () => {
    const r = fixture();
    const doc = add(r, "update", "contact");
    doc.method = "PATCH";
    doc.target = mark("existing");
    r.bindings.references["existing"] = {
      scope,
      kind: "contact",
      id: "existing-contact",
    };
    r.flows = [{ type: "contactUpdate", contact: "update" }];
    execute(r);
    expect(resolveJourneyPayload({ target: doc.target }, r.bindings, {})["target"]).toBe(
      "existing-contact",
    );
  });
  it("keeps explicitly approved intercompany counterparts outside the local graph", () => {
    const r = fixture();
    add(r, "journal", "journal");
    const flow: JourneyFlow = {
      type: "intercompany",
      journal: "journal",
      counterpart: {
        scope: {
          ...scope,
          organization: "other",
          connection: "other-connection",
        },
        journeyKey: "counterpart",
        approved: true,
      },
    };
    r.flows = [flow];
    expect(execute(r).plan.counterparts).toEqual([flow.counterpart]);
    flow.counterpart.approved = false;
    expect(planWafeqJourney(r).blockers).toContain("intercompany_counterpart_unapproved");
  });
  it("reuses source preview and corrective planner rather than bypassing their blockers", () => {
    const r = fixture();
    const d = add(r, "contact", "contact");
    d.input = {
      source: {
        source_type: "guardians",
        id: "g",
        org_id: "org",
        school_id: "school",
        name: "Synthetic guardian",
      },
      mappingSnapshot: {
        school_link: { approved: true },
        mappings: ["D02", "D04", "D18"].map((key) => ({
          category: "policy",
          key,
          approved: true,
          value: key === "D02" ? { customer_type: "guardian" } : r.policies[key as PolicyId]!.value,
        })),
      },
    };
    execute(r);
    const c = correction("customerCorrection");
    const application = c.documents.find((n) => n.key === "application")!;
    application.input = {
      payload: payload("creditApply"),
      corrective: {
        action: "creditApply",
        original: {
          organization: "org",
          kind: "invoice",
          id: mark("original"),
        },
      },
    };
    execute(c);
    c.policies.D10!.approved = false;
    expect(planWafeqJourney(c).blockers).toContain("application:policy:D10");
  });
  it("blocks only policies relevant to the requested journey and provides no execution order", () => {
    const r = correction("withdrawal");
    r.policies.D11!.approved = false;
    const plan = planWafeqJourney(r);
    expect(plan.blockers).toContain("policy:D11");
    expect(plan.order).toEqual([]);
    const unrelated = correction("withdrawal");
    unrelated.policies.D23!.approved = false;
    expect(planWafeqJourney(unrelated).blockers).not.toContain("policy:D23");
  });
  it("detects duplicates, missing dependencies and cycles", () => {
    const r = fixture();
    const a = add(r, "a", "contact");
    const b = add(r, "b", "contact");
    a.dependsOn = ["b"];
    b.dependsOn = ["a", "missing"];
    r.documents.push(a);
    const p = planWafeqJourney(r);
    expect(p.blockers).toContain("duplicate_node:a");
    expect(p.blockers).toContain("missing_dependency:missing");
    expect(p.blockers.some((x) => x.startsWith("cycle:"))).toBe(true);
  });
  it("refuses cross-organization nodes, sources and school references", () => {
    const r = fixture();
    add(r, "contact", "contact").scope = { ...scope, organization: "other" };
    expect(planWafeqJourney(r).blockers).toContain("cross_scope_node:contact");
    r.bindings.references["account"]!.scope = { ...scope, school: "other" };
    expect(() => resolveJourneyPayload({ account: mark("account") }, r.bindings, {})).toThrow(
      "cross_scope_reference",
    );
  });
  it("rejects undeclared, embedded, unresolved, raw and cross-scope or wrong-kind official IDs", () => {
    const r = fixture();
    add(r, "contact", "contact");
    for (const value of [mark("missing"), `prefix ${mark("contact")}`, "raw-id"])
      expect(() => resolveJourneyPayload({ contact: value }, r.bindings, {})).toThrow();
    expect(() => resolveJourneyPayload({ contact: mark("contact") }, r.bindings, {})).toThrow(
      "unresolved_official_id",
    );
    expect(() =>
      resolveJourneyPayload({ contact: mark("contact") }, r.bindings, {
        contact: {
          scope: { ...scope, organization: "other" },
          kind: "contact",
          id: "x",
        },
      }),
    ).toThrow("cross_scope_or_kind_id");
    expect(() => resolveJourneyPayload({ contact: mark("account") }, r.bindings, {})).toThrow(
      "reference_kind",
    );
  });
  it("refuses Bill plus Expense for the same economic fact, even with separate document keys", () => {
    const r = fixture();
    add(r, "contact", "contact");
    add(r, "bill", "bill").economicKey = "same-source";
    add(r, "expense", "expense").economicKey = "same-source";
    expect(planWafeqJourney(r).blockers).toContain("bill_and_expense:same-source");
  });
  it("refuses a cross-scope projected source", () => {
    const r = fixture();
    add(r, "contact", "contact").input = {
      source: {
        source_type: "guardians",
        id: "g",
        org_id: "other",
        school_id: "school",
      },
      mappingSnapshot: {},
    };
    expect(planWafeqJourney(r).blockers).toContain("cross_scope_source:contact");
  });
  it("retains explicit original-document correction gates", () => {
    const r = correction("withdrawal");
    r.documents.find((n) => n.key === "note")!.input = {
      payload: payload("credit"),
      corrective: {
        action: "withdrawal",
        original: {
          organization: "other",
          kind: "invoice",
          id: mark("original"),
        },
      },
    };
    expect(planWafeqJourney(r).blockers).toContain("note:original_document_required");
  });
  it("blocks a missing invoice link and a missing refund allocation in otherwise complete graphs", () => {
    const r = correction("customerCorrection");
    const application = r.documents.find((n) => n.key === "application")!;
    if ("payload" in application.input) application.input.payload["invoice"] = mark("contact");
    expect(planWafeqJourney(r).blockers).toContain("missing_link:application:invoice");
    if ("payload" in application.input) application.input.payload["invoice"] = mark("original");
    const refund = r.documents.find((n) => n.key === "refund")!;
    if ("payload" in refund.input) delete refund.input.payload["credit_note_payments"];
    expect(planWafeqJourney(r).blockers).toContain("missing_allocation:refund:note");
  });
  it("has stable, collision-safe semantic identities", () => {
    expect(journeyNodeKey(scope, "guardians", "g/1", "contact.create")).toBe(
      journeyNodeKey({ ...scope }, "guardians", "g/1", "contact.create"),
    );
    expect(journeyNodeKey(scope, "guardians", "g/1", "contact.create")).not.toBe(
      journeyNodeKey(scope, "guardians/g", "1", "contact.create"),
    );
  });
});
