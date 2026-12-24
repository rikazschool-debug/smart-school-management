import { Toaster } from "sonner";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  detail: "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
  requalify: vi.fn(),
  inspect: vi.fn(),
  finalize: vi.fn(),
  execute: vi.fn(),
  rpc: vi.fn(),
  ask: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => ({ wf_detail: mocks.detail }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-financial.functions", () => ({
  requalifyWafeqRejectedInvoice: mocks.requalify,
  inspectWafeqTestPayment: mocks.inspect,
  finalizeWafeqTestInvoice: mocks.finalize,
  correctWafeqInvoiceFields: vi.fn(),
  executeApprovedWafeqTestOperation: mocks.execute,
  prepareWafeqPreview: vi.fn(),
  simulateWafeqOperation: vi.fn(),
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask, askText: vi.fn() }));
vi.mock("@/components/integrations/shared", () => ({
  Card: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
  rpc: mocks.rpc,
  fmt: () => "",
}));
vi.mock("@/lib/connection-test-policy", () => ({
  isConnectionTestClient: () => true,
}));
import { WafeqOperations } from "@/components/integrations/wafeq-operations";
let state: string, providerStatus: string;
beforeEach(() => {
  mocks.detail = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
  state = "succeeded";
  providerStatus = "DRAFT";
  mocks.rpc.mockReset();
  mocks.finalize.mockReset();
  mocks.execute.mockReset();
  mocks.ask.mockReset();
  mocks.ask.mockResolvedValue(true);
  mocks.finalize.mockResolvedValue({
    documentId: "inv_YCQjau2YC8SJG9u8bz7Fs3",
    journalId: "jr_test",
    balance: 250,
  });
  mocks.rpc.mockImplementation(async () => ({
    items: [
      {
        id: "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
        operation: "invoice.create",
        state,
        provider_status: providerStatus,
        wafeq_id: "inv_YCQjau2YC8SJG9u8bz7Fs3",
        document_amount: 250,
      },
    ],
    total: 1,
  }));
});
function show(delegated = false) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqOperations
        orgId="org"
        connectionId="b95a27b8-6adc-4f04-b752-1b8e1d7850f5"
        schools={[]}
        delegated={delegated}
      />
      <Toaster />
    </QueryClientProvider>,
  );
}
it("finalizes the fixed existing invoice after explicit confirmation, without executing a payment", async () => {
  show();
  await openActions();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "اعتماد الفاتورة التجريبية الموجودة",
    }),
  );
  await waitFor(() =>
    expect(mocks.finalize).toHaveBeenCalledWith({
      data: {
        orgId: "org",
        connectionId: "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
        operationId: "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
      },
    }),
  );
  expect(mocks.execute).not.toHaveBeenCalled();
});
it("canceling confirmation performs no finalization or payment", async () => {
  mocks.ask.mockResolvedValue(false);
  show();
  await openActions();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "اعتماد الفاتورة التجريبية الموجودة",
    }),
  );
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(mocks.finalize).not.toHaveBeenCalled();
  expect(mocks.execute).not.toHaveBeenCalled();
});
it("delegated viewers cannot see finalization", async () => {
  show(true);
  await screen.findByText("مسودة");
  expect(
    screen.queryByRole("button", {
      name: "اعتماد الفاتورة التجريبية الموجودة",
    }),
  ).not.toBeInTheDocument();
});
it("a finalized invoice is not offered for another finalization", async () => {
  providerStatus = "FINALIZED";
  show();
  await screen.findByText("FINALIZED");
  expect(
    screen.queryByRole("button", {
      name: "اعتماد الفاتورة التجريبية الموجودة",
    }),
  ).not.toBeInTheDocument();
});
it("does not offer another finalization for the actual SENT status", async () => {
  providerStatus = "SENT";
  show();
  await screen.findByText("SENT");
  expect(
    screen.queryByRole("button", {
      name: "اعتماد الفاتورة التجريبية الموجودة",
    }),
  ).not.toBeInTheDocument();
  expect(mocks.finalize).not.toHaveBeenCalled();
  expect(mocks.execute).not.toHaveBeenCalled();
});

