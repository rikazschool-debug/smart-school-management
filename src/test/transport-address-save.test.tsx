import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransportDialog, type Fin } from "@/components/student-finance/student-finance";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("@/lib/session", () => ({ arabicError: () => "Error" }));
vi.mock("@/i18n", async (original) => ({
  ...(await original<typeof import("@/i18n")>()),
  t: (key: string) => key,
  useT: () => (key: string) => key,
}));
vi.mock("@/components/student-finance/finance-tools", () => ({
  ReceiptButtons: () => null,
  receiptLines: () => [],
}));
vi.mock("@/components/student-finance/statement", () => ({
  StatementButton: () => null,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const f: Fin = {
  student: { name: "طالب اختبار" },
  caps: { transport: true },
  years: [],
  obligations: [],
  previous: [],
  credit_moves: [],
  discounts: [],
  collections: [],
  summary: {},
  events: [],
  available_discounts: [],
  buses: [{ id: "bus-a", code: "A", op_status: "available" }],
  transport: [
    {
      id: "allocation-a",
      year_id: "year-a",
      term: 1,
      bus_id: "bus-a",
      transport_type: "outbound",
      starts: "2026-09-01",
      active: true,
      address: "شارع أ، مبنى ١",
    },
    {
      id: "allocation-b",
      year_id: "year-a",
      term: 2,
      bus_id: "bus-a",
      transport_type: "outbound",
      active: true,
      address: "شارع ب، مبنى ٢",
    },
  ],
};
it("saves the edited address only on the selected semester through the existing subscription RPC", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TransportDialog
        f={f}
        studentId="student-a"
        yearId="year-a"
        initialTerm={1}
        onClose={() => {}}
        onDone={() => {}}
      />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "  شارع ج، مبنى ٣  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "sf.211" }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("sf_transport_save", {
      _student: "student-a",
      _year: "year-a",
      _term: 1,
      _p: {
        active: true,
        bus_id: "bus-a",
        transport_type: "outbound",
        starts: "2026-09-01",
        address: "شارع ج، مبنى ٣",
      },
    }),
  );
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
});
