import { describe, it, expect } from "vitest";
import {
  FINANCIAL_CONTRACTS,
  validateContract,
  money,
  permanentIdentity,
  collectionEligibility,
  buildSourcePreview,
  reconcileDocuments,
  recoverUnknown,
  retryDecision,
  requestHash,
  type DocumentKind,
  type JsonRow,
} from "../lib/wafeq/financial";
const line = {
  description: "رسوم معتمدة",
  quantity: 1,
  unit_amount: "125.25",
  account: "revenue",
};
const base: JsonRow = {
  name: "عميل",
  contact: "c1",
  currency: "SAR",
  invoice_date: "2026-12-13",
  invoice_due_date: "2026-12-20",
  invoice_number: "001",
  bill_date: "2026-12-13",
  bill_due_date: "2026-12-20",
  bill_number: "B001",
  credit_note_date: "2026-12-13",
  credit_note_number: "C001",
  debit_note_date: "2026-12-13",
  debit_note_number: "D001",
  date: "2026-12-13",
  line_items: [line],
  paid_through_account: "cash-account",
  amount: "125.25",
  account: "expense",
  description: "مصروف",
  credit_note: "cn",
  debit_note: "dn",
  invoice: "i",
  bill: "b",
};
describe("official request contracts", () => {
  for (const k of Object.keys(FINANCIAL_CONTRACTS) as DocumentKind[])
    if (k !== "journal") {
      it(`${k} builds a documented request`, () =>
        expect(validateContract(k, base)).toHaveProperty(FINANCIAL_CONTRACTS[k].required[0]));
      for (const required of FINANCIAL_CONTRACTS[k].required)
        it(`${k} refuses missing ${required}`, () => {
          const x = { ...base };
          delete x[required];
          expect(() => validateContract(k, x)).toThrow(`required:${required}`);
        });
    }
  it("bills do not invent required contact", () => {
    const x = { ...base };
    delete x["contact"];
    expect(() => validateContract("bill", x)).not.toThrow();
  });
  it("strips unrelated PII and credentials", () => {
    const x = validateContract("contact", {
      name: "Customer",
      api_key: "secret",
      national_id: "id",
      mobile: "phone",
      guardian_id: "g",
    });
    expect(x).toEqual({ name: "Customer" });
  });
  it("preserves supplied approved net lines", () =>
    expect(validateContract("invoice", base)["line_items"]).toEqual([line]));
  it("rejects implicit posted documents", () =>
    expect(() => validateContract("invoice", { ...base, status: "POSTED" })).toThrow(
      "posting_disabled",
    ));
  it("simplified requires the payment accounting account", () => {
    const x = { ...base };
    delete x["paid_through_account"];
    expect(() => validateContract("simplified", x)).toThrow("required:paid_through_account");
  });
  it("refunds use positive credit note payment allocations", () =>
    expect(
      validateContract("payment", {
        ...base,
        credit_note_payments: [{ credit_note: "cn", amount: "125.25", amount_to_pcy: "125.25" }],
      })["credit_note_payments"],
    ).toEqual([{ credit_note: "cn", amount: "125.25", amount_to_pcy: "125.25" }]));
  it("refuses negative refunds", () =>
    expect(() => validateContract("payment", { ...base, amount: "-125.25" })).toThrow(
      "positive_amount",
    ));
  it("requires amount_to_pcy on allocations", () =>
    expect(() =>
      validateContract("payment", {
        ...base,
        invoice_payments: [{ invoice: "i", amount: 1 }],
      }),
    ).toThrow("invalid_money"));
  it("requires balanced approved journals", () =>
    expect(() =>
      validateContract("journal", {
        date: "2026-12-13",
        line_items: [
          {
            account: "a",
            amount: "10",
            amount_to_bcy: "10",
            currency: "SAR",
            description: "a",
          },
        ],
      }),
    ).toThrow("unbalanced_journal"));
  it("accepts balanced journal without recalculating it", () =>
    expect(
      validateContract("journal", {
        date: "2026-12-13",
        line_items: [
          {
            account: "a",
            amount: "10",
            amount_to_bcy: "10",
            currency: "SAR",
            description: "a",
          },
          {
            account: "b",
            amount: "-10",
            amount_to_bcy: "-10",
            currency: "SAR",
            description: "b",
          },
        ],
      })["line_items"],
    ).toHaveLength(2));
});
describe("approved collection gate", () => {
  it.each(["cash", "network", "electronic"])("%s needs no new accountant approval", (method) =>
    expect(collectionEligibility({ method, status: "pending_accounting" })).toEqual([]),
  );
  it.each(["bank_transfer", "transfer", "bank"])("%s needs accountant approval", (method) =>
    expect(collectionEligibility({ method })).toContain("accountant_approval_required"),
  );
  it("approved transfer passes its approval gate", () =>
    expect(
      collectionEligibility({
        method: "bank_transfer",
        transfer_approved: true,
        status: "pending_accounting",
      }),
    ).toEqual([]));
  it("rejected transfer cannot pass", () =>
    expect(
      collectionEligibility({
        method: "bank_transfer",
        transfer_approved: false,
      }),
    ).toContain("accountant_approval_required"));
  it("cancelled collection cannot become a payment", () =>
    expect(collectionEligibility({ method: "cash", status: "reversed" })).toContain(
      "collection_reversed",
    ));
  it("bank evidence alone is not approved matching", () =>
    expect(
      collectionEligibility({
        method: "bank",
        transfer_approved: true,
        bank_linked: true,
        bank_approved: false,
      }),
    ).toContain("bank_matching_approval_required"));
  it("previously accounted payment never reposts", () =>
    expect(collectionEligibility({ method: "cash", wafeq_id: "paid" })).toContain(
      "already_accounted",
    ));
});
const collection = {
  id: "c1",
  source_type: "sf_collections",
  school_id: "s1",
  student_id: "st1",
  amount: "100",
  method: "cash",
  date: "2026-12-13",
  status: "pending_accounting",
  allocations: [
    {
      obligation_id: "o1",
      wafeq_id: "inv1",
      school_id: "s1",
      year_id: "y1",
      amount: "100",
    },
  ],
};
const snapshot = {
  school_link: { approved: true, branch_id: "b1" },
  mappings: [
    {
      category: "policy",
      key: "D04",
      approved: true,
      value: { currency: "SAR" },
    },
    {
      category: "policy",
      key: "D18",
      approved: true,
      value: { period_open: true },
    },
    {
      category: "payment",
      key: "cash",
      approved: true,
      value: { account_id: "cash" },
    },
  ],
  linked_student_customer: {
    status: "linked",
    student_id: "st1",
    contact_id: "co1",
  },
};
describe("trusted source previews", () => {
  it("preserves exact partial allocation and original year without a new receipt", () => {
    const p = buildSourcePreview(collection, snapshot);
    expect(p.blockers).toEqual([]);
    expect(p.payload["invoice_payments"]).toEqual([
      { invoice: "inv1", amount: "100", amount_to_pcy: "100" },
    ]);
    expect(p.operation).toBe("payment.create");
    expect(p.realPostingEnabled).toBe(false);
  });
  it("payment to another student contact stays blocked", () => {
    for (const c of [
      { status: "linked", student_id: "other", contact_id: "co1" },
      { status: "pending", student_id: "st1", contact_id: "co1" },
      { status: "linked", student_id: "st1" },
    ])
      expect(
        buildSourcePreview(collection, {
          ...snapshot,
          linked_student_customer: c,
        }).blockers,
      ).toContain("payment_contact_mismatch");
  });
  it("missing policies block only that preview", () =>
    expect(buildSourcePreview(collection, {}).blockers).toContain("mapping:policy.D04"));
  it("cross-school allocation cannot be re-assigned", () =>
    expect(
      buildSourcePreview(
        {
          ...collection,
          allocations: [{ wafeq_id: "i", school_id: "other", amount: "100" }],
        },
        snapshot,
      ).blockers,
    ).toContain("cross_school_allocation"));
  it("unlinked invoices remain dependencies not invented IDs", () =>
    expect(
      buildSourcePreview(
        { ...collection, allocations: [{ school_id: "s1", amount: "100" }] },
        snapshot,
      ).blockers,
    ).toContain("invoice_dependency_unresolved"));
  it("over-allocation is refused", () =>
    expect(
      buildSourcePreview(
        {
          ...collection,
          allocations: [{ wafeq_id: "i", school_id: "s1", amount: "101" }],
        },
        snapshot,
      ).blockers,
    ).toContain("allocation_exceeds_collection"));
  it("advances do not get silently allocated", () =>
    expect(buildSourcePreview({ ...collection, amount: "150" }, snapshot).blockers).toContain(
      "advance_or_unallocated_policy_path",
    ));
  it("carry/promotion is not another invoice", () => {
    const p = buildSourcePreview(
      { id: "carry", source_type: "sf_carries", school_id: "s1" },
      snapshot,
    );
    expect(p.kind).toBeNull();
    expect(p.operation).toBe("opening.review");
    expect(p.blockers).toContain("carry_is_existing_debt_not_new_revenue");
  });
  it("withdrawal cannot invent a credit note", () =>
    expect(buildSourcePreview({ source_type: "withdrawal" }, snapshot).blockers).toContain(
      "unsupported_source",
    ));
  it("preserves prepared mapping snapshots after settings edits", () => {
    const clone = structuredClone(snapshot);
    const p = buildSourcePreview(collection, clone);
    snapshot.mappings[2]!.value = { account_id: "changed" };
    expect(p.payload["paid_through_account"]).toBe("cash");
    snapshot.mappings[2]!.value = { account_id: "cash" };
  });
});
const d = {
  id: "local",
  externalId: "fact",
  organization: "org",
  amount: "100.00",
  currency: "SAR",
  status: "DRAFT",
  allocations: [{ id: "i", amount: 100 }],
};
describe("permanent identity and uncertain recovery", () => {
  it("same fact with different event/request keys has one identity", () =>
    expect(permanentIdentity("c", "collection", "1", "payment.create")).toBe(
      permanentIdentity("c", "collection", "1", "payment.create"),
    ));
  it("different organizations cannot share identity", () =>
    expect(permanentIdentity("c1", "collection", "1", "payment.create")).not.toBe(
      permanentIdentity("c2", "collection", "1", "payment.create"),
    ));
  it("request hash is canonical", () =>
    expect(requestHash({ a: 1, b: 2 })).toBe(requestHash({ b: 2, a: 1 })));
  it("unknown after send links only a proved exact record", () =>
    expect(recoverUnknown(d, [{ ...d, id: "remote" }])).toEqual({
      state: "linked",
      id: "remote",
    }));
  it.each(
    [
      [],
      [{ ...d, id: "r", organization: "other" }],
      [{ ...d, id: "r", amount: "101" }],
      [{ ...d, id: "r", allocations: [] }],
      [
        { ...d, id: "r1" },
        { ...d, id: "r2" },
      ],
    ].map((candidates) => ({ candidates })),
  )("uncertain candidates stay review-only", ({ candidates }) =>
    expect(recoverUnknown(d, candidates)).toEqual({
      state: "needs_review",
      id: null,
    }),
  );
  it.each([400, 401, 403, 404])("does not blindly retry %s", (status) =>
    expect(retryDecision(status, 1).state).toBe("dead_letter"),
  );
  it("conflict requires review", () => expect(retryDecision(409, 1).state).toBe("needs_review"));
  it("429 honors Retry-After", () =>
    expect(retryDecision(429, 1, 60)).toEqual({
      state: "retry",
      delaySeconds: 60,
    }));
  it("5xx is ambiguous and never blindly resent", () =>
    expect(retryDecision(503, 3)).toEqual({
      state: "unknown",
      delaySeconds: 0,
    }));
  it("persistent ambiguous write remains unknown", () =>
    expect(retryDecision(503, 5).state).toBe("unknown"));
});
describe("financial comparison without balance writes", () => {
  it.each([
    ["matched", {}],
    ["amount_mismatch", { amount: "101" }],
    ["status_mismatch", { status: "POSTED" }],
    ["organization_mismatch", { organization: "other" }],
    ["allocation_mismatch", { allocations: [] }],
  ])("classifies %s", (kind, delta) =>
    expect(reconcileDocuments([d], [{ ...d, ...(delta as object), id: "r" }])[0]?.kind).toBe(kind),
  );
  it("classifies local only", () =>
    expect(reconcileDocuments([d], [])[0]?.kind).toBe("rikaz_only"));
  it("classifies remote only", () =>
    expect(reconcileDocuments([], [d])[0]?.kind).toBe("wafeq_only"));
  it("detects duplicate provider records", () =>
    expect(
      reconcileDocuments(
        [d],
        [
          { ...d, id: "r1" },
          { ...d, id: "r2" },
        ],
      )[0]?.kind,
    ).toBe("duplicate"));
  it("money remains exact beyond floating point cents", () =>
    expect(money("9999999999.99") + money("0.01")).toBe(1000000000000n));
  it.each(["NaN", "1.001", "Infinity", null])("rejects invalid money %s", (value) =>
    expect(() => money(value)).toThrow("invalid_money"),
  );
});

