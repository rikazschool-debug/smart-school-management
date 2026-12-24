import { Toaster } from "sonner";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  correct: vi.fn(),
  ask: vi.fn(),
  execute: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => ({ wf_detail: "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e" }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-financial.functions", () => ({
  requalifyWafeqRejectedInvoice: vi.fn(),
  inspectWafeqTestPayment: vi.fn(),
  finalizeWafeqTestInvoice: vi.fn(),
  correctWafeqInvoiceFields: mocks.correct,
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
const id = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
let state = "needs_review";
beforeEach(() => {
  state = "needs_review";
  mocks.rpc.mockReset();
  mocks.correct.mockReset();
  mocks.ask.mockReset();
  mocks.execute.mockReset();
  mocks.ask.mockResolvedValue(true);
  mocks.correct.mockResolvedValue({ documentId: "inv_saved" });
  mocks.rpc.mockImplementation(async () => ({
    items: [
      {
        id,
        operation: "invoice.create",
        source_type: "sf_obligations",
        source_id: "one",
        document_amount: 250,
        document_currency: "SAR",
        state,
        wafeq_id: "inv_saved",
        provider_status: "DRAFT",
        simulation_state: "unknown",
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
      <WafeqOperations orgId="org" connectionId="connection" schools={[]} delegated={delegated} />
      <Toaster />
    </QueryClientProvider>,
  );
}
it("shows correction on the linked review draft and calls only correction after explicit confirmation", async () => {
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "تصحيح حقول ولي الأمر" }));
  await waitFor(() =>
    expect(mocks.correct).toHaveBeenCalledWith({
      data: { orgId: "org", connectionId: "connection", operationId: id },
    }),
  );
  expect(mocks.ask).toHaveBeenCalledWith(expect.stringContaining("لن تُنشأ فاتورة ثانية"), {
    ok: "تصحيح الحقول فقط",
  });
  expect(mocks.execute).not.toHaveBeenCalled();
  await screen.findByText(
    "تم التحقق من حقول ولي الأمر في الفاتورة inv_saved. بقيت مسودة ولم يُرسل السداد.",
  );
});
it("cancellation sends no correction or payment", async () => {
  mocks.ask.mockResolvedValue(false);
  show();
  await openActions();
  fireEvent.click(await screen.findByRole("button", { name: "تصحيح حقول ولي الأمر" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(mocks.correct).not.toHaveBeenCalled();
  expect(mocks.execute).not.toHaveBeenCalled();
});
it("hides correction from delegated readers", async () => {
  show(true);
  await screen.findByText("مسودة");
  expect(screen.queryByRole("button", { name: "تصحيح حقول ولي الأمر" })).not.toBeInTheDocument();
});
it("does not offer correction for an already successful invoice", async () => {
  state = "succeeded";
  show();
  await screen.findByText("مسودة");
  expect(screen.queryByRole("button", { name: "تصحيح حقول ولي الأمر" })).not.toBeInTheDocument();
});

async function openActions() {
  fireEvent.click(await screen.findByRole("button", { name: "الإجراءات" }));
}
