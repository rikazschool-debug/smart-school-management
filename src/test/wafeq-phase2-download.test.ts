import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  fetch: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
import { phase2Download, phase2Documents, phase2DocumentDetail } from "@/lib/wafeq-phase2.server";
const secret = {
  org_id: "org",
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "provider",
  auth_method: "api_key",
  api_key: "synthetic",
  read_approval: {
    id: "approval",
    connection: "connection",
    revision: 1,
    organization: "provider",
    resources: ["invoices", "creditNotes", "payments"],
    duration: "until_revoked",
    expiresAt: null,
    origin: "https://rikaz.test",
  },
};
const document = {
  id: "issued",
  contact: "contact",
  branch: "branch",
  status: "SENT",
};
let currentDoc: Record<string, unknown>, family: boolean;
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.fetch.mockReset();
  currentDoc = { ...document };
  family = true;
  mocks.rpc.mockImplementation(async (name) => ({
    data:
      name === "_wf_secret"
        ? secret
        : name === "_wf_p2_authorize"
          ? { school_id: "school", family }
          : name === "_wf_p2_document_branches"
            ? ["branch"]
            : null,
    error: null,
  }));
  mocks.from.mockImplementation((table) => {
    const result = {
      data:
        table === "wf_customer_links"
          ? {
              wafeq_contact_id: "contact",
              verified_at: "verified",
              wafeq_organization_id: "provider",
            }
          : [{ branch_id: "branch" }],
      error: null,
    };
    const q = {
      select: () => q,
      eq: () => q,
      is: () => q,
      single: async () => result,
      then: (resolve: (x: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
  mocks.fetch.mockImplementation(async (url: string) =>
    String(url).includes("/download/")
      ? new Response("%PDF-1.4\nsynthetic-only\n%%EOF", {
          headers: { "content-type": "application/pdf" },
        })
      : new Response(
          JSON.stringify({
            count: String(url).includes("/invoices/") ? 1 : 0,
            next: null,
            results: String(url).includes("/invoices/") ? [currentDoc] : [],
          }),
        ),
  );
});
it("downloads only an authorized issued student document and rechecks scope after bytes arrive", async () => {
  const r = await phase2Download("guardian", "org", "connection", "student", "issued");
  expect(r.official).toBe(true);
  expect(Buffer.from(r.base64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  expect(
    mocks.rpc.mock.calls.filter(([name]) => name === "_wf_p2_read_check").length,
  ).toBeGreaterThan(4);
});
it("family draft/finalized or another child never reaches the PDF endpoint", async () => {
  for (const changed of [
    { status: "DRAFT" },
    { status: "FINALIZED" },
    { contact: "sibling" },
    { branch: "other" },
  ]) {
    currentDoc = { ...document, ...changed };
    mocks.fetch.mockClear();
    await expect(
      phase2Download("guardian", "org", "connection", "student", "issued"),
    ).rejects.toThrow("خارج نطاق");
    expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes("/download/"))).toBe(false);
  }
});
it("unavailable official PDF stays an error and never creates a local replacement", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/download/")
      ? new Response("not available", { status: 404 })
      : previous(url, init),
  );
  await expect(
    phase2Download("guardian", "org", "connection", "student", "issued"),
  ).rejects.toThrow("لم تُنشأ نسخة بديلة");
});
it("document status changes during PDF download are refused before returning bytes", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) => {
    if (String(url).includes("/download/")) currentDoc = { ...document, status: "DRAFT" };
    return previous(url, init);
  });
  await expect(
    phase2Download("guardian", "org", "connection", "student", "issued"),
  ).rejects.toThrow("تغيرت صلاحية");
});
it("credit read failure does not erase authorized invoices or masquerade as no credits", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/credit-notes/")
      ? new Response("blocked", { status: 403 })
      : previous(url, init),
  );
  expect(await phase2Documents("guardian", "org", "connection", "student")).toMatchObject({
    invoices: [document],
    creditError: "تعذر قراءة الإشعارات الدائنة؛ ليست نتيجة فارغة مؤكدة",
  });
});
it("a payment read failure remains explicit and does not hide permitted invoices", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/payments/")
      ? new Response("blocked", { status: 403 })
      : previous(url, init),
  );
  const result = await phase2Documents("guardian", "org", "connection", "student");
  expect(result.invoices).toEqual([
    {
      ...document,
      _accounting_branch: "branch",
      _branch_evidence: {
        branchId: "branch",
        source: "document",
        journalId: "",
        reason: "فرع صريح في المستند الأصلي",
      },
      _display_branch: "branch",
      _display_school: null,
      _display_source: "document",
    },
  ]);
  expect(result.paymentError).toContain("تعذر قراءة سندات");
});
it("direct Wafeq payments are shown only through authorized invoices and detail rechecks changed ownership", async () => {
  const previous = mocks.fetch.getMockImplementation()!,
    payment = {
      id: "payment",
      contact: "contact",
      journal: "journal",
      invoice_payments: [{ invoice: "issued", amount: "20" }],
    };
  let changed = false;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) => {
    if (String(url).includes("/payments/payment/")) {
      changed = true;
      return new Response(JSON.stringify({ ...payment, contact: "sibling" }));
    }
    if (String(url).includes("/payments/"))
      return new Response(
        JSON.stringify({
          count: 1,
          next: null,
          results: [changed ? { ...payment, contact: "sibling" } : payment],
        }),
      );
    return previous(url, init);
  });
  expect((await phase2Documents("guardian", "org", "connection", "student")).payments).toEqual([
    payment,
  ]);
  await expect(
    phase2DocumentDetail("guardian", "org", "connection", "student", "payment", "payment"),
  ).rejects.toThrow("تغيرت ملكية");
});
it("downloads an authorized issued credit through the documented credit-note PDF endpoint", async () => {
  const previous = mocks.fetch.getMockImplementation()!,
    credit = { ...document, id: "credit", credit_note_number: "SYN-CN" };
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/credit-notes/") && !String(url).includes("/download/")
      ? new Response(JSON.stringify({ count: 1, next: null, results: [credit] }))
      : previous(url, init),
  );
  const r = await phase2Download("guardian", "org", "connection", "student", "credit", "credit");
  expect(r.official).toBe(true);
  expect(
    mocks.fetch.mock.calls.some(([url]) => String(url).includes("/credit-notes/credit/download/")),
  ).toBe(true);
});
it("a private credit never reaches its official download endpoint for a guardian", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/credit-notes/")
      ? new Response(
          JSON.stringify({
            count: 1,
            next: null,
            results: [{ ...document, id: "credit", status: "DRAFT" }],
          }),
        )
      : previous(url, init),
  );
  await expect(
    phase2Download("guardian", "org", "connection", "student", "credit", "credit"),
  ).rejects.toThrow("خارج نطاق");
  expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes("/download/"))).toBe(false);
});
it("downloads a provider payment PDF only when all allocations remain in the authorized student invoice set", async () => {
  const previous = mocks.fetch.getMockImplementation()!,
    payment = {
      id: "payment",
      contact: "contact",
      journal: "journal",
      invoice_payments: [{ invoice: "issued", amount: "20" }],
    };
  mocks.fetch.mockImplementation(async (url: string, init: unknown) =>
    String(url).includes("/payments/") && !String(url).includes("/download/")
      ? new Response(JSON.stringify({ count: 1, next: null, results: [payment] }))
      : previous(url, init),
  );
  expect(
    await phase2Download("guardian", "org", "connection", "student", "payment", "payment"),
  ).toMatchObject({ official: true, filename: "payment.pdf" });
  expect(
    mocks.fetch.mock.calls.some(([url]) => String(url).includes("/payments/payment/download/")),
  ).toBe(true);
});
it("payment allocation changes during download prevent returning its bytes", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  let changed = false;
  mocks.fetch.mockImplementation(async (url: string, init: unknown) => {
    if (String(url).includes("/payments/payment/download/")) changed = true;
    if (String(url).includes("/payments/") && !String(url).includes("/download/"))
      return new Response(
        JSON.stringify({
          count: 1,
          next: null,
          results: [
            {
              id: "payment",
              contact: "contact",
              journal: "journal",
              invoice_payments: [{ invoice: changed ? "sibling" : "issued", amount: "20" }],
            },
          ],
        }),
      );
    return previous(url, init);
  });
  await expect(
    phase2Download("guardian", "org", "connection", "student", "payment", "payment"),
  ).rejects.toThrow("تغيرت صلاحية");
});
it("approved display scope exposes an existing branch-null invoice without rewriting its accounting branch", async () => {
  const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
  currentDoc = { ...document, branch: null, journal: "journal" };
  const previous = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name: string, args: unknown) =>
    name === "_wf_secret"
      ? {
          data: {
            ...secret,
            read_approval: { ...secret.read_approval, connection },
          },
          error: null,
        }
      : name === "_wf_document_scopes"
        ? {
            data: [
              {
                resource: "invoices",
                external_id: "issued",
                branch_id: "branch",
                state: "approved",
              },
            ],
            error: null,
          }
        : previous(name, args),
  );
  const r = await phase2Documents("guardian", "org", connection, "student");
  expect(r.invoices).toHaveLength(1);
  expect(r.invoices[0]).toMatchObject({
    id: "issued",
    branch: null,
    _display_branch: "branch",
    _display_source: "approved_display_scope",
  });
});
it("proposed-only scope never authorizes a branch-null invoice or its official download", async () => {
  const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
  currentDoc = { ...document, branch: null };
  const previous = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name: string, args: unknown) =>
    name === "_wf_secret"
      ? {
          data: {
            ...secret,
            read_approval: { ...secret.read_approval, connection },
          },
          error: null,
        }
      : name === "_wf_document_scopes"
        ? {
            data: [
              {
                resource: "invoices",
                external_id: "issued",
                branch_id: "branch",
                state: "proposed",
              },
            ],
            error: null,
          }
        : previous(name, args),
  );
  const r = await phase2Documents("guardian", "org", connection, "student");
  expect(r.invoices).toHaveLength(0);
  await expect(phase2Download("guardian", "org", connection, "student", "issued")).rejects.toThrow(
    "خارج نطاق",
  );
  expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes("/download/"))).toBe(false);
});

