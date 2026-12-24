import { beforeEach, expect, it, vi } from "vitest";
import {
  supplierMatch,
  studentContactPlan,
  studentContactPayload,
  studentMatchCategory,
  matchStudent,
  type P2Row,
} from "@/lib/wafeq-phase2";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  access: vi.fn(),
  preview: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc },
}));
vi.mock("@/lib/wafeq-phase2.server", () => ({
  phase2Access: mocks.access,
  phase2PreviewSource: mocks.preview,
  phase2Read: mocks.read,
  phase2Students: vi.fn(),
}));
import {
  simulateStudentContactPlan,
  phase2SimulateSupplier,
  savePhase2Simulation,
  readPhase2Simulation,
  phase2SimulateDraft,
} from "@/lib/wafeq-phase2-execution.server";
const student = {
  id: "student",
  student_number: "000158",
  name: "Synthetic student",
  national_id: "1000000001",
  address: "Synthetic address",
  guardian_name: "Synthetic guardian",
  guardian_national_id: "1000000002",
  phone: "0500000000",
};
const field = {
  id: "cf_student",
  name: "رقم الطالب",
  apply_to: ["CONTACTS"],
  config: { field_type: "TEXT" },
};
const legacy = {
  id: "contact",
  name: "Unchanged name",
  is_customer: true,
  external_id: "",
  company_identification: [{ type: "NAT", value: student.national_id }],
  custom_fields: { cf_other: "Preserve me" },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({
    wafeq_organization_id: "provider",
    revision: 1,
  });
  mocks.rpc.mockImplementation(async (name, args) => ({
    data:
      name === "_wf_p2_sim_save" ? { id: "saved", result: args._result, replayed: false } : null,
    error: null,
  }));
});
it("plans and simulates one new student contact with identical leading-zero references and verified recovery", async () => {
  expect(studentContactPlan(student, [], true, field).action).toBe("create");
  const r = await simulateStudentContactPlan(student, [], field);
  expect(r).toMatchObject({
    action: "create",
    dualReferenceVerified: true,
    recovered: true,
    noProviderWrites: true,
    noTrustedLinkSaved: true,
  });
  expect(r.payload).toMatchObject({
    code: "000158",
    external_id: "000158",
    custom_fields: { cf_student: "000158" },
  });
});
it("legacy repair preserves other custom fields and never edits identity or replaces a nonempty foreign reference", async () => {
  const plan = studentContactPlan(student, [legacy], true, field);
  expect(plan).toMatchObject({
    action: "repair",
    contactId: "contact",
    payload: {
      code: "000158",
      external_id: "000158",
      custom_fields: { cf_student: "000158", cf_other: "Preserve me" },
    },
  });
  expect(plan.payload).toHaveProperty("company_identification", [
    { type: "NAT", value: student.national_id },
  ]);
  expect(await simulateStudentContactPlan(student, [legacy], field)).toMatchObject({
    action: "repair",
    originalContactId: "contact",
    dualReferenceVerified: true,
    recovered: true,
  });
  for (const changed of [{ external_id: "other" }, { custom_fields: { cf_student: "other" } }])
    expect(studentContactPlan(student, [{ ...legacy, ...changed }], true, field).action).toBe(
      "blocked",
    );
});
it("failed enumeration, duplicate identity, missing identifiers and lost previous link never create or repair", async () => {
  expect(studentContactPlan(student, [], false, field).action).toBe("blocked");
  expect(studentContactPlan(student, [legacy, legacy], true, field).action).toBe("blocked");
  expect(studentContactPlan({ ...student, national_id: "" }, [], true, field).action).toBe(
    "blocked",
  );
  expect(studentContactPlan(student, [], true, field, "old").action).toBe("blocked");
  expect(studentContactPlan({ ...student, address: "" }, [], true, field).action).toBe("create");
  expect(studentMatchCategory(matchStudent({ ...student, address: "" }, [], true, field))).toBe(
    "missing",
  );
});
it("an already verified billing-code and dual-reference customer is reused only when its current values also match", async () => {
  const current = { ...studentContactPayload(student, field), id: "contact" };
  const r = await simulateStudentContactPlan(student, [current], field, "contact");
  expect(r).toMatchObject({
    action: "reuse",
    contactId: "contact",
    noTrustedLinkSaved: true,
  });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("supplier creation is independent, persists only an isolated result, and never requires student or guardian data", async () => {
  const r = await phase2SimulateSupplier("actor", "org", "connection", "Synthetic supplier");
  expect(r.outcome).toBe("succeeded");
  const call = mocks.rpc.mock.calls.find(([name]) => name === "_wf_p2_sim_save");
  expect(call?.[1]).toMatchObject({
    _student: null,
    _operation: "supplier.create",
    _request: { name: "Synthetic supplier", is_supplier: true },
    _result: {
      isolated: true,
      noProviderWrites: true,
      noTrustedLinkSaved: true,
    },
  });
});
it("saved simulations recheck authority and replay errors cannot trigger a provider resend", async () => {
  mocks.rpc.mockResolvedValue({
    error: { message: "simulation_replay_conflict" },
    data: null,
  });
  await expect(
    savePhase2Simulation(
      "actor",
      "org",
      "connection",
      "student",
      "source",
      "student.create",
      {},
      {},
    ),
  ).rejects.toThrow("لا تعِد الإرسال");
  expect(mocks.access).toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({
    data: { id: "saved", result: { isolated: true } },
    error: null,
  });
  expect(
    await readPhase2Simulation(
      "actor",
      "org",
      "connection",
      "student",
      "student",
      "student.create",
    ),
  ).toMatchObject({ id: "saved", isolated: true });
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "_wf_p2_sim_read",
    expect.objectContaining({ _student: "student", _source: "student" }),
  );
});
it("a blocked invoice cannot persist a synthetic draft or dispatch a real write", async () => {
  mocks.preview.mockResolvedValue({
    source: { id: "obligation", student_id: "student", approved_gross: "100" },
    payload: {
      contact: "contact",
      branch: "branch",
      currency: "SAR",
      tax_amount_type: "TAX_EXCLUSIVE",
      line_items: [{ quantity: 1, unit_amount: "100", tax_rate: "tax" }],
    },
    blockers: ["missing service"],
  });
  mocks.read.mockResolvedValue([{ id: "tax", rate: "0", tax_type: "SALES" }]);
  await expect(
    phase2SimulateDraft("actor", "org", "connection", {
      studentId: "student",
      obligationIds: ["obligation"],
      edits: [],
    }),
  ).rejects.toThrow("missing service");
  expect(mocks.rpc).not.toHaveBeenCalledWith("_wf_p2_sim_save", expect.anything());
});
it("a multi-line draft simulation is DRAFT only, uses source totals and saves one recoverable isolated document", async () => {
  mocks.preview.mockImplementation(async (_a, _o, _c, _s, id) => ({
    source: {
      id,
      school_id: "school",
      year_id: "year",
      term: 1,
      student_id: "student",
      approved_gross: "100",
    },
    payload: {
      contact: "contact",
      branch: "branch",
      currency: "SAR",
      invoice_date: "2026-12-15",
      invoice_due_date: "2026-12-31",
      invoice_number: "Synthetic",
      tax_amount_type: "TAX_EXCLUSIVE",
      line_items: [
        {
          description: "Synthetic line",
          quantity: 1,
          unit_amount: "100",
          tax_rate: "tax",
          item: "item",
        },
      ],
    },
    blockers: [],
  }));
  mocks.read.mockResolvedValue([{ id: "tax", rate: "0", tax_type: "SALES" }]);
  const result = await phase2SimulateDraft("actor", "org", "connection", {
    studentId: "student",
    obligationIds: ["one", "two"],
    edits: [],
  });
  expect(result).toMatchObject({ isolated: true, noProviderWrites: true });
  const call = mocks.rpc.mock.calls.find(([name]) => name === "_wf_p2_sim_save");
  expect(call?.[1]._request.status).toBe("DRAFT");
  expect(call?.[1]._request.line_items).toHaveLength(2);
  expect(call?.[1]._result).toMatchObject({
    outcome: "succeeded",
    recovered: true,
  });
});

it("service-specific native discounts need no document account and save one DRAFT with independent tax totals", async () => {
  mocks.preview.mockImplementation(async (_a, _o, _c, _s, id) => ({
    source: {
      id,
      school_id: "school",
      year_id: "year",
      term: 1,
      student_id: "student",
      approved_gross: id === "tuition" ? "100" : "200",
    },
    payload: {
      contact: "contact",
      branch: "branch",
      currency: "SAR",
      invoice_date: "2026-12-14",
      invoice_due_date: "2026-12-14",
      invoice_number: "Synthetic",
      tax_amount_type: "TAX_EXCLUSIVE",
      line_items: [
        {
          description: id,
          quantity: 1,
          unit_amount: id === "tuition" ? "100" : "200",
          tax_rate: id === "tuition" ? "edu" : "sales",
          item: "item",
          ...(id === "tuition" ? { tax_exemption_reason: "VATEX-SA-EDU" } : {}),
        },
      ],
    },
    blockers: [],
  }));
  mocks.read.mockResolvedValue([
    { id: "edu", rate: 0, tax_type: "SALES" },
    { id: "sales", rate: 15, tax_type: "SALES" },
  ]);
  const input = {
    studentId: "student",
    obligationIds: ["tuition", "transport"],
    edits: [
      {
        obligationId: "tuition",
        quantity: "1",
        unitAmount: "100",
        eligible: true,
        discount: { kind: "percent" as const, value: "10" },
      },
      {
        obligationId: "transport",
        quantity: "1",
        unitAmount: "200",
        eligible: true,
        discount: { kind: "fixed" as const, value: "20" },
      },
    ],
  };
  const result = await phase2SimulateDraft("actor", "org", "connection", input);
  expect(result).toMatchObject({ isolated: true, noProviderWrites: true });
  const call = mocks.rpc.mock.calls.find(([name]) => name === "_wf_p2_sim_save");
  expect(call?.[1]._request.status).toBe("DRAFT");
  expect(call?.[1]._request.line_items.map((line: P2Row) => line["discount"])).toEqual([10, 10]);
  expect(call?.[1]._request).not.toHaveProperty("discount_account");
});

it("supplier matching uses only the selected registry identity and refuses duplicates or changed previous contacts", () => {
  const supplier = { id: "registry", name: "Synthetic supplier", active: true },
    contact = {
      id: "contact",
      name: "Synthetic supplier",
      is_supplier: true,
      external_id: "rikaz:supplier:registry",
    };
  expect(supplierMatch(supplier, [contact])).toMatchObject({
    state: "ready",
    contactId: "contact",
  });
  expect(supplierMatch(supplier, [{ ...contact, external_id: "other" }]).state).toBe("missing");
  expect(supplierMatch(supplier, [contact, contact]).state).toBe("conflict");
  expect(supplierMatch(supplier, [contact], "prior").state).toBe("conflict");
  expect(supplierMatch(supplier, [], "prior").state).toBe("review");
});

it("simulation persistence cannot re-label old payloads after a connection or organization change", async () => {
  mocks.access.mockResolvedValue({
    wafeq_organization_id: "changed",
    revision: 2,
  });
  await expect(
    savePhase2Simulation(
      "actor",
      "org",
      "connection",
      "student",
      "source",
      "invoice.create",
      { status: "DRAFT" },
      {},
      undefined,
      { wafeq_organization_id: "provider", revision: 1 },
    ),
  ).rejects.toThrow("تغير الاتصال");
  expect(mocks.rpc).not.toHaveBeenCalled();
});
