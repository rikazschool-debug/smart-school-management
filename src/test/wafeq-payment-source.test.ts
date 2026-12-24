import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { buildSourcePreview, type JsonRow } from "../lib/wafeq/financial";
import { provePaymentSource, preflightStudentPayment } from "../lib/wafeq/payment-proof";
import type { FinancialProvider } from "../lib/wafeq/worker";
import { dispatchFinancial, recoverFinancial } from "../lib/wafeq/worker";
const source: JsonRow = {
  id: "ordinary-collection",
  source_type: "sf_collections",
  school_id: "school",
  student_id: "student",
  date: "2026-12-14",
  amount: 150,
  method: "mada",
  status: "pending_accounting",
  outlet_id: "outlet",
  allocations: [
    {
      obligation_id: "obligation",
      school_id: "school",
      amount: 150,
      wafeq_id: "inv_other",
    },
  ],
};
const snapshot: JsonRow = {
  school_link: { approved: true },
  collection_outlet: {
    id: "outlet",
    school_id: "school",
    active: true,
    account_valid: true,
    account_id: "actual-account",
  },
  linked_student_customer: {
    status: "linked",
    student_id: "student",
    contact_id: "actual-contact",
  },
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
      category: "policy",
      key: "D10",
      approved: true,
      value: { remainder_mode: "advance" },
    },
  ],
};
const payload = (): JsonRow => buildSourcePreview(source, snapshot).payload;
let search: Mock<FinancialProvider["search"]>,
  retrieve: Mock<FinancialProvider["retrieve"]>,
  provider: FinancialProvider;
