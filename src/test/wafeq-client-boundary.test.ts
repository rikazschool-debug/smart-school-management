import { expect, it, vi } from "vitest";

// A browser must be able to load both UI helpers with no Node cryptography module.
// This failed on the real page when the helpers imported the server financial module.
vi.mock("node:crypto", () => {
  throw new Error("server_crypto_loaded_by_client");
});

it("loads the actual Wafeq UI helper dependency graphs without server cryptography", async () => {
  const [ledger, services] = await Promise.all([
    import("../lib/wafeq-phase2-ledger"),
    import("../lib/wafeq-phase2-services"),
  ]);
  expect(services.serviceDimension).toBeTypeOf("function");
  expect(ledger.phase2SettlementPreview("100.00", "2.00", "0.30", "97.70")).toMatchObject({
    customerPayment: "100.00",
    customerBalanceDecrease: "100.00",
    bankSettlement: "97.70",
    additionalStudentCharge: "0.00",
  });
});

it("preserves exact shared money arithmetic and refuses unsupported precision", async () => {
  const { money, moneyText } = await import("../lib/wafeq/money");
  expect(moneyText(money("9007199254740993.01"))).toBe("9007199254740993.01");
  expect(moneyText(money("-0.01"))).toBe("-0.01");
  expect(() => money("1.001")).toThrow("invalid_money");
});
