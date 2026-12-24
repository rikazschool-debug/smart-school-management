import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BankingPage } from "@/components/banking/page";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/crud-page", () => ({
  db: {
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({
            data: [
              { id: "girls-a", name: "بنات المجموعة أ", kind: "school" },
              { id: "girls-b", name: "بنات المجموعة ب", kind: "school" },
            ],
            error: null,
          }),
        }),
      }),
    }),
  },
}));
vi.mock("@/components/banking/bank-logo", () => ({
  BankLogo: () => null,
  BankLogoEditor: () => null,
}));
vi.mock("@/components/banking/simulator", () => ({
  BankSimulator: () => null,
}));
vi.mock("@/components/banking/connections", () => ({
  Connections: () => null,
}));
vi.mock("@/components/banking/financial-workspace", () => ({
  OperationTracker: () => null,
}));
vi.mock("@/lib/connection-test-policy", () => ({
  isConnectionTestClient: () => true,
}));
const account = (org: string) => ({
  id: org,
  school_id: `girls-${org}`,
  school_name: `بنات المجموعة ${org}`,
  bank_id: "mock",
  bank_code: "MOCK",
  bank_name: "بنك المحاكاة",
  beneficiary: `حساب ${org}`,
  iban: "SA0000000000000000000000",
  active: true,
  connection: "pending",
});
beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.rpc.mockImplementation(async (fn: string, args) => ({
    error: null,
    data:
      fn === "bank_banks_list"
        ? [{ id: "mock", code: "MOCK", name_ar: "بنك المحاكاة", active: true }]
        : fn === "bank_admin_accounts"
          ? (!args._f.school || args._f.school === `girls-${args._org}`) && !args._f.q
            ? [account(args._org)]
            : []
          : fn === "bank_account_test_path"
            ? { eligible: true, linked: false }
            : [],
  }));
});
function wrapper(client: QueryClient, org: string) {
  return (
    <QueryClientProvider client={client}>
      <BankingPage orgId={org} tab="accounts" />
    </QueryClientProvider>
  );
}
it("clears school and search filters when switching organizations instead of hiding existing accounts", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(wrapper(client, "a"));
  await screen.findByText("حساب a");
  fireEvent.change(screen.getByRole("combobox", { name: /^المدرسة$/ }), {
    target: { value: "girls-a" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "بحث في الحسابات" }), {
    target: { value: "بحث قديم" },
  });
  await screen.findByText("لا توجد حسابات بنكية");
  view.rerender(wrapper(client, "b"));
  await screen.findByText("حساب b");
  expect(screen.getByRole("combobox", { name: /^المدرسة$/ })).toHaveValue("");
  expect(screen.getByRole("textbox", { name: "بحث في الحسابات" })).toHaveValue("");
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("bank_admin_accounts", {
      _org: "b",
      _f: {},
    }),
  );
  expect(
    mocks.rpc.mock.calls.some(
      ([fn, args]) =>
        fn === "bank_admin_accounts" && args._org === "b" && (args._f.school || args._f.q),
    ),
  ).toBe(false);
});
it("restores existing accounts by resetting filters without any account writes", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(wrapper(client, "a"));
  await screen.findByText("حساب a");
  fireEvent.change(screen.getByRole("textbox", { name: "بحث في الحسابات" }), {
    target: { value: "بحث قديم" },
  });
  await screen.findByText("لا توجد حسابات بنكية");
  fireEvent.click(screen.getByRole("button", { name: "عرض جميع الحسابات" }));
  await screen.findByText("حساب a");
  expect(screen.getByRole("textbox", { name: "بحث في الحسابات" })).toHaveValue("");
  expect(
    mocks.rpc.mock.calls.every(([fn]) =>
      ["bank_banks_list", "bank_admin_accounts", "bank_legacy_preview"].includes(fn),
    ),
  ).toBe(true);
});