beforeEach(() => {
  search = vi.fn().mockResolvedValue({ complete: true, documents: [] });
  retrieve = vi.fn().mockResolvedValue({
    id: "inv_other",
    organization_id: "org",
    contact: "actual-contact",
    status: "SENT",
    journal: "jou_other",
    currency: "SAR",
    balance: 150,
  });
  provider = { mode: "isolated", search, retrieve, request: vi.fn() };
});
describe("ordinary source-based student payment", () => {
  it("uses an arbitrary actual payment/account/invoice rather than the old 250 IDs", async () => {
    const p = payload();
    expect(p).toMatchObject({
      amount: 150,
      contact: "actual-contact",
      paid_through_account: "actual-account",
    });
    expect(provePaymentSource(p, source, snapshot, []).contact).toBe("actual-contact");
    await preflightStudentPayment(provider, p, "org", "actual-contact");
    expect(retrieve).toHaveBeenCalledWith("invoice", "inv_other", "org");
    expect(provider.request).not.toHaveBeenCalled();
  });
  it.each(["cash", "mada", "card"])("%s requires no additional accountant approval", (method) => {
    expect(
      buildSourcePreview({ ...source, method, transfer_approved: false }, snapshot).blockers,
    ).toEqual([]);
  });
  it("requires accountant approval only for bank transfers", () => {
    expect(
      buildSourcePreview({ ...source, method: "bank", transfer_approved: false }, snapshot)
        .blockers,
    ).toContain("accountant_approval_required");
    expect(
      buildSourcePreview({ ...source, method: "bank", transfer_approved: true }, snapshot).blockers,
    ).not.toContain("accountant_approval_required");
  });
  it("retains approved bank matching safety", () => {
    expect(
      buildSourcePreview({ ...source, bank_linked: true, bank_approved: false }, snapshot).blockers,
    ).toContain("bank_matching_approval_required");
  });
  it.each(["amount", "date", "external_id", "paid_through_account", "contact"])(
    "rejects a changed %s",
    (key) => {
      expect(() =>
        provePaymentSource(
          { ...payload(), [key]: key === "amount" ? 250 : "changed" },
          source,
          snapshot,
          [],
        ),
      ).toThrow();
    },
  );
  it("uses only same-connection succeeded invoice dependency proof", () => {
    const s = {
      ...source,
      allocations: [
        {
          obligation_id: "obligation",
          school_id: "school",
          amount: 150,
          wafeq_id: null,
        },
      ],
    };
    expect(
      provePaymentSource(payload(), s, snapshot, [
        {
          source_type: "sf_obligations",
          source_id: "obligation",
          state: "succeeded",
          wafeq_id: "inv_other",
        },
      ]).contact,
    ).toBe("actual-contact");
    expect(() => provePaymentSource(payload(), s, snapshot, [])).toThrow(
      "payment_allocation_mismatch",
    );
  });
  it("does not depend on SQL allocation enumeration order", () => {
    const s = {
      ...source,
      amount: 250,
      allocations: [
        ...(source["allocations"] as JsonRow[]),
        {
          obligation_id: "second",
          school_id: "school",
          amount: 100,
          wafeq_id: "inv_second",
        },
      ],
    };
    const p = buildSourcePreview(s, snapshot).payload;
    p["invoice_payments"] = (p["invoice_payments"] as JsonRow[]).reverse();
    expect(() => provePaymentSource(p, s, snapshot, [])).not.toThrow();
  });
  it("refuses incomplete search and any same-reference receipt before any send", async () => {
    search.mockResolvedValueOnce({ complete: false, documents: [] });
    await expect(
      preflightStudentPayment(provider, payload(), "org", "actual-contact"),
    ).rejects.toThrow("complete_payment_search_required");
    search.mockResolvedValueOnce({
      complete: true,
      documents: [{ external_id: payload()["external_id"] }],
    });
    await expect(
      preflightStudentPayment(provider, payload(), "org", "actual-contact"),
    ).rejects.toThrow("existing_payment_requires_readonly_reconciliation");
    expect(provider.request).not.toHaveBeenCalled();
  });
  it("allows a different legitimate partial payment within remaining invoice balance", async () => {
    search.mockResolvedValue({
      complete: true,
      documents: [
        {
          external_id: "another-real-collection",
          invoice_payments: [{ invoice: "inv_other", amount: 50 }],
        },
      ],
    });
    await expect(
      preflightStudentPayment(provider, payload(), "org", "actual-contact"),
    ).resolves.toBeUndefined();
  });
  it.each([
    { status: "DRAFT" },
    { contact: "other-child" },
    { organization_id: "other-org" },
    { balance: 100 },
  ])("refuses wrong/unissued/overpaid invoice %j", async (change) => {
    retrieve.mockResolvedValue({
      ...(await retrieve("invoice", "inv_other", "org")),
      ...change,
    });
    await expect(
      preflightStudentPayment(provider, payload(), "org", "actual-contact"),
    ).rejects.toThrow();
    expect(provider.request).not.toHaveBeenCalled();
  });
  it("uses approved genuine advance and student contact without an invented invoice", async () => {
    const s = { ...source, allocations: [] };
    const p = buildSourcePreview(s, snapshot);
    expect(p.blockers).toEqual([]);
    expect(p.payload).toMatchObject({
      contact: "actual-contact",
      credit_notes: [{ amount: "150.00" }],
    });
    expect(p.payload).not.toHaveProperty("invoice_payments");
    provePaymentSource(p.payload, s, snapshot, []);
    await preflightStudentPayment(provider, p.payload, "org", "actual-contact");
    expect(retrieve).not.toHaveBeenCalled();
  });
  it("does not silently approve missing advance policy", () => {
    const s = { ...source, allocations: [] };
    expect(
      buildSourcePreview(s, {
        ...snapshot,
        mappings: (snapshot["mappings"] as JsonRow[]).filter((m) => m["key"] !== "D10"),
      }).blockers,
    ).toContain("advance_or_unallocated_policy_path");
  });
});
it("official payment completion and recovery require the actual journal before local confirmation", async () => {
  const request = {
    kind: "payment" as const,
    method: "POST" as const,
    payload: payload(),
    organization: "org",
    idempotencyKey: crypto.randomUUID(),
  };
  const p: FinancialProvider = {
    mode: "external",
    authorize: async () => true,
    request: async () => ({ status: 201, document: { id: "payment" } }),
    retrieve: async () => ({
      ...request.payload,
      id: "payment",
      organization_id: "org",
      _kind: "payment",
      journal: null,
    }),
    search: async () => ({
      complete: true,
      documents: [
        {
          ...request.payload,
          id: "payment",
          organization_id: "org",
          _kind: "payment",
          journal: null,
        },
      ],
    }),
  };
  expect((await dispatchFinancial(p, request)).outcome).toBe("unknown");
  expect((await recoverFinancial(p, request)).outcome).toBe("needs_review");
  p.retrieve = async () => ({
    ...request.payload,
    id: "payment",
    organization_id: "org",
    _kind: "payment",
    journal: "actual-journal",
  });
  expect((await dispatchFinancial(p, request)).outcome).toBe("succeeded");
});
