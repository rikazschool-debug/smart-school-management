import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readReceiptIdentity } from "@/lib/wafeq-receipt-identity.server";
import { officialReceipt, receiptMoney, receiptSettlement } from "@/lib/wafeq/official-documents";
import { officialReceiptHtml } from "@/components/student-finance/wafeq-official-docs";
const payment = {
  id: "pay_1",
  payment_number: "SYS-CUS-PAY-10",
  date: "2026-12-21",
  amount: "500",
  currency: "SAR",
  journal: "jou",
  contact: { name: "عميل" },
  paid_through_account: { name_ar: "مدى" },
  invoice_payments: [],
};
function client(student: unknown, guardians: unknown[], guardianError: unknown = null) {
  const q = (data: unknown, error: unknown = null) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order"]) b[m] = vi.fn(() => b);
    b["maybeSingle"] = async () => ({ data, error });
    b["then"] = (resolve: (r: unknown) => unknown) =>
      Promise.resolve({ data, error }).then(resolve);
    return b;
  };
  return {
    from: vi.fn((table: string) =>
      table === "students" ? q(student) : q(guardians, guardianError),
    ),
  } as unknown as SupabaseClient<Database>;
}
const student = {
  full_name: "طالب اختبار",
  csmart_no: "0002",
  student_no: null,
  schools: { name: "مدارس الضاحية الأهلية للبنات" },
};
describe("receipt identity read as the caller", () => {
  it("keeps leading zeros and the single verified guardian, separate from the payer", async () => {
    const identity = await readReceiptIdentity(
      client(student, [
        {
          guardian_id: "g",
          guardians: { full_name: "ولي أمر اختبار", national_id: "1000000001" },
        },
      ]),
      "student",
    );
    expect(identity).toMatchObject({
      student: "طالب اختبار",
      studentNumber: "0002",
      guardianName: "ولي أمر اختبار",
      guardianId: "1000000001",
      missing: [],
    });
    const html = officialReceiptHtml(
      officialReceipt({ ...payment, rikaz_identity: identity }, []),
      { school: "", student: "", studentNumber: null },
    );
    for (const value of ["0002", "ولي أمر اختبار", "1000000001", "مؤكد في وافق", "500.00"])
      expect(html).toContain(value);
  });
  it("names the missing guardian fields and marks matching incomplete instead of choosing among several guardians or a denied read", async () => {
    for (const c of [
      client(student, [
        { guardians: { full_name: "أ", national_id: "1" } },
        { guardians: { full_name: "ب", national_id: "2" } },
      ]),
      client(student, [], { message: "denied" }),
      client(student, []),
    ]) {
      const identity = await readReceiptIdentity(c, "student");
      expect(identity.guardianName).toBeNull();
      expect(identity.missing).toEqual(["guardianName", "guardianId"]);
      expect(identity.guardianNotice).toBeTruthy();
      const model = officialReceipt({ ...payment, rikaz_identity: identity }, []);
      expect(model.missing).toEqual(["guardianName", "guardianId"]);
      expect(
        officialReceiptHtml(model, {
          school: "",
          student: "",
          studentNumber: null,
        }),
      ).toContain("مطابقة السند غير مكتملة");
    }
  });
});
describe("one money format and the credit line", () => {
  it("shows 500 and 500.00 identically without rounding halalas", () => {
    expect([
      receiptMoney("500"),
      receiptMoney("500.00"),
      receiptMoney(500),
      receiptMoney("500.05"),
      receiptMoney("0.1"),
    ]).toEqual(["500.00", "500.00", "500.00", "500.05", "0.10"]);
    expect([receiptMoney("500.005"), receiptMoney(null), receiptMoney("abc")]).toEqual([
      null,
      null,
      null,
    ]);
  });
  it("accepts 600 = 500 fees + 100 credit only when Wafeq carries the same credit", () => {
    const paid = {
        id: "p",
        amount: "600.00",
        credit_notes: [{ amount: "100.00" }],
      },
      collection = {
        wafeq_id: "p",
        accounting_confirmed: true,
        amount: "600.00",
        status: "pending_accounting",
        payload: { credit_amount: "100.00" },
      };
    const snapshot = {
      allocations: [{ kind: "tuition", year: "2027/2028", amount: "500.00" }],
    };
    expect(receiptSettlement(paid, collection, snapshot)?.lines).toEqual([
      { description: "رسوم دراسية — 2027/2028", amount: "500.00" },
      {
        description: "رصيد دائن للطالب — مبلغ زائد عن المخصص للفواتير",
        amount: "100.00",
      },
    ]);
    expect(receiptSettlement({ ...paid, credit_notes: [] }, collection, snapshot)).toBeNull();
    expect(
      receiptSettlement({ ...paid, credit_notes: [{ amount: "50.00" }] }, collection, snapshot),
    ).toBeNull();
  });
});
