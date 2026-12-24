import { expect, it } from "vitest";
import { receiptNumberFromText } from "@/lib/wafeq/receipt-number";
it("uses the actual unique official serial from Wafeq PDF text", () => {
  expect(receiptNumberFromText("Customer payment SYS-CUS-PAY-10 500 SAR SYS-CUS-PAY-10")).toBe(
    "SYS-CUS-PAY-10",
  );
});
it("never guesses a receipt serial from a reference, amount, technical id or conflicting numbers", () => {
  for (const text of [
    "RZ-DIRECT-PAY-20261217-01 500",
    "pay_ABC 500 SAR",
    "SYS-CUS-PAY-10 SYS-CUS-PAY-11",
    "",
  ])
    expect(receiptNumberFromText(text)).toBeNull();
});
