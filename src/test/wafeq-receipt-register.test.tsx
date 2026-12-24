// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    user: { id: "user" },
    active: { key: "school-context" },
  }),
}));
const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  documents: vi.fn(),
  download: vi.fn(),
  number: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  getWafeqReceiptConnections: mocks.connections,
  readWafeqStudentDocuments: mocks.documents,
  downloadWafeqStudentDocument: mocks.download,
}));
vi.mock("@/components/student-finance/wafeq-account-documents", () => ({
  WafeqAccountDocuments: ({ label }: { label?: string }) => <button>{label ?? "عرض السند"}</button>,
}));
vi.mock("@/lib/wafeq/receipt-number", () => ({
  receiptNumberFromPdf: mocks.number,
}));
import { WafeqReceiptRegister } from "@/components/student-finance/wafeq-receipt-register";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function setup(count = 12, linkedIds?: string[]) {
  const students = Array.from({ length: count }, (_, i) => ({
    id: `student-${i}`,
    full_name: `طالب ${i}`,
    student_no: `${9000 + i}`,
    csmart_no: null,
    is_synthetic: false,
  }));
  mocks.connections.mockImplementation(async ({ data }) =>
    data.studentIds
      .filter((id: string) => !linkedIds || linkedIds.includes(id))
      .map((studentId: string) => ({
        studentId,
        id: "connection",
        orgId: "org",
      })),
  );
  mocks.documents.mockImplementation(async ({ data }) =>
    JSON.stringify({
      invoices: [
        {
          id: `invoice-${data.studentId}`,
          line_items: [{ description: "رسوم دراسية" }],
        },
      ],
      payments: [
        {
          id: `pay-${data.studentId}`,
          payment_number: `RC-${data.studentId}`,
          amount: "100",
          date: "2026-12-21",
          currency: "SAR",
          invoice_payments: [{ invoice: `invoice-${data.studentId}` }],
        },
      ],
    }),
  );
  const matches = (q: string, id: unknown) => {
    const s = students.find((s) => s.id === id);
    return q === `ولي ${id}` || (!!s && (s.full_name.includes(q) || s.student_no === q));
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqReceiptRegister schoolId="school" students={students} matches={matches} />
    </QueryClientProvider>,
  );
}
it("loads every authorized student automatically in one completed result without a student selector", async () => {
  setup(259, ["student-0", "student-99", "student-150", "student-201", "student-258"]);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("5 سند من وافق"));
  expect(mocks.documents).toHaveBeenCalledTimes(5);
  expect(mocks.connections).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getAllByText("رسوم دراسية")).toHaveLength(5);
  expect(screen.getByText("RC-student-258")).toBeTruthy();
});
it("searches by student, guardian, receipt and student number on the complete Wafeq register", async () => {
  setup(2);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 سند من وافق"));
  const input = screen.getByRole("textbox", { name: "بحث في سندات وافق" });
  for (const q of ["طالب 1", "ولي student-1", "RC-student-1", "9001"]) {
    fireEvent.change(input, { target: { value: q } });
    expect(screen.getByText("RC-student-1")).toBeTruthy();
    expect(screen.queryByText("RC-student-0")).toBeNull();
  }
});
it("marks a partial provider read explicitly instead of a complete empty result", async () => {
  setup(1);
  mocks.documents.mockResolvedValueOnce(
    JSON.stringify({ payments: [], paymentError: "unavailable" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("القائمة غير مكتملة"),
  );
  expect(screen.queryByText("لا توجد سندات مطابقة للبحث.")).toBeNull();
});
it("displays the linked canonical student number even when the legacy number is empty", async () => {
  const student = {
    id: "jawhara",
    full_name: "الجوهرة وليد عبدالرزاق الحربي",
    student_no: null,
    csmart_no: "9277",
    is_synthetic: false,
  };
  mocks.connections.mockResolvedValue([{ studentId: student.id, id: "connection", orgId: "org" }]);
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      invoices: [],
      payments: [{ id: "pay-jawhara", amount: "500", date: "2026-12-20" }],
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqReceiptRegister
        schoolId="school"
        students={[student]}
        matches={(q) => q === student.csmart_no || student.full_name.includes(q)}
      />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 سند من وافق"));
  expect(screen.getByText("9277")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "بحث في سندات وافق" }), {
    target: { value: "9277" },
  });
  expect(screen.getByText(student.full_name)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "كشف حساب وافق" })).toBeNull();
  expect(screen.getByRole("button", { name: "عرض السند" })).toBeTruthy();
});

