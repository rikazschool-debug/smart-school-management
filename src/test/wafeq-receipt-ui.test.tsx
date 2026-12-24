import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  read: vi.fn(),
  statement: vi.fn(),
  detail: vi.fn(),
  download: vi.fn(),
  preparePrint: vi.fn(),
  print: vi.fn(),
}));
vi.mock("@/lib/official-document-print", () => ({
  prepareOfficialDocumentPrint: mocks.preparePrint,
}));
vi.mock("@/lib/export", () => ({ printPage: mocks.print }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ user: { id: "user" }, active: { key: "scope" } }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-phase2.functions", () => {
  const names = [
    "simulateWafeqMultiInvoice",
    "readWafeqMultiInvoiceSimulation",
    "downloadWafeqStudentDocument",
    "getWafeqScopedStudentReference",
    "readWafeqStudentDocumentDetail",
    "getWafeqStudentConnections",
    "readWafeqStudentInvoiceDetail",
    "previewWafeqMultiInvoice",
    "readWafeqStudentDocuments",
    "readWafeqStudentStatement",
    "downloadWafeqStudentInvoice",
    "simulateWafeqStudentCredit",
    "lookupWafeqScopedStudent",
    "saveWafeqScopedStudentReference",
  ];
  return {
    ...Object.fromEntries(names.map((n) => [n, vi.fn()])),
    getWafeqStudentConnections: mocks.connections,
    readWafeqStudentDocuments: mocks.read,
    readWafeqStudentStatement: mocks.statement,
    readWafeqStudentDocumentDetail: mocks.detail,
    downloadWafeqStudentDocument: mocks.download,
  };
});
import { WafeqStudentInvoices } from "@/components/student-finance/wafeq-invoices";
const studentId = "630090f1-9b34-45bd-8295-f7500a9ee55c",
  connectionId = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  orgId = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074",
  receiptId = "pay_DgB595ZWAUND7roCvKxSBB";
