import { describe, expect, it } from "vitest";
import { distributeCollection } from "@/lib/student-finance/allocation";
const dues = [
  { id: "books", kind: "extra:books", remaining: "300.00", carried: false },
  { id: "tuition", kind: "tuition", remaining: "1000.00", carried: false },
  { id: "transport", kind: "transport", remaining: "400.00", carried: false },
  { id: "late", kind: "tuition", remaining: "250.50", carried: true },
];
describe("payment amount distribution", () => {
  it("pays carried previous-year fees, then transport, then tuition, then other fees", () => {
    const r = distributeCollection("1000", dues);
    expect(r.rows.map((x) => [x.id, x.allocated, x.after])).toEqual([
      ["late", "250.50", "0.00"],
      ["transport", "400.00", "0.00"],
      ["tuition", "349.50", "650.50"],
      ["books", "0.00", "300.00"],
    ]);
    expect(r.excess).toBe("0.00");
    expect(r.canConfirm).toBe(true);
  });
  it("counts a carried fee once even when it is listed twice", () => {
    const r = distributeCollection("600", [...dues, dues[3]!]);
    expect(r.rows.filter((x) => x.id === "late")).toHaveLength(1);
    expect(r.rows.reduce((a, x) => a + Number(x.allocated), 0)).toBe(600);
  });
  it("shows the difference and refuses confirmation above the total due", () => {
    const r = distributeCollection("2000.00", dues);
    expect(r.excess).toBe("49.50");
    expect(r.canConfirm).toBe(false);
  });
  it("keeps halalas exact and rejects malformed amounts", () => {
    expect(distributeCollection("0.01", dues).rows[0]).toMatchObject({
      allocated: "0.01",
      after: "250.49",
    });
    expect(() => distributeCollection("10.005", dues)).toThrow();
    expect(distributeCollection("0", dues).canConfirm).toBe(false);
  });
  it("does not prioritize a current-year tuition fee as carried merely because it was due earlier", () => {
    const r = distributeCollection("400", [
      {
        id: "current-past-due",
        kind: "tuition",
        remaining: "900",
        carried: false,
      },
      dues[2]!,
    ]);
    expect(r.rows.map((x) => [x.id, x.allocated])).toEqual([
      ["transport", "400.00"],
      ["current-past-due", "0.00"],
    ]);
  });
});
describe("approved excess as student credit", () => {
  it("allocates 500 to the invoices and shows exactly 100 as credit for 600 received", () => {
    const r = distributeCollection(
      "600",
      [{ id: "tuition", kind: "tuition", remaining: "500.00", carried: false }],
      true,
    );
    expect(r).toMatchObject({
      received: "600.00",
      allocated: "500.00",
      excess: "100.00",
      canConfirm: true,
    });
    expect(r.rows).toEqual([
      expect.objectContaining({
        id: "tuition",
        allocated: "500.00",
        after: "0.00",
      }),
    ]);
  });
});
