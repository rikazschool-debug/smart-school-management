import { beforeEach, expect, it, vi } from "vitest";
import {
  phase2CalendarTerms,
  phase2Term,
  phase2TermField,
  studentContactPayload,
  studentNumberField,
  type P2Row,
} from "@/lib/wafeq-phase2";
import { additionalWorkbookItems } from "@/lib/wafeq-phase2-workbook";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), fetch: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc },
}));
import { phase2Catalog } from "@/lib/wafeq-phase2.server";
// Non-private definitions returned by the approved official GET on Dec15; not guessed IDs.
const number: P2Row = {
  id: "cf_hcPjTfApF8cp7TVxyhBjvo",
  name_ar: "رقم الطالب",
  apply_to: ["CONTACTS"],
  is_active: true,
  is_line_item_field: false,
  config: { field_type: "TEXT", metadata: {} },
};
const term: P2Row = {
  id: "cf_MEFdt7JtVpYjA5DFdGLosB",
  name_ar: "الفصل الدراسي",
  apply_to: ["SALES"],
  is_active: true,
  is_line_item_field: false,
  config: {
    field_type: "SELECT",
    metadata: {
      choices: [
        { value: "jcns9", label: "الأول" },
        { value: "c8ktr", label: "الثاني" },
        { value: "8glzm", label: "الثالث" },
      ],
    },
  },
};
const secret = {
  org_id: "org",
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "org_jCBmR86vFM3esU",
  auth_method: "api_key",
  api_key: "synthetic",
  read_approval: {
    id: "approval",
    connection: "connection",
    revision: 1,
    organization: "org_jCBmR86vFM3esU",
    resources: ["customers", "items"],
    duration: "until_revoked",
    expiresAt: null,
    origin: "https://rikaz.test",
  },
};
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.rpc.mockReset();
  mocks.fetch.mockReset();
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "_wf_secret" ? secret : name === "_wf_owner" ? true : null,
    error: null,
  }));
  mocks.fetch.mockImplementation(
    async (url: string) =>
      new Response(
        JSON.stringify({
          count: url.includes("/custom-fields/") ? 2 : 0,
          next: null,
          results: url.includes("/custom-fields/") ? [number, term] : [],
        }),
      ),
  );
});
it("uses the actual contact field and preserves000158 identically in code, external_id and custom_fields", () => {
  const payload = studentContactPayload(
    {
      student_number: "000158",
      name: "طالب اختباري",
      national_id: "1000000001",
      address: "عنوان اختباري",
      guardian_name: "ولي أمر اختباري",
      guardian_national_id: "1000000002",
      phone: "0500000000",
    },
    studentNumberField([number])!,
  );
  expect(payload["code"]).toBe("000158");
  expect(payload["external_id"]).toBe("000158");
  expect(payload["custom_fields"]).toEqual({
    cf_hcPjTfApF8cp7TVxyhBjvo: "000158",
  });
  expect(studentNumberField([{ ...number, config: { field_type: "LONG_TEXT" } }])).toBeUndefined();
});
it("maps the actual generated term choices without enabling the third term from its mere existence", () => {
  const field = phase2TermField([term]);
  expect(phase2Term(field, 1, [1, 2])).toEqual({
    cf_MEFdt7JtVpYjA5DFdGLosB: "jcns9",
  });
  expect(phase2Term(field, 2, [1, 2])).toEqual({
    cf_MEFdt7JtVpYjA5DFdGLosB: "c8ktr",
  });
  expect(phase2Term(field, 3, [1, 2])).toBeUndefined();
  expect(phase2Term(field, 3, [1, 2, 3])).toEqual({
    cf_MEFdt7JtVpYjA5DFdGLosB: "8glzm",
  });
});
it("unavailable calendar terms do not renumber later terms or implicitly enable a missing first term", () => {
  const enabled = phase2CalendarTerms([
    { available: false },
    { available: true },
    { available: false },
  ]);
  expect(enabled).toEqual([2]);
  expect(phase2Term(term, 1, enabled)).toBeUndefined();
  expect(phase2Term(term, 2, enabled)).toEqual({
    cf_MEFdt7JtVpYjA5DFdGLosB: "c8ktr",
  });
  expect(phase2CalendarTerms([])).toEqual([]);
  expect(
    phase2CalendarTerms([
      { available: true },
      { available: true },
      { available: true },
      { available: true },
    ]),
  ).toEqual([1, 2, 3]);
});
it("catalog reports actual field readiness only after complete fenced GETs and never writes to Wafeq", async () => {
  expect(await phase2Catalog("owner", "org", "connection")).toMatchObject({
    studentFieldReady: true,
    studentFieldId: number["id"],
    termFieldReady: true,
    termFieldId: term["id"],
    academicYearFieldReady: false,
    academicYearFieldReason: expect.stringContaining("مؤجل"),
    noProviderWrites: true,
  });
  expect(mocks.fetch.mock.calls).toHaveLength(2);
  expect(mocks.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
});
it("missing or duplicate current term definitions cannot report field readiness", async () => {
  mocks.fetch.mockImplementation(
    async (url: string) =>
      new Response(
        JSON.stringify({
          count: url.includes("/custom-fields/") ? 3 : 0,
          next: null,
          results: url.includes("/custom-fields/") ? [number, term, term] : [],
        }),
      ),
  );
  expect(await phase2Catalog("owner", "org", "connection")).toMatchObject({
    termFieldReady: false,
    termFieldId: null,
  });
});
it("both courses retain approved account 417 and 15% VAT but stay unusable without an actual Rikaz fee source, and legacy transport remains disabled", () => {
  const rows = additionalWorkbookItems([{ sku: "DHB-TRN-FAR", is_active: true }]);
  expect(
    rows
      .filter((r) => r.active)
      .every(
        (r) =>
          !r.usable &&
          r.revenue_account === "417" &&
          r.vat_percent === 15 &&
          r.reason.includes("غير موجود"),
      ),
  ).toBe(true);
  expect(
    rows.filter((r) => !r.active).every((r) => !r.usable && r.reason.includes("يبقى خارج التفعيل")),
  ).toBe(true);
  expect(rows.find((r) => r.sku === "DHB-TRN-FAR")?.state).toBe("conflict");
});