it("shows the precise local terminal refusal rather than a Wafeq permissions error", async () => {
  mocks.detail = "d286920e-72be-4245-b6cb-578a10c6b7a1";
  mocks.rpc.mockResolvedValue({
    items: [
      {
        id: "d286920e-72be-4245-b6cb-578a10c6b7a1",
        operation: "payment.create",
        state: "failed",
        document_amount: 250,
      },
    ],
    total: 1,
  });
  mocks.execute.mockRejectedValue(new Error("operation_terminal_failure"));
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "تنفيذ الاختبار المصرح" }));
  await screen.findByText(
    "لم يُرسل طلب إلى وافق: العملية متوقفة نهائيًا بسبب رفض سابق. لا تُعد المحاولة؛ يلزم فحص الرفض السابق.",
  );
  expect(mocks.execute).toHaveBeenCalledTimes(1);
  expect(mocks.finalize).not.toHaveBeenCalled();
});
it("shows the missing invoice dependency rather than a generic payment failure", async () => {
  mocks.detail = "arbitrary-existing-payment";
  mocks.rpc.mockResolvedValue({
    items: [
      {
        id: "arbitrary-existing-payment",
        operation: "payment.create",
        state: "blocked",
        document_amount: 150,
      },
    ],
    total: 1,
  });
  mocks.execute.mockRejectedValue(new Error("dependencies_incomplete"));
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "تنفيذ الاختبار المصرح" }));
  await screen.findByText(
    "لم يُرسل السداد: الفاتورة المستحقة غير مرتبطة أو لم يكتمل تحققها في وافق.",
  );
  expect(mocks.execute).toHaveBeenCalledWith({
    data: expect.objectContaining({
      operationId: "arbitrary-existing-payment",
    }),
  });
});
it("reads the existing payment preview without asking to send or executing it", async () => {
  mocks.inspect.mockResolvedValue({
    amount: "250",
    currency: "SAR",
    date: "2026-12-14",
    method: "mada",
    accountId: "actual-account",
    contactId: "actual-contact",
    allocations: [{ invoice: "existing", amount: "250" }],
    advance: [],
    noExistingReceipt: true,
    blockers: ["operation_terminal_failure"],
  });
  mocks.detail = "existing-payment";
  mocks.rpc.mockResolvedValue({
    items: [
      {
        id: "existing-payment",
        operation: "payment.create",
        state: "failed",
        document_amount: 250,
      },
    ],
    total: 1,
  });
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "معاينة السداد قبل الاعتماد" }));
  await screen.findByText(/معاينة السداد فقط — 250 SAR/);
  expect(mocks.inspect).toHaveBeenCalledWith({
    data: expect.objectContaining({ operationId: "existing-payment" }),
  });
  expect(mocks.execute).not.toHaveBeenCalled();
  expect(mocks.ask).not.toHaveBeenCalled();
});

async function openActions() {
  fireEvent.click(await screen.findByRole("button", { name: "الإجراءات" }));
}

it("offers the one-time resend approval on the rejected 1000 invoice as the list returns it, and sends nothing itself", async () => {
  mocks.requalify.mockReset();
  mocks.requalify.mockResolvedValue({ requalified: true });
  mocks.detail = "1a9aaaca-e6e3-4183-8a28-481ad5804b15";
  mocks.rpc.mockResolvedValue({
    items: [
      {
        id: "1a9aaaca-e6e3-4183-8a28-481ad5804b15",
        operation: "invoice.create",
        state: "failed",
        last_error: "wafeq_operation_failed",
        wafeq_id: null,
        document_amount: 1000,
      },
    ],
    total: 1,
  });
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "اعتماد إعادة إرسال واحدة" }));
  await waitFor(() =>
    expect(mocks.requalify).toHaveBeenCalledWith({
      data: {
        orgId: "org",
        connectionId: "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
        operationId: "1a9aaaca-e6e3-4183-8a28-481ad5804b15",
      },
    }),
  );
  expect(mocks.execute).not.toHaveBeenCalled();
});
it("does not offer the resend approval on any other failed operation", async () => {
  mocks.detail = "d286920e-72be-4245-b6cb-578a10c6b7a1";
  mocks.rpc.mockResolvedValue({
    items: [
      {
        id: "d286920e-72be-4245-b6cb-578a10c6b7a1",
        operation: "invoice.create",
        state: "failed",
        document_amount: 250,
      },
    ],
    total: 1,
  });
  show();
  await openActions();
  await screen.findByRole("button", { name: "تنفيذ الاختبار المصرح" });
  expect(
    screen.queryByRole("button", { name: "اعتماد إعادة إرسال واحدة" }),
  ).not.toBeInTheDocument();
});
