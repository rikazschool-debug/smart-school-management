import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  statement: vi.fn(),
  documents: vi.fn(),
  receipt: vi.fn(),
  rpc: vi.fn(),
  xlsx: vi.fn(),
  pdf: vi.fn(),
  print: vi.fn(),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    user: { id: "user" },
    active: { key: "school-context" },
  }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  getWafeqStudentConnections: mocks.get,
  readWafeqStudentStatement: mocks.statement,
  readWafeqStudentDocuments: mocks.documents,
  readWafeqStudentDocumentDetail: mocks.receipt,
  downloadWafeqStudentDocument: vi.fn(),
}));
vi.mock("@/components/student-finance/student-finance", () => ({
  StudentFinance: () => null,
}));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("@/lib/export", () => ({
  exportXlsx: mocks.xlsx,
  exportPagePdf: mocks.pdf,
  printPage: mocks.print,
}));
import { StatementButton } from "@/components/student-finance/statement";
import { WafeqAccountDocuments } from "@/components/student-finance/wafeq-account-documents";
import { ReceiptButtons } from "@/components/student-finance/finance-tools";
const students = [
  { id: "student-a", name: "الطالبة أ" },
  { id: "student-b", name: "الطالبة ب" },
];
const source = {
  status: "matched",
  opening: "0.00",
  closing: "800.00",
  providerClosing: "800.00",
  unallocated: "0.00",
  lines: [
    {
      id: "line-1",
      date: "2026-12-17",
      kind: "invoice",
      reference: "INV-1",
      description: "الرسوم الدراسية — الفصل الأول",
      debit: "1000.00",
      credit: "0.00",
      balance: "1000.00",
    },
    {
      id: "line-2",
      date: "2026-12-20",
      kind: "payment",
      reference: "PAY-1",
      description: "سداد من وافق",
      debit: "0.00",
      credit: "200.00",
      balance: "800.00",
    },
  ],
};
const payments = [
  {
    id: "pay-1",
    payment_number: "PAY-1",
    amount: "200.00",
    date: "2026-12-20",
    currency: "SAR",
    journal: "journal-1",
    invoice_payments: [{ invoice: "invoice-1", amount: "200.00" }],
  },
  {
    id: "pay-2",
    payment_number: "PAY-2",
    amount: "200.00",
    date: "2026-12-20",
    currency: "SAR",
    journal: "journal-2",
    invoice_payments: [],
  },
];
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue([{ id: "connection", orgId: "org", name: "اختبار" }]);
  mocks.statement.mockResolvedValue(JSON.stringify(source));
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      payments,
      invoices: [{ id: "invoice-1", invoice_number: "INV-1" }],
    }),
  );
  mocks.receipt.mockImplementation(async ({ data }) =>
    JSON.stringify(payments.find((p) => p.id === data.documentId)),
  );
  mocks.pdf.mockResolvedValue(undefined);
});
afterEach(cleanup);
function show(ui: React.ReactNode) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );
}
it("existing statement button reads Wafeq directly and exports its tuition description and amounts", async () => {
  show(<StatementButton students={[students[0]!]} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  expect(await screen.findByText("الرسوم الدراسية — الفصل الأول")).toBeInTheDocument();
  expect(mocks.statement).toHaveBeenCalledWith({
    data: { studentId: "student-a", orgId: "org", connectionId: "connection" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  expect(mocks.xlsx.mock.calls[0]?.[2][0]).toEqual([
    "2026-12-17",
    "فاتورة",
    "INV-1",
    "الرسوم الدراسية — الفصل الأول",
    "1000.00",
    "0.00",
    "1000.00",
  ]);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("failed Wafeq read offers no local statement or exports", async () => {
  mocks.statement.mockRejectedValue(new Error("offline"));
  show(<StatementButton students={[students[0]!]} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  expect(
    await screen.findByText("تعذرت قراءة وافق؛ لا يُعرض رصيد أو سند محلي بديل."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Excel" })).not.toBeInTheDocument();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("incomplete reads never display a substitute zero or allow export", async () => {
  mocks.statement.mockResolvedValue(
    JSON.stringify({
      status: "incomplete",
      opening: null,
      closing: null,
      lines: [],
    }),
  );
  show(<StatementButton students={[students[0]!]} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  expect(await screen.findByText(/كشف وافق غير مكتمل/)).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "PDF" })).not.toBeInTheDocument();
});
it("multi-student statements stay separate and change the authorized source without local aggregation", async () => {
  show(<StatementButton students={students} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  await screen.findByText("الرسوم الدراسية — الفصل الأول");
  fireEvent.change(screen.getByLabelText("طالب كشف وافق"), {
    target: { value: "student-b" },
  });
  await waitFor(() =>
    expect(mocks.statement).toHaveBeenCalledWith({
      data: {
        studentId: "student-b",
        orgId: "org",
        connectionId: "connection",
      },
    }),
  );
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("unavailable connection leaves a visible unavailable state, not a local ledger", async () => {
  mocks.get.mockResolvedValue([]);
  show(<StatementButton students={[students[0]!]} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  expect(await screen.findByText(/لا يوجد اتصال وافق متاح/)).toBeInTheDocument();
  expect(mocks.statement).not.toHaveBeenCalled();
});
it("historical receipt entry ignores local number and snapshot amount and reads Wafeq only", async () => {
  show(
    <ReceiptButtons
      r={{
        student_id: "student-a",
        number: "LOCAL-999",
        snapshot: { amount: 99999, student: { name: "الطالبة أ" } },
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "عرض السند من وافق" }));
  await screen.findByText("PAY-1");
  fireEvent.click(
    within(screen.getByText("PAY-1").closest("div.flex")!).getByRole("button", {
      name: "عرض سند وافق",
    }),
  );
  expect(await screen.findByTestId("wafeq-receipt-preview")).toHaveTextContent("200.00");
  expect(screen.getByTestId("wafeq-receipt-preview")).not.toHaveTextContent("LOCAL-999");
  expect(screen.getByTestId("wafeq-receipt-preview")).not.toHaveTextContent("99999");
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("equal-amount official receipts remain distinct by provider id and exports use the selected receipt", async () => {
  show(<WafeqAccountDocuments students={[students[0]!]} mode="receipts" />);
  fireEvent.click(screen.getByRole("button", { name: "سندات القبض من وافق" }));
  await screen.findByText("PAY-2");
  fireEvent.click(
    within(screen.getByText("PAY-2").closest("div.flex")!).getByRole("button", {
      name: "عرض سند وافق",
    }),
  );
  expect(await screen.findByTestId("wafeq-receipt-preview")).toHaveTextContent("PAY-2");
  expect(mocks.receipt).toHaveBeenCalledWith({
    data: {
      studentId: "student-a",
      orgId: "org",
      connectionId: "connection",
      kind: "payment",
      documentId: "pay-2",
    },
  });
});
it("reopening and refreshing a statement re-reads Wafeq rather than keeping the earlier result", async () => {
  show(<StatementButton students={[students[0]!]} />);
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  await screen.findByText("الرسوم الدراسية — الفصل الأول");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  mocks.statement.mockResolvedValue(
    JSON.stringify({
      ...source,
      lines: [{ ...source.lines[0]!, description: "بيان وافق الأحدث" }],
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  expect(await screen.findByText("بيان وافق الأحدث")).toBeInTheDocument();
  expect(mocks.statement).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "تحديث من وافق" }));
  await waitFor(() => expect(mocks.statement).toHaveBeenCalledTimes(3));
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("an unconfirmed Wafeq receipt is not printable as an official payment", async () => {
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      payments: [{ ...payments[0], journal: null }],
      invoices: [],
    }),
  );
  mocks.receipt.mockResolvedValue(JSON.stringify({ ...payments[0], journal: null }));
  show(<WafeqAccountDocuments students={[students[0]!]} mode="receipts" />);
  fireEvent.click(screen.getByRole("button", { name: "سندات القبض من وافق" }));
  await screen.findByText("PAY-1");
  fireEvent.click(screen.getByRole("button", { name: "عرض سند وافق" }));
  await screen.findByText("بانتظار تأكيد وافق؛ لا يُتاح طبع سند مؤكد.");
  expect(screen.queryByRole("button", { name: "PDF" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "طباعة" })).not.toBeInTheDocument();
});
