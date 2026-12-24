import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  preview: vi.fn(),
  read: vi.fn(),
  download: vi.fn(),
  credit: vi.fn(),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ user: { id: "user" }, active: { key: "scope" } }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  simulateWafeqMultiInvoice: mocks.preview,
  readWafeqMultiInvoiceSimulation: mocks.read,
  downloadWafeqStudentDocument: mocks.download,
  getWafeqScopedStudentReference: mocks.read,
  readWafeqStudentDocumentDetail: mocks.read,
  getWafeqStudentConnections: mocks.connections,
  previewWafeqMultiInvoice: mocks.preview,
  readWafeqStudentInvoiceDetail: mocks.read,
  lookupWafeqScopedStudent: mocks.read,
  saveWafeqScopedStudentReference: mocks.read,
  readWafeqStudentDocuments: mocks.read,
  readWafeqStudentStatement: mocks.read,
  downloadWafeqStudentInvoice: mocks.download,
  simulateWafeqStudentCredit: mocks.credit,
}));
vi.mock("@/components/confirm", () => ({ ask: vi.fn(), askText: vi.fn() }));
import { WafeqStudentInvoices } from "@/components/student-finance/wafeq-invoices";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.connections.mockResolvedValue([
    {
      id: "connection",
      orgId: "org",
      name: "اختبار",
      canPreview: true,
      canDiscount: true,
      canReference: false,
    },
  ]);
  mocks.preview.mockResolvedValue(
    JSON.stringify({
      studentName: "طالب",
      studentNumber: "000158",
      payload: {
        currency: "SAR",
        line_items: [{ description: "رسوم", quantity: 1, unit_amount: "250" }],
      },
      blockers: ["يلزم ربط الطالب بالمرجعين والتحقق من المنشأة"],
    }),
  );
  mocks.read.mockRejectedValue(new Error("يلزم ربط طالب متحقق قبل قراءة مستنداته"));
});
function show() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqStudentInvoices
        studentId="student"
        obligations={[{ id: "obligation", kind: "tuition", term: 1 }]}
      />
    </QueryClientProvider>,
  );
}
it("only previews the selected existing source and leaves financial sending disabled", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "إرسال الفاتورة إلى وافق" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "رسوم دراسية — الفصل 1" }));
  fireEvent.click(screen.getByRole("button", { name: "معاينة مسودة الفاتورة" }));
  await waitFor(() =>
    expect(mocks.preview).toHaveBeenCalledWith({
      data: {
        studentId: "student",
        orgId: "org",
        connectionId: "connection",
        obligationIds: ["obligation"],
        edits: [],
      },
    }),
  );
  await screen.findByText("يلزم ربط الطالب بالمرجعين والتحقق من المنشأة");
  expect(
    screen.getByRole("button", {
      name: "إرسال المسودة — غير مصرح في هذه المرحلة",
    }),
  ).toBeDisabled();
  expect(mocks.download).not.toHaveBeenCalled();
  expect(mocks.credit).not.toHaveBeenCalled();
});
it("does not read or download any document on opening and preserves read refusal without a local substitute", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "إرسال الفاتورة إلى وافق" }));
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "تحديث الحالة والمستندات" }));
  await screen.findByText("يلزم ربط طالب متحقق قبل قراءة مستنداته");
  expect(mocks.download).not.toHaveBeenCalled();
});
it("does not expose staff invoice controls where the server gives no authorized connection", async () => {
  mocks.connections.mockResolvedValue([]);
  show();
  await waitFor(() => expect(mocks.connections).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "إرسال الفاتورة إلى وافق" })).not.toBeInTheDocument();
  expect(mocks.preview).not.toHaveBeenCalled();
  expect(mocks.read).not.toHaveBeenCalled();
});
it("shows the actual extra-fee name and normalizes the official fractional VAT rate for display", async () => {
  mocks.preview.mockResolvedValue(
    JSON.stringify({
      studentName: "طالب",
      studentNumber: "000158",
      payload: { currency: "SAR", tax_amount_type: "TAX_INCLUSIVE" },
      lines: [
        {
          sourceId: "uniform",
          description: "الزي المدرسي",
          quantity: 1,
          unit_amount: "250",
          gross: "250.00",
          discount_amount: "0.00",
          net: "217.39",
          tax: "32.61",
          total: "250.00",
          rate: 0.15,
          eligible: true,
        },
      ],
      totals: {
        gross: "250.00",
        subtotal: "217.39",
        tax: "32.61",
        total: "250.00",
      },
      blockers: [],
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqStudentInvoices
        studentId="student"
        obligations={[
          {
            id: "uniform",
            kind: "extra:fee",
            term: 1,
            price_snapshot: { name: "الزي المدرسي" },
          },
        ]}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "إرسال الفاتورة إلى وافق" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "الزي المدرسي — الفصل 1" }));
  fireEvent.click(screen.getByRole("button", { name: "معاينة مسودة الفاتورة" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalled());
  const taxCell = await screen.findByText(
    (_, element) =>
      element?.tagName === "TD" && element.textContent?.includes("32.61 · 15%") === true,
  );
  expect(taxCell).not.toHaveTextContent("0.15%");
  expect(screen.getByText("32.61")).toBeInTheDocument();
});
it("optional deferred fields do not hide source blockers or enable a real financial send", async () => {
  mocks.preview.mockResolvedValue(
    JSON.stringify({
      studentName: "طالب",
      studentNumber: "000158",
      payload: { currency: "SAR" },
      deferredFields: ["العام الدراسي"],
      blockers: ["يلزم ربط الطالب بالمرجعين والتحقق من المنشأة"],
    }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "إرسال الفاتورة إلى وافق" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "رسوم دراسية — الفصل 1" }));
  fireEvent.click(screen.getByRole("button", { name: "معاينة مسودة الفاتورة" }));
  await screen.findByText(/حقول وافق المؤجلة: العام الدراسي/);
  await screen.findByText("يلزم ربط الطالب بالمرجعين والتحقق من المنشأة");
  expect(
    screen.getByRole("button", {
      name: "إرسال المسودة — غير مصرح في هذه المرحلة",
    }),
  ).toBeDisabled();
  expect(mocks.download).not.toHaveBeenCalled();
});