it("retains receipts across section navigation and refreshes after settlement invalidation", async () => {
  const student = {
    id: "nasser",
    full_name: "ناصر بدر",
    student_no: null,
    csmart_no: "9152",
    is_synthetic: false,
  };
  mocks.connections.mockResolvedValue([{ studentId: student.id, id: "connection", orgId: "org" }]);
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      invoices: [],
      payments: [{ id: "payment-nasser", amount: "500" }],
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (show: boolean) => (
    <QueryClientProvider client={client}>
      {show && <WafeqReceiptRegister schoolId="school" students={[student]} matches={() => true} />}
    </QueryClientProvider>
  );
  const view = render(tree(true));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 سند من وافق"));
  const calls = mocks.documents.mock.calls.length;
  view.rerender(tree(false));
  view.rerender(tree(true));
  expect(screen.getByText("ناصر بدر")).toBeTruthy();
  expect(mocks.documents).toHaveBeenCalledTimes(calls);
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      invoices: [],
      payments: [
        { id: "payment-nasser", amount: "500" },
        { id: "new-payment-nasser", amount: "100" },
      ],
    }),
  );
  await client.invalidateQueries({ queryKey: ["wafeq"] });
  expect(mocks.documents.mock.calls.length).toBeGreaterThan(calls);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 سند من وافق"));
});

it("does not publish a progressively incomplete list while a later student is still being read", async () => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  setup(2);
  const original = mocks.documents.getMockImplementation()!;
  mocks.documents.mockImplementation(async (args) => {
    if (args.data.studentId === "student-1") await gate;
    return original(args);
  });
  await waitFor(() => expect(mocks.documents).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("RC-student-0")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("جارٍ قراءة قائمة السندات كاملة من وافق…");
  finish();
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 سند من وافق"));
});
it("refreshes an aged cached register on return and bypasses fresh per-student document caches", async () => {
  const student = {
    id: "layla",
    full_name: "ليلى جاسم محمد رشيدان",
    student_no: null,
    csmart_no: "9309",
    is_synthetic: false,
  };
  mocks.connections.mockResolvedValue([{ studentId: student.id, id: "connection", orgId: "org" }]);
  mocks.documents.mockResolvedValue(JSON.stringify({ invoices: [], payments: [] }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (show: boolean) => (
    <QueryClientProvider client={client}>
      {show && <WafeqReceiptRegister schoolId="school" students={[student]} matches={() => true} />}
    </QueryClientProvider>
  );
  const view = render(tree(true));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("0 سند من وافق"));
  view.rerender(tree(false));
  const key = client.getQueryCache().findAll({ queryKey: ["wafeq", "receipt-register"] })[0]!
    .queryKey;
  client.setQueryData(key, client.getQueryData(key), {
    updatedAt: Date.now() - 61_000,
  });
  mocks.documents.mockResolvedValue(
    JSON.stringify({
      invoices: [],
      payments: [
        {
          id: "payment-layla",
          payment_number: "SYS-CUS-PAY-11",
          amount: "1000.00",
          date: "2026-12-21",
        },
      ],
    }),
  );
  view.rerender(tree(true));
  await waitFor(() => expect(screen.getByText("SYS-CUS-PAY-11")).toBeTruthy());
  expect(screen.getByText("9309")).toBeTruthy();
  expect(screen.getByText("1000.00")).toBeTruthy();
  expect(mocks.documents).toHaveBeenCalledTimes(2);
  client.clear();
});
it("retrieves and searches the official serial from Wafeq PDF rather than displaying a payment reference", async () => {
  setup(1);
  mocks.documents.mockResolvedValueOnce(
    JSON.stringify({
      invoices: [],
      payments: [
        {
          id: "pay-source",
          reference: "RZ-DIRECT-REFERENCE",
          amount: "500",
          date: "2026-12-21",
          currency: "SAR",
        },
      ],
    }),
  );
  mocks.download.mockResolvedValueOnce({ base64: "authorized-source" });
  mocks.number.mockResolvedValueOnce("SYS-CUS-PAY-10");
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 سند من وافق"));
  expect(screen.getByText("SYS-CUS-PAY-10")).toBeTruthy();
  expect(screen.queryByText("RZ-DIRECT-REFERENCE")).toBeNull();
  expect(screen.getByText("ريال سعودي")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "بحث في سندات وافق" }), {
    target: { value: "SYS-CUS-PAY-10" },
  });
  expect(screen.getByText("طالب 0")).toBeTruthy();
  expect(mocks.download).toHaveBeenCalledWith({
    data: {
      studentId: "student-0",
      orgId: "org",
      connectionId: "connection",
      documentId: "pay-source",
      kind: "payment",
    },
  });
});

it("shows and searches each frozen payer without replacing it with the guardian", async () => {
  setup(2);
  mocks.documents.mockImplementation(async ({ data }) =>
    JSON.stringify({
      invoices: [],
      payments: [
        {
          id: `pay-${data.studentId}`,
          payment_number: `RC-${data.studentId}`,
          amount: "100",
          rikaz_settlement: {
            payerName: data.studentId === "student-0" ? "ام ليلي" : "جاسم محمد رشيدان",
            lines: [],
          },
        },
      ],
    }),
  );
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 سند من وافق"));
  expect(screen.getByRole("columnheader", { name: "اسم المسدد" })).toBeTruthy();
  expect(screen.getByText("ام ليلي")).toBeTruthy();
  expect(screen.getByText("جاسم محمد رشيدان")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "بحث في سندات وافق" }), {
    target: { value: "ام ليلي" },
  });
  expect(screen.getByText("RC-student-0")).toBeTruthy();
  expect(screen.queryByText("RC-student-1")).toBeNull();
});
