import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransactionVerification } from "@/components/banking/transaction-verification";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), ask: vi.fn() }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("@/components/confirm", () => ({ askText: mocks.ask }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
function mount(approve: boolean, status = "received") {
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "bank_financial_capabilities" ? { enabled: true, approve } : null,
    error: null,
  }));
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TransactionVerification
        transactionId="txn-1"
        schoolId="school-1"
        status={status}
        onDone={() => {}}
      />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.ask.mockReset();
});
it("requires financial approval permission before calling verification", async () => {
  mount(false);
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("bank_financial_capabilities", {
      _school: "school-1",
    }),
  );
  expect(mocks.rpc.mock.calls.some((call) => call[0] === "bank_finance_verify")).toBe(false);
});
it("confirms the selected transaction through verification only, never collection", async () => {
  mocks.ask.mockResolvedValue("تأكيد حركة اختبار");
  mount(true);
  fireEvent.click(await screen.findByRole("button", { name: "تأكيد الحركة البنكية" }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("bank_finance_verify", {
      _txn: "txn-1",
      _reason: "تأكيد حركة اختبار",
    }),
  );
  expect(
    mocks.rpc.mock.calls
      .filter((call) => call[0] !== "bank_financial_capabilities")
      .map((call) => call[0]),
  ).toEqual(["bank_finance_verify"]);
});
it("cancelled review makes no verification call", async () => {
  mocks.ask.mockResolvedValue(null);
  mount(true);
  fireEvent.click(await screen.findByRole("button", { name: "تأكيد الحركة البنكية" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(mocks.rpc.mock.calls.some((call) => call[0] === "bank_finance_verify")).toBe(false);
});
