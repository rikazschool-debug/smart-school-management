import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  backlog: vi.fn(),
  send: vi.fn(),
  ask: vi.fn(),
  askText: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mock.rpc } }));
vi.mock("@/components/confirm", () => ({
  ask: mock.ask,
  askText: mock.askText,
}));
vi.mock("@/lib/wafeq-financial.functions", () => ({
  getWafeqInvoiceBacklog: mock.backlog,
  sendWafeqInvoiceBatch: mock.send,
}));
import { WafeqBulkInvoices } from "@/components/integrations/wafeq-bulk-invoices";
const year = {
  id: "year-approved",
  name: "2027/2028",
  school: "الضاحية للبنات",
};
function setup() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqBulkInvoices orgId="org" connectionId="connection" />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.rpc.mockResolvedValue({
    data: { is_owner: true, posting_enabled: true, posting_years: [year] },
    error: null,
  });
  mock.backlog.mockResolvedValue({
    pending: 2,
    amount: 2000,
    yearId: year.id,
    connectionId: "connection",
  });
  mock.ask.mockResolvedValue(true);
  mock.askText.mockResolvedValue("إرسال الدفعة المعتمدة");
});
afterEach(cleanup);
it("cancelling the explicit confirmation sends no batch", async () => {
  mock.ask.mockResolvedValue(false);
  setup();
  const button = await screen.findByRole("button", {
    name: "إرسال فواتير المستحقات الحالية",
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
  expect(mock.askText).not.toHaveBeenCalled();
  expect(mock.send).not.toHaveBeenCalled();
});
it("confirmed batches retain exact scope and advance the saved cursor without a replay", async () => {
  mock.send
    .mockResolvedValueOnce({
      items: [{ sourceId: "a", state: "succeeded", code: null, reused: false }],
      scanned: 1,
      sent: 1,
      review: 0,
      done: false,
      nextCursor: "cursor-1",
      auditRecorded: true,
    })
    .mockResolvedValueOnce({
      items: [{ sourceId: "b", state: "succeeded", code: null, reused: true }],
      scanned: 1,
      sent: 0,
      review: 0,
      done: true,
      nextCursor: "cursor-2",
      auditRecorded: true,
    });
  setup();
  const button = await screen.findByRole("button", {
    name: "إرسال فواتير المستحقات الحالية",
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(2));
  expect(mock.send.mock.calls[0]?.[0]).toEqual({
    data: {
      orgId: "org",
      connectionId: "connection",
      yearId: year.id,
      cursor: null,
      reason: "إرسال الدفعة المعتمدة",
      limit: 10,
    },
  });
  expect(mock.send.mock.calls[1]?.[0]).toEqual({
    data: {
      orgId: "org",
      connectionId: "connection",
      yearId: year.id,
      cursor: "cursor-1",
      reason: "إرسال الدفعة المعتمدة",
      limit: 10,
    },
  });
  expect(await screen.findByTestId("wafeq-bulk-progress")).toHaveTextContent("اكتملت كل الصفوف");
});
it("closed sending exposes no enabled batch action", async () => {
  mock.rpc.mockResolvedValue({
    data: { is_owner: true, posting_enabled: false, posting_years: [] },
    error: null,
  });
  setup();
  expect(
    await screen.findByText("الإرسال مغلق. افتحه أولًا من مفتاح مدير النظام في «الاتصال والفروع»."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "إرسال فواتير المستحقات الحالية" }),
  ).not.toBeInTheDocument();
  expect(mock.backlog).not.toHaveBeenCalled();
  expect(mock.send).not.toHaveBeenCalled();
});
