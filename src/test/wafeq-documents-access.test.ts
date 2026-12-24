// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/lib/wafeq-phase2.server", () => ({
  phase2Read: mocks.read,
  phase2Access: vi.fn(),
}));
import { documentWorkspace } from "@/lib/wafeq-documents.server";
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  org = "org",
  invoice = {
    id: "invoice",
    contact: "contact",
    currency: "SAR",
    branch: null,
    amount: 115,
    tax_amount: 15,
    balance: 65,
    status: "PARTIALLY_PAID",
  },
  payment = {
    id: "payment",
    contact: "contact",
    currency: "SAR",
    amount: 50,
    invoice_payments: [{ invoice: "invoice", amount: 50 }],
  };
let scopes: Record<string, unknown>[];
beforeEach(() => {
  scopes = [];
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.read.mockReset();
  mocks.read.mockResolvedValue([]);
  mocks.rpc.mockImplementation(async (name, args) => ({
    error: null,
    data:
      name === "_wf_owner"
        ? args._actor === "owner"
        : name === "perm_scope"
          ? null
          : name === "_perm_allows_user"
            ? args._uid === "accountant" && args._school === "school"
            : name === "_wf_document_scopes"
              ? scopes
              : null,
  }));
  mocks.from.mockImplementation((table) => {
    const result = {
      error: null,
      data:
        table === "wf_connections"
          ? { revision: 1, wafeq_organization_id: "provider" }
          : table === "schools"
            ? [{ id: "school", name: "مدرسة اختبار" }]
            : table === "wf_school_links"
              ? [{ school_id: "school", branch_id: "branch", approved: true }]
              : table === "wf_customer_links"
                ? [{ party_id: "student", wafeq_contact_id: "contact" }]
                : table === "students"
                  ? [
                      {
                        id: "student",
                        full_name: "طالب اختبار",
                        csmart_no: "10000",
                        school_id: "school",
                      },
                    ]
                  : table === "wf_reference"
                    ? [
                        {
                          resource: "invoices",
                          external_id: "invoice",
                          payload: invoice,
                        },
                        {
                          resource: "payments",
                          external_id: "payment",
                          payload: payment,
                        },
                      ]
                    : [],
    };
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      is: () => q,
      not: () => q,
      order: () => q,
      range: async () => result,
      single: async () => result,
      limit: async () => result,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
});
it("owner reviews unresolved documents with precise student/amount facts, never writes economic data", async () => {
  const r = await documentWorkspace("owner", org, connection);
  expect(r.documents).toHaveLength(2);
  expect(r.documents[0]).toMatchObject({
    studentNumber: "10000",
    _accounting_branch: null,
    reconciliation: { state: "matched", allocated: "50.00" },
  });
  expect(mocks.rpc.mock.calls.some(([n]) => /collect|stage|decide|propose/.test(n))).toBe(false);
  expect(mocks.rpc).not.toHaveBeenCalledWith("_wf_doc_context", expect.anything());
});
it("school accountant cannot see unresolved accounting documents just because the customer is a student at that school", async () => {
  expect((await documentWorkspace("accountant", org, connection)).documents).toEqual([]);
});
it("approved invoice display scope allows its same-child payment by allocations without changing either original", async () => {
  scopes = [
    {
      resource: "invoices",
      external_id: "invoice",
      branch_id: "branch",
      state: "approved",
    },
  ];
  const r = await documentWorkspace("accountant", org, connection);
  expect(r.documents).toHaveLength(2);
  expect(r.documents[0]).toMatchObject({
    branch: null,
    _display_branch: "branch",
    _accounting_branch: null,
  });
  expect(r.documents[1]).toMatchObject({
    _display_source: "invoice_allocations",
    _display_branch: "branch",
  });
});
it("other-school caller cannot read an approved document or its payment", async () => {
  scopes = [
    {
      resource: "invoices",
      external_id: "invoice",
      branch_id: "branch",
      state: "approved",
    },
  ];
  expect((await documentWorkspace("other-school", org, connection)).documents).toEqual([]);
});
it("revoked scope during read prevents returning financial details", async () => {
  scopes = [
    {
      resource: "invoices",
      external_id: "invoice",
      branch_id: "branch",
      state: "approved",
    },
  ];
  const original = mocks.rpc.getMockImplementation()!;
  let calls = 0;
  mocks.rpc.mockImplementation(async (name, args) =>
    name === "_wf_document_scopes"
      ? { error: null, data: ++calls === 1 ? scopes : [] }
      : original(name, args),
  );
  await expect(documentWorkspace("accountant", org, connection)).rejects.toThrow(
    "تغيرت مراجعة نطاق العرض",
  );
});
it("shared accounting branch does not arbitrarily choose one school for display", async () => {
  scopes = [
    {
      resource: "invoices",
      external_id: "invoice",
      branch_id: "branch",
      state: "approved",
    },
  ];
  const original = mocks.from.getMockImplementation()!;
  mocks.from.mockImplementation((table) => {
    if (table !== "wf_school_links") return original(table);
    const result = {
      error: null,
      data: [
        { school_id: "school", branch_id: "branch", approved: true },
        { school_id: "other-school", branch_id: "branch", approved: true },
      ],
    };
    const q = {
      select: () => q,
      eq: () => q,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
  expect((await documentWorkspace("accountant", org, connection)).documents).toEqual([]);
});
it("independently reviewed school resolves shared-branch display without altering accounting branch", async () => {
  scopes = [
    {
      resource: "invoices",
      external_id: "invoice",
      branch_id: "branch",
      school_id: "school",
      state: "approved",
    },
  ];
  const original = mocks.from.getMockImplementation()!;
  mocks.from.mockImplementation((table) => {
    if (table !== "wf_school_links") return original(table);
    const result = {
      error: null,
      data: [
        { school_id: "school", branch_id: "branch", approved: true },
        { school_id: "other-school", branch_id: "branch", approved: true },
      ],
    };
    const q = {
      select: () => q,
      eq: () => q,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
  const r = await documentWorkspace("accountant", org, connection);
  expect(r.documents).toHaveLength(2);
  expect(r.documents.find((d) => d["id"] === "invoice")).toMatchObject({
    _display_school: "school",
    branch: null,
    _accounting_branch: null,
  });
  expect(r.documents.find((d) => d["id"] === "payment")).toMatchObject({
    _display_school: "school",
    _display_source: "invoice_allocations",
  });
});

it("income account code is taken from the exact authorized account reference, never guessed", async () => {
  const original = mocks.from.getMockImplementation()!;
  mocks.from.mockImplementation((table) => {
    if (table !== "wf_reference") return original(table);
    const result = {
      error: null,
      data: [
        {
          resource: "invoices",
          external_id: "invoice",
          payload: {
            ...invoice,
            line_items: [{ account: "income", amount: 115 }],
          },
        },
        {
          resource: "accounts",
          external_id: "income",
          payload: {
            id: "income",
            account_code: "418",
            name_ar: "إيرادات النقل المدرسي",
          },
        },
      ],
    };
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      is: () => q,
      order: () => q,
      range: async () => result,
    };
    return q;
  });
  const r = await documentWorkspace("owner", org, connection);
  expect(r.documents[0]?.["line_items"]).toEqual([
    expect.objectContaining({
      accountCode: "418",
      accountLabel: "إيرادات النقل المدرسي",
    }),
  ]);
});
