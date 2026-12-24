// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  access: vi.fn(),
  read: vi.fn(),
  students: vi.fn(),
  lookup: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/lib/wafeq-phase2.server", () => ({
  phase2Access: mocks.access,
  phase2Read: mocks.read,
  phase2Students: mocks.students,
  phase2Lookup: mocks.lookup,
}));
vi.mock("@/lib/wafeq.server", () => ({
  WAFEQ_WRITE_TEST_CONNECTIONS: new Set(["connection"]),
  approvedRead: () => ({ id: "approval" }),
}));
import { executePhase2Contact, contactWriteAuthority } from "@/lib/wafeq-phase2-contact.server";
import {
  PHASE2_ACADEMIC_YEAR_FIELD,
  PHASE2_CONTACT_FIELD_SPECS,
  studentContactPayload,
  studentContactPlan,
} from "@/lib/wafeq-phase2";
const student = {
  id: "student",
  student_number: "000158",
  rikaz_number: "0002",
  name: "Synthetic student",
  national_id: "1000000001",
  address: "Synthetic address",
  guardian_name: "Synthetic guardian",
  guardian_national_id: "1000000002",
  phone: "0500000000",
  guardians: [{ name: "Synthetic guardian" }],
};
const fields = [...PHASE2_CONTACT_FIELD_SPECS, PHASE2_ACADEMIC_YEAR_FIELD].map((spec) => ({
  id: spec.key === "student_number" ? "cf_student" : `cf_${spec.applyTo.toLowerCase()}_${spec.key}`,
  name: spec.name,
  name_ar: spec.label,
  apply_to: [spec.applyTo],
  config: { field_type: "TEXT" },
  is_active: true,
  is_line_item_field: false,
}));
const field = fields.find((item) => item.id === "cf_student")!;
const secret = {
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "provider",
  auth_method: "oauth",
  scopes: ["contacts.write"],
  access_token: "synthetic-token",
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.access.mockResolvedValue(secret);
  mocks.students.mockResolvedValue({ total: 1, students: [student] });
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields" ? fields : [],
  );
  mocks.lookup.mockResolvedValue({
    state: "ready",
    contactId: "contact",
    saved: true,
  });
  mocks.rpc.mockResolvedValue({
    data: { id: "run", dispatch: true },
    error: null,
  });
  const query = {
    eq: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: async () => ({ data: null, error: null }),
  };
  mocks.from.mockReturnValue({ select: () => query });
  mocks.fetch.mockResolvedValue(new Response("{}", { status: 201 }));
});
it("explicit authorized creation sends identical leading-zero references then saves only verified readback", async () => {
  expect(await executePhase2Contact("owner", "org", "connection", "student", true)).toMatchObject({
    contactId: "contact",
    saved: true,
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  const [url, request] = mocks.fetch.mock.calls[0]!;
  expect(url).toBe("https://api.wafeq.com/v1/contacts/");
  expect(request.method).toBe("POST");
  expect(request.headers.get("Authorization")).toBeTruthy();
  expect(request.headers.get("X-Wafeq-Idempotency-Key")).toBe("run");
  expect(JSON.parse(request.body)).toMatchObject({
    code: "000158",
    external_id: "000158",
    custom_fields: { cf_student: "000158" },
  });
  expect(mocks.lookup).toHaveBeenCalledWith("owner", "org", "connection", "student", true);
});
it("missing address is not required for contact linking, and absent confirmation sends nothing", async () => {
  await expect(
    executePhase2Contact("owner", "org", "connection", "student", false),
  ).rejects.toThrow("تأكيد");
  mocks.students.mockResolvedValue({
    total: 1,
    students: [{ ...student, address: "" }],
  });
  await executePhase2Contact("owner", "org", "connection", "student", true);
  const [, request] = mocks.fetch.mock.calls[0]!;
  expect(JSON.parse(request.body)).not.toHaveProperty("address");
});
it("read consent never substitutes for contacts.write or an allowed test connection", () => {
  expect(() =>
    contactWriteAuthority({ ...secret, scopes: ["contacts.read"] }, "connection"),
  ).toThrow("تصريح");
  expect(() => contactWriteAuthority(secret, "other")).toThrow("غير مصرح");
});
it("another academic record with the same national ID or duplicate provider identities prevents creation", async () => {
  mocks.students.mockResolvedValue({
    total: 2,
    students: [student, { ...student, id: "other" }],
  });
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "مشتركة",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("legacy repair preserves other custom fields and never changes national identity or existing nonempty external reference", async () => {
  mocks.lookup.mockResolvedValue({
    state: "ready",
    contactId: "legacy",
    saved: true,
  });
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields"
      ? fields
      : [
          {
            id: "legacy",
            company_identification: [{ type: "NAT", value: student.national_id }],
            custom_fields: { cf_other: "preserved" },
            external_id: "",
          },
        ],
  );
  await executePhase2Contact("owner", "org", "connection", "student", true);
  const [url, request] = mocks.fetch.mock.calls[0]!;
  expect(url).toContain("/contacts/legacy/");
  expect(request.method).toBe("PATCH");
  expect(JSON.parse(request.body)).toMatchObject({
    code: "000158",
    external_id: "000158",
    is_customer: true,
    custom_fields: {
      cf_other: "preserved",
      cf_student: "000158",
      cf_contacts_rikaz_number: "0002",
      cf_contacts_guardian_name: "Synthetic guardian",
    },
  });
});
it("an exact existing external reference may fill only a missing custom reference, never replace a different one", () => {
  const legacy = {
    id: "legacy",
    is_customer: true,
    code: "000158",
    external_id: "000158",
    company_identification: [{ type: "NAT", value: student.national_id }],
    custom_fields: { cf_other: "preserved" },
  };
  expect(studentContactPlan(student, [legacy], true, field)).toMatchObject({
    action: "repair",
    contactId: "legacy",
    payload: {
      code: "000158",
      external_id: "000158",
      custom_fields: { cf_other: "preserved", cf_student: "000158" },
    },
  });
  expect(
    studentContactPlan(
      student,
      [{ ...legacy, custom_fields: { cf_student: "other" } }],
      true,
      field,
    ).action,
  ).toBe("blocked");
});
it("a durable prior claim or network uncertainty never repeats a POST", async () => {
  mocks.rpc.mockImplementation(async (name) => ({
    data: name === "_wf_p2_contact_claim" ? { id: "run", dispatch: false, state: "unknown" } : {},
    error: null,
  }));
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "محاولة سابقة",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({
    data: { id: "run", dispatch: true },
    error: null,
  });
  mocks.fetch.mockRejectedValue(new Error("network timeout"));
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "network timeout",
  );
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "_wf_p2_contact_finish",
    expect.objectContaining({ _state: "unknown" }),
  );
});
it("changed student data after claiming prevents transport and leaves a non-reclaimable record", async () => {
  mocks.students
    .mockResolvedValueOnce({ total: 1, students: [student] })
    .mockResolvedValueOnce({ total: 1, students: [student] })
    .mockResolvedValueOnce({
      total: 1,
      students: [{ ...student, address: "Changed address" }],
    });
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "تغيرت بيانات",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("already existing exact dual references recover by read/link only, without another write", async () => {
  const contact = {
    id: "contact",
    ...studentContactPayload(student, field, fields),
  };
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields" ? fields : [contact],
  );
  await executePhase2Contact("owner", "org", "connection", "student", true);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.lookup).toHaveBeenCalledWith("owner", "org", "connection", "student", true);
});
it("capacity-limited fields are deferred without any field writes and update the same contact", async () => {
  const available = fields.filter(
    (item) =>
      [
        "student_number",
        "rikaz_number",
        "guardian_name",
        "guardian_national_id",
        "school",
        "academic_year",
        "stage",
      ].some((key) => item.id === `cf_contacts_${key}`) || item.id === "cf_student",
  );
  const current = {
    id: "contact",
    ...studentContactPayload(student, field, [field]),
    custom_fields: { cf_student: "000158", cf_other: "preserved" },
  };
  mocks.students.mockResolvedValue({
    total: 1,
    students: [{ ...student, previous: "contact" }],
  });
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields" ? available : [current],
  );
  const result = await executePhase2Contact("owner", "org", "connection", "student", true);
  expect(result.deferredFields).toContain("الصف");
  expect(result.syncedFields).toContain("رقم ركاز");
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  const [url, request] = mocks.fetch.mock.calls[0]!;
  expect(url).toBe("https://api.wafeq.com/v1/contacts/contact/");
  expect(request.method).toBe("PATCH");
  expect(JSON.parse(request.body).custom_fields).toMatchObject({
    cf_student: "000158",
    cf_other: "preserved",
    cf_contacts_rikaz_number: "0002",
    cf_contacts_guardian_name: "Synthetic guardian",
  });
  expect(JSON.parse(request.body).custom_fields).not.toHaveProperty("cf_contacts_grade");
});
it("missing SALES year never blocks existing CONTACTS fields or creates a definition", async () => {
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields" ? fields.filter((item) => item.apply_to[0] === "CONTACTS") : [],
  );
  await executePhase2Contact("owner", "org", "connection", "student", true);
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.fetch.mock.calls[0]![0]).toBe("https://api.wafeq.com/v1/contacts/");
});
it("missing canonical number or ambiguous definitions prevent every write", async () => {
  mocks.read.mockImplementation(async (_a, _o, _c, path) => (path === "custom-fields" ? [] : []));
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "رقم الطالب",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields" ? [field, field] : [],
  );
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "مكرر",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("a student number reserved in a different contact custom field blocks creation even without a matching identity", async () => {
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields"
      ? fields
      : [
          {
            id: "reserved",
            is_supplier: true,
            external_id: "foreign",
            custom_fields: { cf_student: "000158" },
          },
        ],
  );
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "حقل رقم الطالب",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalledWith("_wf_p2_contact_claim", expect.anything());
});
it("a custom reference reserved by another identity also blocks creation when external_id is empty", async () => {
  mocks.read.mockImplementation(async (_a, _o, _c, path) =>
    path === "custom-fields"
      ? fields
      : [
          {
            id: "reserved",
            external_id: "",
            custom_fields: { cf_student: "000158" },
            company_identification: [{ type: "NAT", value: "1000000003" }],
          },
        ],
  );
  await expect(executePhase2Contact("owner", "org", "connection", "student", true)).rejects.toThrow(
    "حقل رقم الطالب",
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
});
