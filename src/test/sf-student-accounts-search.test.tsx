import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  identities: [
    {
      id: "trial",
      full_name: "طالبة اصطناعية لمزامنة وافق 1555",
      student_no: "0002",
      csmart_no: "SYN-CONTACT-20261217-1555",
      is_synthetic: true,
    },
    {
      id: "kadi",
      full_name: "كادي محمد سالم آل جيده",
      student_no: null,
      csmart_no: "9935",
      is_synthetic: false,
    },
  ],
}));
vi.mock("@/components/crud-page", () => ({
  db: {
    rpc: mocks.rpc,
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: async () => ({ data: mocks.identities, error: null }),
      };
      return query;
    },
  },
}));
vi.mock("@/components/student-finance/student-finance", () => ({
  StudentFinance: ({ studentId }: { studentId: string }) => (
    <div data-testid="opened-finance">{studentId}</div>
  ),
}));
vi.mock("@/components/student-finance/statement", () => ({
  StatementButton: () => null,
}));
vi.mock("@/components/student-finance/previous-detail", () => ({
  PreviousDetail: () => null,
}));
vi.mock("@/lib/export", () => ({
  exportPdf: vi.fn(),
  exportXlsx: vi.fn(),
  printReport: vi.fn(),
}));
import { StudentAccounts } from "@/components/student-finance/student-accounts";
afterEach(cleanup);
it("exact synthetic number opens the same existing account, excludes Kadi and never records a payment", async () => {
  mocks.rpc.mockImplementation(async (name: string) => ({
    data:
      name === "sf_report"
        ? {
            students: [
              {
                id: "kadi",
                name: "كادي محمد سالم آل جيده",
                national_id: "1200022604",
                previous: 0,
                obligations: [
                  {
                    kind: "tuition",
                    status: "pending",
                    balance: {
                      gross: 1000,
                      net: 1000,
                      discount: 0,
                      recorded: 0,
                      remaining: 1000,
                      credit: 0,
                    },
                  },
                ],
              },
            ],
          }
        : { kadi: "كادي محمد سالم آل جيده 1200022604 9935" },
    error: null,
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentAccounts schoolId="school" yearId="year" mode="collect" />
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "كادي محمد سالم آل جيده" });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "0002" } });
  const trial = await screen.findByTestId("synthetic-student-match");
  expect(within(trial).getByText("0002")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "كادي محمد سالم آل جيده" })).not.toBeInTheDocument();
  fireEvent.click(within(trial).getByRole("button", { name: "فتح حساب طالبة التجربة" }));
  expect(await screen.findByTestId("opened-finance")).toHaveTextContent("trial");
  expect(
    mocks.rpc.mock.calls.every(([name]) => name === "sf_report" || name === "sf_search_index"),
  ).toBe(true);
});
it("search observer survives re-renders and branch changes with a stable single-query lifecycle", async () => {
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "sf_report" ? { students: [] } : {},
    error: null,
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <StudentAccounts schoolId="school-a" yearId="year" />
    </QueryClientProvider>,
  );
  await screen.findByRole("textbox");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "0002" } });
  await screen.findByTestId("synthetic-student-match");
  view.rerender(
    <QueryClientProvider client={client}>
      <StudentAccounts schoolId="school-b" yearId="year" />
    </QueryClientProvider>,
  );
  await screen.findByTestId("synthetic-student-match");
  await waitFor(() =>
    expect(
      client.getQueryCache().find({ queryKey: ["sf", "student-search-v2", "school-b"] })?.state
        .status,
    ).toBe("success"),
  );
  expect(
    client
      .getQueryCache()
      .find({ queryKey: ["sf", "student-search-v2", "school-a"] })
      ?.getObserversCount(),
  ).toBe(0);
  expect(
    client
      .getQueryCache()
      .find({ queryKey: ["sf", "student-search-v2", "school-b"] })
      ?.getObserversCount(),
  ).toBe(1);
});
