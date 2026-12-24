import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi, beforeEach } from "vitest";
const mock = vi.hoisted(() => ({
  get: vi.fn(),
  propose: vi.fn(),
  decide: vi.fn(),
  invoice: vi.fn(),
  other: vi.fn(),
  export: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/wafeq-documents.functions", () => ({
  getWafeqDocuments: mock.get,
  proposeWafeqDocumentScope: mock.propose,
  decideWafeqDocumentScope: mock.decide,
  inspectWafeqDocumentBranch: vi.fn(),
}));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  downloadWafeqStudentInvoice: mock.invoice,
  downloadWafeqStudentDocument: mock.other,
}));
vi.mock("@/lib/export", () => ({ exportXlsx: mock.export }));
vi.mock("@/components/integrations/wafeq-pdf-preview", () => ({
  WafeqPdfPreview: () => null,
}));
beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});
import { WafeqDocuments, WafeqDocumentDetails } from "@/components/integrations/wafeq-documents";
it("presents reliable derived paid and line totals without inventing source or branch", () => {
  const details = render(
    <WafeqDocumentDetails
      document={{
        resource: "invoices",
        amount: 115,
        tax_amount: 15,
        balance: 65,
        status: "PARTIALLY_PAID",
        line_items: [
          {
            description: "خدمة اختبار",
            quantity: 1,
            unit_amount: 100,
            tax_amount: 15,
            line_amount: 115,
          },
        ],
      }}
    />,
  );
  const summary = within(details.container.querySelector("dl")!);
  expect(summary.getByText("50.00", { exact: true })).toBeVisible();
  expect(summary.getByText("65.00", { exact: true })).toBeVisible();
  expect(screen.getByText("مدفوعة جزئيًا", { exact: true })).toBeVisible();
  expect(screen.getByText("غير محدد", { exact: true })).toBeVisible();
  expect(screen.getByText("115", { exact: true })).toBeVisible();
  expect(details.container.querySelector("details")).not.toBeInTheDocument();
});
it("proposal-only capability offers independent proposal, never approval or automatic mutation", async () => {
  mock.get.mockResolvedValue(
    JSON.stringify({
      documents: [],
      owner: false,
      canPropose: true,
      canApprove: false,
      schools: [{ id: "school", name: "مدرسة الاختبار" }],
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqDocuments orgId="org" connectionId="connection" />
    </QueryClientProvider>,
  );
  const propose = await screen.findByRole("button", {
    name: /^اقتراح نطاق لمستند معلوم$/,
  });
  fireEvent.click(propose);
  expect(screen.getByRole("heading", { name: "اقتراح نطاق عرض المستند" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /^اعتماد نطاق العرض$/ })).not.toBeInTheDocument();
  expect(mock.propose).not.toHaveBeenCalled();
  expect(mock.decide).not.toHaveBeenCalled();
});

import { WafeqOfficialDocument } from "@/components/integrations/wafeq-official-document";
const doc = {
  id: "invoice",
  studentId: "student",
  resource: "invoices",
  _display_branch: "branch",
  amount: 115,
  tax_amount: 15,
  balance: 65,
  status: "PARTIALLY_PAID",
  studentNumber: "10000",
  invoice_number: "current",
};
const client = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
const renderFile = (d = doc) =>
  render(
    <QueryClientProvider client={client()}>
      <WafeqOfficialDocument orgId="org" connectionId="connection" document={d} />
    </QueryClientProvider>,
  );
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test-original");
  URL.revokeObjectURL = vi.fn();
});
it("prepares the server-authorized invoice original, then enables synchronous view/download/print", async () => {
  mock.invoice.mockResolvedValue({
    base64: btoa("%PDF-1.7 original"),
    filename: "invoice.pdf",
    official: true,
  });
  renderFile();
  expect(screen.getByRole("button", { name: "تحميل PDF" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "عرض الأصل" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "تحميل الأصل" })).toBeEnabled());
  expect(mock.invoice).toHaveBeenCalledWith({
    data: {
      orgId: "org",
      connectionId: "connection",
      studentId: "student",
      invoiceId: "invoice",
    },
  });
  expect(mock.other).not.toHaveBeenCalled();
  expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  const frame = {
    title: "",
    src: "",
    style: { cssText: "" },
    addEventListener: vi.fn(),
    contentWindow: { focus: vi.fn(), print: vi.fn() },
  };
  const popup = {
    opener: {},
    document: {
      title: "",
      createElement: vi.fn(() => frame),
      body: { style: { margin: "" }, replaceChildren: vi.fn() },
    },
    addEventListener: vi.fn(),
    focus: vi.fn(),
    print: vi.fn(),
  };
  const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  fireEvent.click(screen.getByRole("button", { name: "فتح في نافذة مستقلة" }));
  expect(open).toHaveBeenCalledWith("blob:test-original", "_blank");
  expect(popup.opener).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "طباعة الأصل" }));
  expect(frame.addEventListener).toHaveBeenCalledWith("load", expect.any(Function), { once: true });
  expect(frame.src).toBe("blob:test-original");
  const listener = frame.addEventListener.mock.calls[0]?.[1] as () => void;
  listener();
  expect(frame.contentWindow.print).toHaveBeenCalledOnce();
  open.mockRestore();
});
it("uses the payment original endpoint, not the invoice endpoint", async () => {
  mock.other.mockResolvedValue({
    base64: btoa("%PDF-1.7 payment"),
    filename: "payment.pdf",
    official: true,
  });
  renderFile({ ...doc, id: "payment", resource: "payments" });
  fireEvent.click(screen.getByRole("button", { name: "عرض الأصل" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "عرض الأصل" })).toBeEnabled());
  expect(mock.other).toHaveBeenCalledWith({
    data: {
      orgId: "org",
      connectionId: "connection",
      studentId: "student",
      documentId: "payment",
      kind: "payment",
    },
  });
  expect(mock.invoice).not.toHaveBeenCalled();
});
it("provider refusal is visible, exposes no prepared file, and can retry without a substitute", async () => {
  mock.invoice
    .mockRejectedValueOnce(new Error("النسخة الرسمية غير متاحة من وافق"))
    .mockResolvedValueOnce({
      base64: btoa("%PDF-1.7 original"),
      filename: "invoice.pdf",
      official: true,
    });
  renderFile();
  fireEvent.click(screen.getByRole("button", { name: "عرض الأصل" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("النسخة الرسمية غير متاحة من وافق");
  expect(screen.queryByRole("button", { name: "فتح في نافذة مستقلة" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "تحميل الأصل" })).toBeEnabled());
  expect(mock.invoice).toHaveBeenCalledTimes(2);
});
it.each([
  { base64: btoa("not a PDF"), official: true },
  { base64: btoa("%PDF-1.7"), official: false },
])("refuses invalid or non-original files: %j", async (result) => {
  mock.invoice.mockResolvedValue({ ...result, filename: "invalid.pdf" });
  renderFile();
  fireEvent.click(screen.getByRole("button", { name: "عرض الأصل" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("نسخة أصلية صالحة");
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it("does not request a file without verified student identity and display scope", () => {
  renderFile({ ...doc, studentId: "", _display_branch: "" });
  expect(screen.getByRole("button", { name: "عرض الأصل" })).toBeDisabled();
  expect(mock.invoice).not.toHaveBeenCalled();
});
it("export rereads current authorized rows and includes tax; refusal produces no spreadsheet", async () => {
  mock.get
    .mockResolvedValueOnce(JSON.stringify({ documents: [doc] }))
    .mockRejectedValueOnce(new Error("permission revoked"));
  render(
    <QueryClientProvider client={client()}>
      <WafeqDocuments orgId="org" connectionId="connection" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "تصدير المستندات المعروضة" }));
  await waitFor(() => expect(mock.get).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(
      screen.getByText("تعذر قراءة المستندات؛ تحقق من صلاحية الاتصال والمراجعة"),
    ).toBeVisible(),
  );
  expect(mock.export).not.toHaveBeenCalled();
});
it("export accepts only freshly authorized current child rows, preserving 115/15/50/65", async () => {
  mock.get.mockResolvedValue(JSON.stringify({ documents: [doc] }));
  render(
    <QueryClientProvider client={client()}>
      <WafeqDocuments orgId="org" connectionId="connection" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "تصدير المستندات المعروضة" }));
  await waitFor(() => expect(mock.export).toHaveBeenCalledOnce());
  expect(mock.get).toHaveBeenCalledTimes(2);
  expect(mock.export.mock.calls[0]?.[1]).toContain("الضريبة");
  expect(mock.export.mock.calls[0]?.[2][0]?.slice(5, 9)).toEqual([115, 15, 50, 65]);
});

it("a late invoice result cannot become another selected document file", async () => {
  let finish!: (value: { base64: string; filename: string; official: true }) => void;
  mock.invoice.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const qc = client();
  const view = render(
    <QueryClientProvider client={qc}>
      <WafeqOfficialDocument key="invoice" orgId="org" connectionId="connection" document={doc} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "عرض الأصل" }));
  await waitFor(() => expect(mock.invoice).toHaveBeenCalledOnce());
  view.rerender(
    <QueryClientProvider client={qc}>
      <WafeqOfficialDocument
        key="payment"
        orgId="org"
        connectionId="connection"
        document={{ ...doc, id: "payment", resource: "payments" }}
      />
    </QueryClientProvider>,
  );
  finish({
    base64: btoa("%PDF-1.7 invoice"),
    filename: "invoice.pdf",
    official: true,
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "عرض الأصل" })).toBeEnabled());
  expect(screen.getByRole("button", { name: "تحميل PDF" })).toBeVisible();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it("repeated original action while loading starts only one authorized request", async () => {
  let finish!: (value: { base64: string; filename: string; official: true }) => void;
  mock.invoice.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  renderFile();
  const view = screen.getByRole("button", { name: "عرض الأصل" });
  fireEvent.click(view);
  fireEvent.click(view);
  await waitFor(() => expect(mock.invoice).toHaveBeenCalledOnce());
  expect(view).toBeDisabled();
  finish({
    base64: btoa("%PDF-1.7 original"),
    filename: "invoice.pdf",
    official: true,
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "تحميل الأصل" })).toBeEnabled());
});
it("a document removed by a fresh authorized read closes its details and cached original", async () => {
  mock.get
    .mockResolvedValueOnce(JSON.stringify({ documents: [doc] }))
    .mockResolvedValueOnce(JSON.stringify({ documents: [] }));
  const qc = client();
  render(
    <QueryClientProvider client={qc}>
      <WafeqDocuments orgId="org" connectionId="connection" />
    </QueryClientProvider>,
  );
  const table = await screen.findByRole("table", {
    name: "المستندات المقروءة من وافق",
  });
  fireEvent.click(within(table).getByRole("button", { name: "عرض تفاصيل المستند" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  await qc.invalidateQueries({
    queryKey: ["wafeq", "org", "connection", "documents"],
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("clears the managed proposal draft after save, close and unmount, not after a failed save", async () => {
  mock.get.mockResolvedValue(
    JSON.stringify({
      documents: [],
      canPropose: true,
      schools: [{ id: "school", name: "مدرسة الاختبار" }],
    }),
  );
  const dirty = vi.fn();
  const view = render(
    <QueryClientProvider client={client()}>
      <WafeqDocuments orgId="org" connectionId="connection" onDirty={dirty} />
    </QueryClientProvider>,
  );
  const open = await screen.findByRole("button", {
    name: "اقتراح نطاق لمستند معلوم",
  });
  fireEvent.click(open);
  expect(dirty).toHaveBeenLastCalledWith(false);
  fireEvent.change(screen.getByLabelText("معرف المستند في وافق"), {
    target: { value: "inv" },
  });
  expect(dirty).toHaveBeenLastCalledWith(true);
  fireEvent.change(screen.getByLabelText("المدرسة المقترحة"), {
    target: { value: "school" },
  });
  fireEvent.change(screen.getByLabelText("سبب المراجعة ودليل نطاق العرض"), {
    target: { value: "دليل اختبار" },
  });
  mock.propose.mockRejectedValueOnce(new Error("رفض الحفظ"));
  fireEvent.click(screen.getByRole("button", { name: "حفظ الاقتراح دون اعتماد" }));
  await waitFor(() => expect(mock.propose).toHaveBeenCalledTimes(1));
  expect(dirty).toHaveBeenLastCalledWith(true);
  mock.propose.mockResolvedValue(undefined);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "حفظ الاقتراح دون اعتماد" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "حفظ الاقتراح دون اعتماد" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "اقتراح نطاق عرض المستند" }),
    ).not.toBeInTheDocument(),
  );
  expect(dirty).toHaveBeenLastCalledWith(false);
  fireEvent.click(open);
  fireEvent.change(screen.getByLabelText("معرف المستند في وافق"), {
    target: { value: "inv2" },
  });
  expect(dirty).toHaveBeenLastCalledWith(true);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(dirty).toHaveBeenLastCalledWith(false));
  view.unmount();
  expect(dirty).toHaveBeenLastCalledWith(false);
});
