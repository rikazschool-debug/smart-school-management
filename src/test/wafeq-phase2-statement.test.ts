import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
import { phase2StudentStatement } from "@/lib/wafeq-phase2.server";
const secret = {
  org_id: "org",
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "al-raa",
  auth_method: "api_key",
  api_key: "synthetic",
  read_approval: {
    id: "approval",
    connection: "connection",
    revision: 1,
    organization: "al-raa",
    resources: ["journals", "invoices", "payments", "creditNotes"],
    duration: "until_revoked",
    expiresAt: null,
    origin: "https://rikaz.test",
  },
};
let branch = "branch";
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.clearAllMocks();
  branch = "branch";
  mocks.rpc.mockImplementation(async (name) => ({
    data:
      name === "_wf_owner"
        ? true
        : name === "_wf_secret"
          ? secret
          : name === "_wf_p2_document_branches"
            ? ["branch"]
            : name === "_wf_p2_authorize"
              ? { family: false }
              : null,
    error: null,
  }));
  mocks.from.mockImplementation(() => {
    const q: Record<string, unknown> = {};
    q["select"] = () => q;
    q["eq"] = () => q;
    q["is"] = () => q;
    q["single"] = async () => ({
      data: {
        wafeq_contact_id: "contact",
        verified_at: "2027-08-01",
        wafeq_organization_id: "al-raa",
      },
      error: null,
    });
    return q;
  });
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockImplementation(async (input) => {
    const url = String(input);
    const results = url.includes("/journal-line-items/")
      ? [
          {
            id: "line-invoice",
            account: {
              id: "ar",
              account_type: "ACCOUNTS_RECEIVABLE",
              classification: "ASSET",
              is_posting: true,
            },
            contact: "contact",
            branch,
            amount: "1000.00",
            amount_to_bcy: "1000.00",
            currency: "SAR",
            description: "رسوم",
            journal: {
              id: "journal-1",
              date: "2027-08-01",
              currency: "SAR",
              reference: "INV-1",
            },
          },
          {
            id: "line-payment",
            account: {
              id: "ar",
              account_type: "ACCOUNTS_RECEIVABLE",
              classification: "ASSET",
              is_posting: true,
            },
            contact: "contact",
            branch,
            amount: "-200.00",
            amount_to_bcy: "-200.00",
            currency: "SAR",
            description: "سداد",
            journal: {
              id: "journal-2",
              date: "2027-08-02",
              currency: "SAR",
              reference: "RC-1",
            },
          },
        ]
      : url.includes("/invoices/")
        ? [
            {
              id: "invoice-1",
              invoice_number: "INV-1",
              status: "PARTIALLY_PAID",
              currency: "SAR",
              amount: "1000.00",
              balance: "800.00",
              contact: "contact",
              branch,
              journal: "journal-1",
              line_items: [{ description: "الرسوم الدراسية — الفصل الأول" }],
            },
          ]
        : url.includes("/payments/")
          ? [
              {
                id: "payment-1",
                reference: "RC-1",
                currency: "SAR",
                amount: "200.00",
                contact: "contact",
                journal: "journal-2",
                invoice_payments: [{ invoice: "invoice-1", amount: "200.00" }],
              },
            ]
          : [];
    return new Response(JSON.stringify({ count: results.length, next: null, results }), {
      status: 200,
    });
  });
});
it("acceptance 16 reads official journal movements and reconciles their independent total", async () => {
  const result = await phase2StudentStatement("owner", "org", "connection", "student");
  expect(result).toMatchObject({
    status: "matched",
    opening: "0.00",
    closing: "800.00",
    providerClosing: "800.00",
    totalDue: "800.00",
    unallocated: "0.00",
    movementCount: 2,
    source: "wafeq_journal_line_items",
    controlSource: "wafeq_issued_documents",
    realRead: true,
  });
  expect(result.lines.map((l) => [l.kind, l.debit, l.credit, l.balance])).toEqual([
    ["invoice", "1000.00", "0.00", "1000.00"],
    ["payment", "0.00", "200.00", "800.00"],
  ]);
  expect(result.lines[0]).toMatchObject({
    reference: "INV-1",
    description: "الرسوم الدراسية — الفصل الأول",
  });
  expect(result.lastBalanceReadAt).toEqual(expect.any(String));
  expect(mocks.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
});
it("an out-of-scope branch makes the whole statement incomplete instead of leaking or truncating the balance", async () => {
  branch = "other-branch";
  const result = await phase2StudentStatement("owner", "org", "connection", "student");
  expect(result).toMatchObject({
    status: "incomplete",
    closing: null,
    lines: [],
  });
  expect(result.reasons).toContain("statement_branch_scope_incomplete");
});
