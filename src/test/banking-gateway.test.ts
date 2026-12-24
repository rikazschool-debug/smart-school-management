import { describe, expect, it } from "vitest";
import {
  createMockIban,
  ibanValid,
  maskIban,
  dedupeKey,
  validateTxn,
} from "@/lib/banking/normalize";
import { adapterFor, MockBankAdapter } from "@/lib/banking/adapters";
import type { NormalizedTxn } from "@/lib/banking/types";

const base: NormalizedTxn = {
  source: "mock",
  direction: "in",
  amount: "10000.00",
  currency: "SAR",
  raw: {},
};
describe("banking gateway contracts", () => {
  it("accepts a valid Saudi IBAN and refuses a wrong checksum or length", () => {
    expect(ibanValid("SA39 9900 0000 0000 0000 9000")).toBe(true);
    expect(ibanValid("SA0099000000000000009999")).toBe(false);
    expect(ibanValid("SA399900000000000000900")).toBe(false);
  });
  it("generates a valid Saudi-format identifier for MOCK accounts", () => {
    const iban = createMockIban();
    expect(iban).toMatch(/^SA\d{22}$/);
    expect(ibanValid(iban)).toBe(true);
  });
  it("masks IBANs", () =>
    expect(maskIban("SA3999000000000000009000")).toBe("SA39****************9000"));
  it("identity is the bank id or reference, never amount/date/payer", () => {
    expect(dedupeKey("a", { ...base, bankTxnId: "TX-1" })).toBe("a:id:TX-1");
    expect(dedupeKey("a", { ...base, bankRef: "R" })).toBe("a:in:ref:R");
    expect(dedupeKey("a", { ...base, valueDate: "2026-12-09", payerName: "x" })).toBeNull();
  });
  it("refuses float-like or non-positive amounts and reversals without an original", () => {
    expect(() => validateTxn({ ...base, amount: "1.005" })).toThrow();
    expect(() => validateTxn({ ...base, amount: "0" })).toThrow();
    expect(() => validateTxn({ ...base, direction: "reversal" })).toThrow();
  });
  it("real bank adapters refuse until official specs exist; mock returns its own data only", async () => {
    await expect(
      adapterFor("SNB").fetchTransactions({
        accountRef: "x",
        from: "2026-12-01",
        to: "2026-12-31",
      }),
    ).rejects.toMatchObject({ code: "not_configured" });
    await expect(
      adapterFor("RJHI").fetchTransactions({
        accountRef: "x",
        from: "2026-12-01",
        to: "2026-12-31",
      }),
    ).rejects.toMatchObject({ code: "not_configured" });
    const r = await new MockBankAdapter([
      { ...base, bankTxnId: "1", valueDate: "2026-12-09" },
      { ...base, bankTxnId: "2", valueDate: "2027-01-01" },
    ]).fetchTransactions({
      accountRef: "x",
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(r.txns.map((t) => t.bankTxnId)).toEqual(["1"]);
  });
});
