import { describe, expect, it } from "vitest";
import { classify, weightsValid, label, CLASS_LABELS } from "@/lib/banking/matching-model";
describe("bank matching model", () => {
  it("classifies by the approved bands 90/70/40", () => {
    expect(classify(100)).toBe("strong");
    expect(classify(90)).toBe("strong");
    expect(classify(89)).toBe("possible");
    expect(classify(70)).toBe("possible");
    expect(classify(69)).toBe("weak");
    expect(classify(40)).toBe("weak");
    expect(classify(39)).toBe("none");
  });
  it("default weights 45/20/15/10/5/5 total 100 and other totals are refused", () => {
    expect(
      weightsValid({
        w_ref: 45,
        w_amount: 20,
        w_payer: 15,
        w_date: 10,
        w_name: 5,
        w_bank: 5,
      }),
    ).toBe(true);
    expect(
      weightsValid({
        w_ref: 60,
        w_amount: 20,
        w_payer: 15,
        w_date: 10,
        w_name: 5,
        w_bank: 5,
      }),
    ).toBe(false);
    expect(
      weightsValid({
        w_ref: -5,
        w_amount: 70,
        w_payer: 15,
        w_date: 10,
        w_name: 5,
        w_bank: 5,
      }),
    ).toBe(false);
  });
  it("labels conflict in Arabic", () => {
    expect(label(CLASS_LABELS, "conflict")).toBe("مطابقة متعارضة");
    expect(label(CLASS_LABELS, null)).toBe("—");
  });
});
