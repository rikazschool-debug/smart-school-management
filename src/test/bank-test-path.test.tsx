import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TestPathControl } from "@/components/banking/test-path-control";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
function mount() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPathControl account="mock-girls" />
    </QueryClientProvider>,
  );
}
beforeEach(() => mocks.rpc.mockReset());
it("does not allow edits when server eligibility is false", async () => {
  mocks.rpc.mockResolvedValue({
    data: { eligible: false, linked: false },
    error: null,
  });
  mount();
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
  expect(screen.queryByRole("switch")).toBeNull();
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
});
it("persists only the selected account and verifies with a fresh read", async () => {
  let linked = false;
  mocks.rpc.mockImplementation(async (fn: string, args: { _linked?: boolean }) => {
    if (fn === "bank_account_test_path_set") linked = args._linked ?? false;
    return { data: { eligible: true, linked }, error: null };
  });
  mount();
  fireEvent.click(await screen.findByRole("switch", { name: "ربط بمسار الاختبار المالي" }));
  fireEvent.click(screen.getByRole("button", { name: "حفظ ربط الاختبار" }));
  await waitFor(() =>
    expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual([
      "bank_account_test_path",
      "bank_account_test_path_set",
      "bank_account_test_path",
    ]),
  );
  expect(mocks.rpc).toHaveBeenCalledWith("bank_account_test_path_set", {
    _account: "mock-girls",
    _linked: true,
  });
});
it("does not perform a verification read or other writes after server refusal", async () => {
  mocks.rpc.mockImplementation(async (fn: string) =>
    fn === "bank_account_test_path_set"
      ? { data: null, error: new Error("not allowed") }
      : { data: { eligible: true, linked: false }, error: null },
  );
  mount();
  fireEvent.click(await screen.findByRole("switch", { name: "ربط بمسار الاختبار المالي" }));
  fireEvent.click(screen.getByRole("button", { name: "حفظ ربط الاختبار" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(2));
  expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual([
    "bank_account_test_path",
    "bank_account_test_path_set",
  ]);
});