describe("expanded synthetic source contracts", () => {
  const policies = (
    extra: JsonRow[],
  ): { school_link: JsonRow; mappings: JsonRow[]; linked_student_customer: JsonRow } => ({
    ...snapshot,
    mappings: [
      ...snapshot.mappings,
      ...extra.map((p) => ({ category: "policy", approved: true, ...p })),
    ],
  });
  it.each([
    ["students", "student"],
    ["guardians", "guardian"],
  ])("builds %s buyer with minimal name only", (source_type, customer_type) => {
    const p = buildSourcePreview(
      {
        id: "p1",
        source_type,
        school_id: "s1",
        name: "عميل اصطناعي",
        national_id: "never_send",
      },
      policies([{ key: "D02", value: { customer_type } }]),
    );
    expect(p.blockers).toEqual([]);
    expect(p.kind).toBe("contact");
    expect(p.payload).not.toHaveProperty("national_id");
  });
  it("refuses a contact when the approved buyer policy names someone else", () =>
    expect(
      buildSourcePreview(
        { id: "p", source_type: "students", school_id: "s1", name: "x" },
        policies([{ key: "D02", value: { customer_type: "guardian" } }]),
      ).blockers,
    ).toContain("customer_identity_policy"));
  it("builds only an approved purchase order", () => {
    const x = policies([
      { key: "D13", value: {} },
      { key: "D16", value: {} },
      { key: "D17", value: { purchase_order_number: "PO-SYN" } },
    ]);
    x.mappings.push({
      category: "expense",
      key: "default",
      approved: true,
      value: { account_id: "a" },
    });
    const p = buildSourcePreview(
      {
        id: "r",
        source_type: "pc_requests",
        school_id: "s1",
        kind: "purchase",
        status: "approved",
        date: "2026-12-13",
        amount: "10",
      },
      x,
    );
    expect(p.kind).toBe("purchaseOrder");
    expect(p.blockers).toEqual([]);
    expect(buildSourcePreview({ ...p.source, status: "pending" }, x).blockers).toContain(
      "purchase_order_requires_approved_purchase",
    );
  });
  it("disbursement needs the existing commission and paid evidence", () => {
    const x = policies([
      { key: "D12", value: { debit_account: "a", credit_account: "b" } },
      { key: "D16", value: {} },
      { key: "D21", value: {} },
    ]);
    const p = buildSourcePreview(
      {
        id: "r",
        source_type: "pc_disb",
        school_id: "s1",
        date: "2026-12-13",
        amount: "0.25",
        commissioned: true,
        paid: true,
      },
      x,
    );
    expect(p.blockers).toEqual([]);
    expect(p.payload["line_items"]).toEqual(
      expect.arrayContaining([expect.objectContaining({ amount: "-0.25" })]),
    );
    expect(buildSourcePreview({ ...p.source, commissioned: false }, x).blockers).toContain(
      "disbursement_not_commissioned_and_paid",
    );
  });
  it("custody is a balanced approved-policy journal, never revenue", () => {
    const p = buildSourcePreview(
      {
        id: "r",
        source_type: "pc_custodies",
        school_id: "s1",
        date: "2026-12-13",
        amount: "100",
        closed: true,
      },
      policies([
        {
          key: "D12",
          value: {
            settlement_debit_account: "a",
            settlement_credit_account: "b",
          },
        },
        { key: "D16", value: {} },
        { key: "D21", value: {} },
      ]),
    );
    expect(p.blockers).toEqual([]);
    expect(p.operation).toBe("journal.create");
    expect(p.payload).not.toHaveProperty("invoice_number");
  });
  it("supplier return needs its original bill and approved refund", () => {
    const x = policies([
      { key: "D11", value: {} },
      { key: "D16", value: {} },
      { key: "D17", value: { debit_note_number: "DN-SYN" } },
    ]);
    x.mappings.push({
      category: "expense",
      key: "refund.e",
      approved: true,
      value: { contact_id: "supplier", bill_id: "original", account_id: "a" },
    });
    const p = buildSourcePreview(
      {
        id: "r",
        source_type: "pc_refunds",
        expense_id: "e",
        school_id: "s1",
        date: "2026-12-13",
        amount: "20",
        status: "collected",
      },
      x,
    );
    expect(p.kind).toBe("debit");
    expect(p.blockers).toEqual([]);
  });
});

it("never links an uncertain record when the same external identity is duplicated even with one exact amount", () =>
  expect(
    recoverUnknown(d, [
      { ...d, id: "r1" },
      { ...d, id: "r2", amount: "999" },
    ]),
  ).toEqual({ state: "needs_review", id: null }));

it("uses payment keys as saved by the existing mapping editor", () => {
  const x = structuredClone(snapshot);
  x.mappings[2]!.key = "payment.cash";
  expect(buildSourcePreview(collection, x).blockers).toEqual([]);
});
