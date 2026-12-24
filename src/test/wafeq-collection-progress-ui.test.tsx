import { beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mock = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/wafeq-collection-progress.functions", () => ({
  readCollectionWafeqProgress: mock.read,
}));
import { CollectionProgress } from "@/components/student-finance/collection-progress";
beforeEach(() => {
  cleanup();
  mock.read.mockReset();
});
function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionProgress studentId="student" collectionId="collection" />
    </QueryClientProvider>,
  );
}
it("reads only on demand and treats an untracked payment as neutral, not failed", async () => {
  mock.read.mockResolvedValue(null);
  open();
  expect(mock.read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "عرض حالة الربط بوافق" }));
  expect(await screen.findByText("لا توجد متابعة ربط بوافق لهذا السداد.")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByText(/متوقف/)).not.toBeInTheDocument();
  expect(mock.read).toHaveBeenCalledTimes(1);
});
it("retains real missing-invoice warnings for a tracked journey", async () => {
  mock.read.mockResolvedValue({
    reversed: false,
    invoice: "blocked",
    invoiceNote: "فاتورة أصلية مفقودة",
    payment: "blocked",
    paymentNote: "ينتظر الفاتورة الأصلية",
    missingObligations: ["due"],
  });
  open();
  fireEvent.click(screen.getByRole("button", { name: "عرض حالة الربط بوافق" }));
  expect(await screen.findByText("فاتورة أصلية مفقودة")).toBeVisible();
  expect(screen.getByText("اعتمدت الفاتورة في وافق: متوقف")).toBeVisible();
});
it("does not disguise a failed read as a payment outside the integration", async () => {
  mock.read.mockRejectedValue(new Error("denied"));
  open();
  fireEvent.click(screen.getByRole("button", { name: "عرض حالة الربط بوافق" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذرت قراءة حالة وافق");
});
