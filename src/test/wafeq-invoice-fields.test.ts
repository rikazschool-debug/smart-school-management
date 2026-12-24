import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
const secret = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, from },
}));
vi.mock("../lib/wafeq.server", () => ({ wafeqSecret: secret }));
import { correctApprovedInvoiceFields } from "../lib/wafeq-invoice-fields.server";
const id = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const fields = {
  "اسم ولي الأمر": "Test guardian",
  "رقم هوية ولي الأمر": "1999999990",
};
const request = {
  external_id: "rikaz:existing",
  status: "DRAFT",
  currency: "SAR",
  invoice_number: "RZ-existing",
  contact: "student",
  branch: "girls",
  tax_amount_type: "TAX_INCLUSIVE",
  line_items: [{ account: "revenue", quantity: 1, unit_amount: 250, tax_rate: "tax15" }],
  custom_fields: fields,
};
let document: Record<string, unknown>,
  definitions: Record<string, unknown>[],
  writes: { url: string; method: string; body: Record<string, unknown> }[],
  persist: boolean;
function field(name_ar: string, name: string, id: string) {
  return {
    id,
    name_ar,
    name,
    is_active: true,
    is_line_item_field: false,
    apply_to: ["SALES"],
    config: { field_type: "TEXT" },
  };
}
const transport: typeof fetch = async (input, init) => {
  const url = String(input),
    method = init?.method ?? "GET";
  if (method !== "GET") {
    const body = JSON.parse(String(init?.body));
    writes.push({ url, method, body });
    if (url.includes("/custom-fields/")) {
      const f = {
        ...body,
        id: body.name === "Guardian name" ? "cf_name" : "cf_id",
      };
      definitions.push(f);
      return Response.json(f, { status: 201 });
    }
    if (method === "PATCH" && url.endsWith("/invoices/inv_existing/")) {
      if (persist) document = { ...document, custom_fields: body.custom_fields };
      return Response.json(document);
    }
    throw Error("unexpected_write");
  }
  if (url.includes("/custom-fields/")) return Response.json({ results: definitions, next: null });
  if (url.endsWith("/invoices/inv_existing/")) return Response.json(document);
  if (url.includes("/invoices/?")) return Response.json({ results: [document], next: null });
  throw Error("unexpected_read");
};
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  rpc.mockReset();
  from.mockReset();
  secret.mockReset();
  writes = [];
  persist = true;
  definitions = [
    field("اسم ولي الأمر", "Guardian name", "cf_name"),
    field("رقم هوية ولي الأمر", "Guardian national ID", "cf_id"),
  ];
  document = {
    ...request,
    id: "inv_existing",
    amount: 250,
    tax_amount: 32.61,
    balance: 250,
    journal: null,
    custom_fields: {},
  };
  rpc.mockImplementation(async (name: string) => ({
    data:
      name === "_wf_invoice_fields_claim"
        ? {
            request,
            document_id: "inv_existing",
            organization: "org_demo",
            revision: 1,
            fence: 2,
          }
        : name === "_wf_invoice_fields_authorize"
          ? true
          : null,
    error: null,
  }));
  secret.mockResolvedValue({ auth_method: "oauth", access_token: "test-only" });
  from.mockReturnValue({
    select: () => ({
      eq: () => ({
        single: async () => ({
          data: {
            revision: 1,
            status: "connected",
            environment: "demo",
            financial_posting_enabled: false,
            wafeq_organization_id: "org_demo",
          },
          error: null,
        }),
      }),
    }),
  });
});
describe("approved existing invoice guardian-field correction", () => {
  it("only patches custom fields on the existing draft and saves verified result without paying or posting", async () => {
    const result = await correctApprovedInvoiceFields("owner", "org", connection, id, transport);
    expect(result).toMatchObject({
      documentId: "inv_existing",
      status: "DRAFT",
      amount: 250,
      tax: 32.61,
      balance: 250,
      paymentSent: false,
      invoicePosted: false,
      generalPostingEnabled: false,
    });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      method: "PATCH",
      body: {
        custom_fields: { cf_name: "Test guardian", cf_id: "1999999990" },
      },
    });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_invoice_fields_finish",
      expect.objectContaining({
        _id: id,
        _fields: { "اسم ولي الأمر": "cf_name", "رقم هوية ولي الأمر": "cf_id" },
      }),
    );
  });
  it("defers missing SALES definitions without any field or invoice writes", async () => {
    definitions = [];
    await expect(
      correctApprovedInvoiceFields("owner", "org", connection, id, transport),
    ).rejects.toThrow("sales_fields_deferred_existing_definitions_only");
    expect(writes).toEqual([]);
    expect(rpc).not.toHaveBeenCalledWith("_wf_invoice_fields_finish", expect.anything());
  });
  it("reuses existing definitions and already saved values without another provider write", async () => {
    document["custom_fields"] = {
      cf_name: "Test guardian",
      cf_id: "1999999990",
    };
    const result = await correctApprovedInvoiceFields("owner", "org", connection, id, transport);
    expect(result.changed).toBe(false);
    expect(writes).toEqual([]);
  });
  it("rejects another operation before credentials or requests", async () => {
    await expect(
      correctApprovedInvoiceFields("owner", "org", connection, "payment-id", transport),
    ).rejects.toThrow("approved_invoice_scope_required");
    expect(secret).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });
  it("rejects a refused owner claim before credentials or provider requests", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(
      correctApprovedInvoiceFields("accountant", "org", connection, id, transport),
    ).rejects.toThrow();
    expect(secret).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });
  it("does not mark success when the provider still drops corrected values", async () => {
    persist = false;
    await expect(
      correctApprovedInvoiceFields("owner", "org", connection, id, transport),
    ).rejects.toThrow("corrected_fields_readback_not_proven");
    expect(rpc.mock.calls.some(([name]) => name === "_wf_invoice_fields_finish")).toBe(false);
  });
  it("refuses duplicate definitions without patching", async () => {
    definitions.push(field("اسم ولي الأمر", "Guardian name", "cf_duplicate"));
    await expect(
      correctApprovedInvoiceFields("owner", "org", connection, id, transport),
    ).rejects.toThrow("ambiguous_field_definition");
    expect(writes).toEqual([]);
  });
  it("refuses changed invoice amount before defining fields or patching", async () => {
    document["amount"] = 251;
    await expect(
      correctApprovedInvoiceFields("owner", "org", connection, id, transport),
    ).rejects.toThrow("existing_draft_changed");
    expect(writes).toEqual([]);
  });
});
