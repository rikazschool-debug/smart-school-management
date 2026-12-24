// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  documents: vi.fn(),
  detail: vi.fn(),
  download: vi.fn(),
  prepare: vi.fn(),
  print: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  getWafeqStudentConnections: mocks.connections,
  readWafeqStudentDocuments: mocks.documents,
  readWafeqStudentDocumentDetail: mocks.detail,
  readWafeqStudentStatement: vi.fn(),
  downloadWafeqStudentDocument: mocks.download,
}));
vi.mock("@/lib/wafeq/receipt-number", () => ({
  receiptNumberFromPdf: mocks.prepare,
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    user: { id: "user" },
    active: { key: "school-context" },
  }),
}));
vi.mock("@/lib/export", () => ({
  printPage: mocks.print,
  exportPagePdf: vi.fn(),
  exportXlsx: vi.fn(),
}));
import { WafeqAccountDocuments } from "@/components/student-finance/wafeq-account-documents";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
async function open() {
  mocks.connections.mockResolvedValue([{ id: "connection", orgId: "org", name: "اتصال" }]);
  const payment = {
    id: "payment",
    journal: "journal",
    contact: { id: "contact", name: "ناصر من وافق" },
    paid_through_account: { name: "صندوق المدرسة" },
    reference: "",
    amount: "500",
    currency: "SAR",
    date: "2026-12-21",
    rikaz_settlement: {
      payerName: "بدر يعقوب",
      method: "mada",
      reference: "POS-9152",
      notes: null,
      lines: [{ description: "رسوم دراسية — 2026/2027 — الفصل 1", amount: "500.00" }],
    },
  };
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      payments: [payment],
      invoices: [
        {
          id: "invoice",
          status: "PARTIALLY_PAID",
          currency: "SAR",
          balance: "9900.00",
        },
      ],
      credits: [],
    }),
  );
  mocks.detail.mockResolvedValue(JSON.stringify(payment));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqAccountDocuments
        students={[{ id: "nasser", name: "ناصر بدر" }]}
        mode="receipts"
        paymentId="payment"
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "سندات القبض من وافق" }));
}
it("renders and prints verified Wafeq fields in Rikaz design with the exact serial from PDF text", async () => {
  mocks.download.mockResolvedValue({
    base64: "official-bytes",
    filename: "receipt.pdf",
    official: true,
  });
  mocks.prepare.mockResolvedValue("SYS-CUS-PAY-10");
  await open();
  await screen.findByRole("button", { name: "طباعة" });
  const preview = screen.getByTestId("wafeq-receipt-preview");
  expect(preview.textContent).toContain("SYS-CUS-PAY-10");
  expect(preview.textContent).toContain("ناصر من وافق");
  expect(preview.textContent).toContain("ريال سعودي");
  expect(preview.textContent).toContain("بدر يعقوب");
  expect(preview.textContent).toContain("رسوم دراسية — 2026/2027 — الفصل 1");
  expect(preview.textContent).toContain("مكان الختم");
  expect(preview.textContent).toContain("9900.00");
  expect(preview.textContent).toContain("المبلغ المتبقي على الفواتير");
  expect(preview.textContent).not.toContain("بيانات السداد المسجلة في ركاز");
  expect(preview.textContent).not.toContain("توقيع المستلم");
  expect(preview.querySelector("article.receipt-paper")).toBeTruthy();
  expect(preview.querySelector(".official-print-page")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "طباعة" }));
  expect(mocks.print.mock.calls[0]?.[1]).toContain("SYS-CUS-PAY-10");
  expect(mocks.print.mock.calls[0]?.[1]).toContain("receipt-paper");
  expect(mocks.print.mock.calls[0]?.[1]).toContain("بدر يعقوب");
  expect(mocks.print.mock.calls[0]?.[1]).toContain("مكان الختم");
  expect(mocks.print.mock.calls[0]?.[1]).toContain("9900.00");
  expect(mocks.download).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "سندات القبض من وافق" }));
  await screen.findByRole("button", { name: "طباعة" });
  expect(mocks.download).toHaveBeenCalledTimes(1);
  expect(mocks.detail).toHaveBeenCalledTimes(1);
  expect(mocks.documents).toHaveBeenCalledTimes(1);
});
it("never invents an official serial from the reference if its PDF is unavailable", async () => {
  mocks.download.mockRejectedValue(new Error("unavailable"));
  await open();
  await screen.findByText(/حقول غير متاحة من المصدر: رقم السند/);
  expect(screen.queryByRole("button", { name: "طباعة" })).toBeNull();
  expect(screen.getByTestId("wafeq-receipt-preview").textContent).toContain(
    "حقول غير متاحة من المصدر: رقم السند",
  );
  expect(screen.getByTestId("wafeq-receipt-preview").textContent).not.toContain("SYS-CUS-PAY");
});