it("expands the authorized payment customer, account and journal without replacing a blank official number", async () => {
  const previous = mocks.fetch.getMockImplementation()!;
  const payment = {
    id: "payment",
    contact: "contact",
    journal: "journal",
    reference: "",
    invoice_payments: [{ invoice: "issued", amount: "500" }],
  };
  mocks.fetch.mockImplementation(async (url: string, init: unknown) => {
    if (String(url).includes("/payments/payment/"))
      return new Response(
        JSON.stringify({
          ...payment,
          contact: { id: "contact", name: "ناصر بدر" },
          paid_through_account: {
            id: "account",
            name_ar: "حساب التحصيل من وافق",
          },
          journal: { id: "journal" },
        }),
      );
    if (String(url).includes("/payments/"))
      return new Response(JSON.stringify({ count: 1, next: null, results: [payment] }));
    return previous(url, init);
  });
  const detail = await phase2DocumentDetail(
    "guardian",
    "org",
    "connection",
    "student",
    "payment",
    "payment",
  );
  expect(detail).toMatchObject({
    contact: { id: "contact", name: "ناصر بدر" },
    paid_through_account: { name_ar: "حساب التحصيل من وافق" },
    reference: "",
  });
  const call = mocks.fetch.mock.calls.find(([url]) => String(url).includes("/payments/payment/"))!;
  expect(new URL(String(call[0])).searchParams.get("expand")).toBe(
    "contact,paid_through_account,journal",
  );
});
