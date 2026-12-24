import { describe, expect, it } from "vitest";
import {
  allocationSummary,
  allowlistClaimPayload,
  claimDecimal,
  claimMinor,
  safeSpreadsheetCell,
  validateClaimPayload,
  type ClaimPayload,
} from "@/lib/banking/claims-model";

const payload = (): ClaimPayload => ({
  account_id: "a",
  request_key: crypto.randomUUID(),
  amount: "10000.00",
  transfer_date: "2026-12-09",
  remainder_kind: "unassigned",
  allocations: [
    { student_id: "s1", kind: "tuition", amount: "5000.00" },
    { student_id: "s2", kind: "transport", amount: "3000.00" },
    { student_id: "s3", kind: "previous", amount: "2000.00" },
  ],
});
describe("phase 05 proposed transfer allocation", () => {
  it("keeps exact halalas without floating point", () =>
    expect(claimDecimal(claimMinor("10000.01"))).toBe("10000.01"));
  it("accepts numeric PostgREST values at the UI boundary", () =>
    expect(claimDecimal(claimMinor(125.75))).toBe("125.75"));
  it("accepts one transfer for several children", () =>
    expect(allocationSummary("10000.00", payload().allocations).students).toBe(3));
  it("rejects exceeding the transfer by one halala", () =>
    expect(() =>
      allocationSummary("10000.00", [{ student_id: "s", kind: "tuition", amount: "10000.01" }]),
    ).toThrow("يتجاوز"));
  it("rejects more than two decimal places", () => expect(() => claimMinor("1.001")).toThrow());
  it("rejects zero and negative allocations", () => {
    expect(() =>
      allocationSummary("10.00", [{ student_id: "s", kind: "tuition", amount: "0" }]),
    ).toThrow();
    expect(() =>
      allocationSummary("10.00", [{ student_id: "s", kind: "tuition", amount: "-1" }]),
    ).toThrow();
  });
  it("reports an unallocated amount without creating credit", () =>
    expect(
      allocationSummary("100.00", [{ student_id: "s", kind: "tuition", amount: "60.00" }])
        .remaining,
    ).toBe(4000n));
  it("requires a selected child for proposed residual credit", () => {
    const p = payload();
    p.allocations = [{ student_id: "s1", kind: "tuition", amount: "9000.00" }];
    p.remainder_kind = "credit_proposed";
    expect(() => validateClaimPayload(p, "2026-12-09")).toThrow("حدد الطالب");
  });
  it("accepts proposed residual credit for a selected child", () => {
    const p = payload();
    p.allocations = [{ student_id: "s1", kind: "tuition", amount: "9000.00" }];
    p.remainder_kind = "credit_proposed";
    p.remainder_student_id = "s1";
    expect(validateClaimPayload(p, "2026-12-09").remaining).toBe(100000n);
  });
  it("rejects a future transfer date", () => {
    const p = payload();
    p.transfer_date = "2026-12-10";
    expect(() => validateClaimPayload(p, "2026-12-09")).toThrow("المستقبل");
  });
  it("preserves long references and leading zeros", () => {
    const p = payload();
    p.claimed_ref = "000123456789012345678901234567890";
    expect(validateClaimPayload(p, "2026-12-09").total).toBe(1000000n);
    expect(p.claimed_ref).toBe("000123456789012345678901234567890");
  });
  it("accepts two different transfers with the same amount and date", () => {
    const a = payload(),
      b = payload();
    expect(validateClaimPayload(a, "2026-12-09").total).toBe(
      validateClaimPayload(b, "2026-12-09").total,
    );
    expect(a.request_key).not.toBe(b.request_key);
  });
  it("requires at least one child", () => {
    const p = payload();
    p.allocations = [];
    expect(() => validateClaimPayload(p, "2026-12-09")).toThrow("ابنًا");
  });
});
describe("claim draft input allowlist", () => {
  it("drops unrecognized top-level and allocation fields", () => {
    const clean = allowlistClaimPayload({
      ...payload(),
      is_admin: true,
      protected_state: "approved",
      allocations: [
        {
          student_id: "s1",
          kind: "tuition",
          amount: "5000.00",
          student_ids: ["other"],
          approved: true,
        },
      ],
    });
    expect(clean).not.toHaveProperty("is_admin");
    expect(clean).not.toHaveProperty("protected_state");
    expect(clean["allocations"]).toEqual([
      { student_id: "s1", kind: "tuition", amount: "5000.00" },
    ]);
  });
  it("keeps the completion revision but no object-valued field", () => {
    const clean = allowlistClaimPayload({
      ...payload(),
      claim_id: "c1",
      base_revision: 3,
      guardian_note: { injected: true },
    });
    expect(clean["claim_id"]).toBe("c1");
    expect(clean["base_revision"]).toBe(3);
    expect(clean).not.toHaveProperty("guardian_note");
  });
});
describe("claim export safety", () => {
  it.each(["=1+1", "+SUM(A1:A2)", "-10+2", "@cmd", "\t=1+1"])("neutralizes formula %s", (value) =>
    expect(safeSpreadsheetCell(value)).toBe("'" + value),
  );
  it("keeps ordinary Arabic and numeric cells", () => {
    expect(safeSpreadsheetCell("حوالة بنكية")).toBe("حوالة بنكية");
    expect(safeSpreadsheetCell(100.5)).toBe(100.5);
  });
});