const receipt = {
  id: receiptId,
  reference: "",
  amount: 250,
  currency: "SAR",
  date: "2026-12-14",
  journal: "jou_aJfkz6TgfSRbiM4WruNut5",
  invoice_payments: [{ invoice: "inv_YCQjau2YC8SJG9u8bz7Fs3", amount: 250 }],
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.connections.mockResolvedValue([
    {
      id: connectionId,
      orgId,
      name: "اختبار",
      canPreview: false,
      canReference: false,
      canDiscount: false,
    },
  ]);
  mocks.read.mockResolvedValue(
    JSON.stringify({
      invoices: [
        {
          id: "inv_YCQjau2YC8SJG9u8bz7Fs3",
          status: "PAID",
          amount: 250,
          balance: 0,
        },
      ],
      payments: [receipt],
      credits: [],
    }),
  );
  mocks.statement.mockResolvedValue(
    JSON.stringify({
      identity: {
        student: "طالب تجريبي",
        studentNumber: "0009309",
        guardianName: "ولي أمر تجريبي",
        school: "مدرسة تجريبية",
      },
      status: "matched",
      opening: "0.00",
      closing: "150.00",
      providerClosing: "150.00",
      totalDue: "150.00",
      unallocated: "0.00",
      lastBalanceReadAt: "2026-12-16T19:39:14Z",
      lines: [
        {
          id: "invoice",
          date: "2026-12-14",
          kind: "invoice",
          reference: "INV-250",
          description: "فاتورة",
          debit: "250.00",
          credit: "0.00",
          balance: "250.00",
        },
        {
          id: "payment",
          date: "2026-12-16",
          kind: "payment",
          reference: "SYS-CUS-PAY-3",
          description: "سداد",
          debit: "0.00",
          credit: "100.00",
          balance: "150.00",
        },
      ],
    }),
  );
  mocks.detail.mockResolvedValue(JSON.stringify(receipt));
  // Delivery mechanics only: actual official PDF bytes are separately read from Wafeq, never invented in the app.
  mocks.download.mockResolvedValue({
    base64: btoa("%PDF-1.7\nunit-test-only"),
    filename: receiptId + ".pdf",
    official: true,
  });
  mocks.preparePrint.mockResolvedValue("<section>authorized official PDF pixels</section>");
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:existing-official-receipt"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
async function openDocuments() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqStudentInvoices studentId={studentId} obligations={[]} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "عرض مستندات وافق" }));
  fireEvent.click(await screen.findByRole("button", { name: "تحديث الحالة والمستندات" }));
  return screen.findByRole("button", { name: "عرض سند وافق" });
}
it("existing paid receipt appears in the real shared student component and detail stays on that student", async () => {
  fireEvent.click(await openDocuments());
  const title = await screen.findByRole("heading", { name: "تفاصيل سند وافق" });
  expect(title.parentElement?.textContent).toContain("غير متاح من وافق");
  expect(title.parentElement?.textContent).not.toContain(receiptId);
  expect(mocks.read).toHaveBeenCalledWith({
    data: { studentId, connectionId, orgId },
  });
  expect(mocks.detail).toHaveBeenCalledWith({
    data: {
      studentId,
      connectionId,
      orgId,
      kind: "payment",
      documentId: receiptId,
    },
  });
});
it("an unavailable connection response does not crash the student account or expose document controls", async () => {
  mocks.connections.mockResolvedValue({ error: "Unauthorized" });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqStudentInvoices studentId={studentId} obligations={[]} />
    </QueryClientProvider>,
  );
  await vi.waitFor(() => expect(mocks.connections).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "عرض مستندات وافق" })).not.toBeInTheDocument();
  expect(mocks.read).not.toHaveBeenCalled();
});
it("prepares the existing official PDF before its synchronous print click without creating another document", async () => {
  await openDocuments();
  fireEvent.click(screen.getByRole("button", { name: "تجهيز نسخة السند الرسمية" }));
  const printButton = await screen.findByRole("button", {
    name: "طباعة النسخة الرسمية",
  });
  await vi.waitFor(() => expect(printButton).toBeEnabled());
  fireEvent.click(printButton);
  expect(mocks.download).toHaveBeenCalledWith({
    data: {
      studentId,
      connectionId,
      orgId,
      kind: "payment",
      documentId: receiptId,
    },
  });
  expect(mocks.preparePrint).toHaveBeenCalledWith(btoa("%PDF-1.7\nunit-test-only"));
  expect(mocks.print).toHaveBeenCalledWith(
    receiptId + ".pdf",
    "<section>authorized official PDF pixels</section>",
  );
  expect(mocks.download).toHaveBeenCalledTimes(1);
});
it("shows the independent150 statement control and preserves250 as the opening of the payment-day filter", async () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqStudentInvoices studentId={studentId} obligations={[]} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "عرض مستندات وافق" }));
  fireEvent.click(screen.getByRole("button", { name: "كشف حساب وافق" }));
  const statement = await screen.findByLabelText("كشف حساب الطالب في وافق");
  expect(statement.textContent).toContain("الرصيد الختامي مطابق لرصيد مستندات وافق");
  expect(statement.textContent).toContain("0009309");
  expect(statement.textContent).toContain("ولي أمر تجريبي");
  expect(mocks.statement).toHaveBeenCalledWith({
    data: { studentId, connectionId, orgId },
  });
  fireEvent.change(screen.getByLabelText("كشف وافق من تاريخ"), {
    target: { value: "2026-12-16" },
  });
  fireEvent.change(screen.getByLabelText("كشف وافق إلى تاريخ"), {
    target: { value: "2026-12-16" },
  });
  expect(statement.textContent).toContain("افتتاحي الفترة 250.00");
  expect(statement.textContent).toContain("ختامي الفترة 150.00");
  expect(screen.getByRole("row", { name: /SYS-CUS-PAY-3/ })).toBeInTheDocument();
  expect(screen.queryByRole("row", { name: /INV-250/ })).not.toBeInTheDocument();
});
it.each(["ام ليلي", "جاسم محمد رشيدان"])(
  "shows frozen payer %s in the existing receipt detail button",
  async (payerName) => {
    mocks.detail.mockResolvedValue(
      JSON.stringify({
        ...receipt,
        rikaz_settlement: { payerName, lines: [] },
      }),
    );
    mocks.read.mockResolvedValue(
      JSON.stringify({
        invoices: [],
        credits: [],
        payments: [{ ...receipt, rikaz_settlement: { payerName, lines: [] } }],
      }),
    );
    const button = await openDocuments();
    expect(button.parentElement?.textContent).toContain(`اسم المسدد: ${payerName}`);
    fireEvent.click(button);
    const title = await screen.findByRole("heading", {
      name: "تفاصيل سند وافق",
    });
    expect(title.parentElement?.textContent).toContain(`اسم المسدد: ${payerName}`);
  },
);

it("shared account statement shows canonical number and guardian even when its caller omits the number", async () => {
  const { WafeqAccountDocuments } =
    await import("@/components/student-finance/wafeq-account-documents");
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqAccountDocuments students={[{ id: studentId, name: "طالب تجريبي" }]} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "كشف الحساب" }));
  const identity = await screen.findByLabelText("بيانات طالب كشف الحساب");
  expect(identity.textContent).toContain("0009309");
  expect(identity.textContent).toContain("ولي أمر تجريبي");
});
