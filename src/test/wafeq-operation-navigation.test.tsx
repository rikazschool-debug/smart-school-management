import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  navigate: vi.fn(),
  prepare: vi.fn(),
  simulate: vi.fn(),
  execute: vi.fn(),
  inspect: vi.fn(),
  search: {} as Record<string, string>,
}));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => m.search,
  useNavigate: () => m.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/integrations/shared", () => ({
  rpc: m.rpc,
  fmt: (v: string) => v || "—",
}));
vi.mock("@/lib/export", () => ({ exportXlsx: vi.fn() }));
vi.mock("@/lib/wafeq-financial.functions", () => ({
  prepareWafeqPreview: m.prepare,
  simulateWafeqOperation: m.simulate,
  executeApprovedWafeqTestOperation: m.execute,
  inspectWafeqTestPayment: m.inspect,
  finalizeWafeqTestInvoice: vi.fn(),
  correctWafeqInvoiceFields: vi.fn(),
  requalifyWafeqRejectedInvoice: vi.fn(),
}));
import { WafeqOperations } from "@/components/integrations/wafeq-operations";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  m.search = {};
});
const operation = {
  id: "op",
  school_id: "s",
  school_name: "مدرسة اختبار",
  source_id: "source",
  operation: "payment.create",
  external_id: "PAY-100",
  state: "unknown",
  simulation_state: "unknown",
  document_amount: "50",
  created_at: "2026-12-19T09:00:00Z",
  last_attempt_at: "2026-12-19T09:01:00Z",
};
function mount(delegated = false) {
  m.rpc.mockResolvedValue({ items: [operation], total: 1 });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqOperations
        orgId="org"
        connectionId="connection"
        schools={[{ id: "s", name: "مدرسة اختبار" }]}
        delegated={delegated}
      />
    </QueryClientProvider>,
  );
}
it("opening and searching operations invoke only the scoped list and preserve filters on detail navigation", async () => {
  m.search = {
    wf_school: "s",
    wf_q: "PAY-100",
    wf_filter: "state:unknown",
    wf_from: "2026-12-19",
  };
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "PAY-100" }));
  expect(m.navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/app/finance" }));
  const call = m.navigate.mock.calls[0]![0];
  expect(call.search(m.search)).toMatchObject({
    ...m.search,
    wf_connection: "connection",
    wf_detail: "op",
    wf_tab: "operations",
  });
  await waitFor(() =>
    expect(m.rpc).toHaveBeenCalledWith(
      "wf_operations_search",
      expect.objectContaining({ _school: "s", _from: "2026-12-19" }),
    ),
  );
  expect(m.rpc.mock.calls.every(([name]) => name === "wf_operations_search")).toBe(true);
  expect(m.prepare).not.toHaveBeenCalled();
  expect(m.simulate).not.toHaveBeenCalled();
  expect(m.execute).not.toHaveBeenCalled();
  expect(m.inspect).not.toHaveBeenCalled();
});
it("opening unknown detail shows source facts directly and restricted staff have no write tools", async () => {
  m.search = { wf_school: "s", wf_detail: "op" };
  mount(true);
  const detail = await screen.findByRole("dialog", { name: "تفاصيل العملية" });
  expect(detail).toBeVisible();
  expect(await screen.findByText(/لا تعِد الإرسال عندما تكون النتيجة غير مؤكدة/)).toBeVisible();
  expect(screen.getByRole("button", { name: "تفاصيل المصدر والمعرّفات" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "تفاصيل المصدر والمعرّفات" }));
  expect(screen.getByText(/المصدر:/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "تشغيل محاكاة آمنة" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "العودة إلى العمليات" }));
  const call = m.navigate.mock.calls[0]![0];
  expect(call.search(m.search)).toMatchObject({ wf_school: "s" });
  expect(call.search(m.search)).not.toHaveProperty("wf_detail");
  expect(m.rpc.mock.calls.every(([name]) => name === "wf_operations_search")).toBe(true);
  expect(m.execute).not.toHaveBeenCalled();
  expect(m.prepare).not.toHaveBeenCalled();
});
it("explicit isolated simulation calls its own handler only, never provider execution", async () => {
  m.search = { wf_detail: "op" };
  m.rpc.mockResolvedValue({
    items: [{ ...operation, simulation_state: "ready" }],
    total: 1,
  });
  m.simulate.mockResolvedValue({ outcome: "succeeded" });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqOperations orgId="org" connectionId="connection" schools={[]} delegated={false} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "الإجراءات" }));
  fireEvent.click(screen.getByRole("button", { name: "تشغيل محاكاة آمنة" }));
  await waitFor(() =>
    expect(m.simulate).toHaveBeenCalledWith({
      data: { orgId: "org", connectionId: "connection", operationId: "op" },
    }),
  );
  expect(m.execute).not.toHaveBeenCalled();
  expect(m.prepare).not.toHaveBeenCalled();
});
