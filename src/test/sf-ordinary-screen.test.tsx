import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  existing: vi.fn(),
  eq: vi.fn(),
  notify: vi.fn(),
  ask: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/student-finance/wafeq-account-documents", () => ({
  WafeqAccountDocuments: () => null,
}));
vi.mock("@/components/student-finance/collection-progress", () => ({
  CollectionProgress: () => null,
}));
vi.mock("@/lib/wafeq-financial.functions", () => ({
  requalifyWafeqRejectedInvoice: vi.fn(),
  processRecordedStudentCollection: mocks.notify,
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask, askText: vi.fn() }));
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: mocks.warning,
  },
}));
vi.mock("@/components/crud-page", () => ({
  db: {
    rpc: mocks.rpc,
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => {
      const q = {
        select: () => q,
        eq: (...args: unknown[]) => {
          mocks.eq(...args);
          return q;
        },
        maybeSingle: mocks.existing,
      };
      return q;
    },
  },
}));
vi.mock("@/components/student-finance/wafeq-invoices", () => ({
  WafeqStudentInvoices: () => null,
}));
vi.mock("@/components/student-finance/statement", () => ({
  StatementButton: () => null,
}));
vi.mock("@/components/student-finance/finance-tools", () => ({
  ReceiptButtons: () => null,
  receiptLines: () => [],
}));
import { StudentFinance, type Fin } from "@/components/student-finance/student-finance";
const studentId = "00000000-0000-4000-8000-000000000031",
  collectionId = "00000000-0000-4000-8000-000000000032";
const year = "00000000-0000-4000-8000-000000000033",
  obligation = "00000000-0000-4000-8000-000000000034";
const balance = {
  gross: 1000,
  discount: 0,
  net: 1000,
  recorded: 0,
  remaining: 1000,
  credit: 0,
};
const fixture: Fin = {
  student: {
    id: studentId,
    name: "طالبة اختبار معزول",
    school_id: "branch",
    placed: true,
  },
  caps: { collect: true },
  years: [{ id: year, name: "2027/2028", is_current: true }],
  obligations: [
    {
      id: obligation,
      year_id: year,
      kind: "tuition",
      term: 1,
      status: "pending",
      original: 1000,
      amount: 1000,
      manual_override: false,
      balance,
    },
  ],
  previous: [],
  credit_moves: [],
  transport: [],
  discounts: [],
  collections: [],
  summary: { annual: balance },
  events: [],
  available_discounts: [],
  buses: [],
};
let channels: unknown,
  channelError: unknown,
  recordError: unknown,
  receipts: Record<string, unknown>[];
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  channels = {
    configured: true,
    enforced: false,
    outlets: [
      {
        id: "desk",
        name: "منفذ مصرح معزول",
        methods: [
          { id: "cash", name: "نقد مخصص مصرح", base_method: "cash" },
          { id: "bank", name: "حوالة مخصصة", base_method: "bank" },
          { id: "card", name: "مدى مخصصة", base_method: "mada" },
        ],
      },
    ],
  };
  channelError = null;
  recordError = null;
  receipts = [];
  mocks.ask.mockResolvedValue(true);
  mocks.existing.mockResolvedValue({ data: null, error: null });
  mocks.notify.mockResolvedValue({ queued: true, postingEnabled: false });
  mocks.rpc.mockImplementation(async (name: string) => ({
    data:
      name === "sf_get"
        ? {
            ...fixture,
            collections: (await mocks.existing()).data
              ? [
                  {
                    id: collectionId,
                    student_id: studentId,
                    request_key: JSON.parse(
                      sessionStorage.getItem(`sf:collection-recovery:${studentId}`) ?? "{}",
                    ).key,
                  },
                ]
              : [],
          }
        : name === "sf_my_channels"
          ? channels
          : name === "sf_collect" || name === "sf_transfer_submit"
            ? recordError
              ? null
              : collectionId
            : name === "sf_student_receipts"
              ? receipts
              : [],
    error:
      name === "sf_my_channels"
        ? channelError
        : name === "sf_collect" || name === "sf_transfer_submit"
          ? recordError
          : null,
  }));
});
afterEach(cleanup);
async function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentFinance studentId={studentId} initialYear={year} startCollect />
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByLabelText("منفذ القبض")).toHaveValue("desk"));
  fireEvent.change(within(dialog).getByRole("spinbutton"), {
    target: { value: "200" },
  });
  return dialog;
}
it("ordinary screen records authorized custom-name cash once with original key and calls handoff without bank approval", async () => {
  const d = await open();
  fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
    target: { value: "cash" },
  });
  fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
  await screen.findByText("سُجل السداد بالفعل");
  const call = mocks.rpc.mock.calls.find(([name]) => name === "sf_collect");
  expect(call?.[1]).toMatchObject({
    _student: studentId,
    _request_key: expect.any(String),
    _p: {
      method: "cash",
      outlet_id: "desk",
      method_id: "cash",
      allocations: [{ obligation_id: obligation, amount: 200 }],
    },
  });
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_collect")).toHaveLength(1);
  expect(
    mocks.rpc.mock.calls.some(
      ([name]) => name === "sf_transfer_submit" || name === "sf_transfer_decide",
    ),
  ).toBe(false);
  expect(mocks.notify).toHaveBeenCalledWith({
    data: { studentId, collectionId },
  });
  expect(mocks.warning).toHaveBeenCalledWith(
    "سُجل السداد؛ لم يُرسل إلى وافق لأن الترحيل العام غير مفعّل.",
  );
});
it.each([
  ["bank", "sf_transfer_submit"],
  ["card", "sf_collect"],
])(
  "configured %s uses its actual base-method path, not a fixed test operation",
  async (method, rpc) => {
    const d = await open();
    fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
      target: { value: method },
    });
    await waitFor(() =>
      expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeEnabled(),
    );
    fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
    await screen.findByText("سُجل السداد بالفعل");
    expect(mocks.rpc.mock.calls.filter(([name]) => name === rpc)).toHaveLength(1);
    expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_transfer_decide")).toBe(false);
  },
);
it("failed channel read disables the real dialog and neither collection RPC is called", async () => {
  channelError = { message: "offline" };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentFinance studentId={studentId} initialYear={year} startCollect />
    </QueryClientProvider>,
  );
  await screen.findByText(
    "تعذر قراءة وسائل ومنافذ القبض؛ التسجيل متوقف دون الرجوع للقائمة العامة.",
  );
  const d = screen.getByRole("dialog");
  fireEvent.change(within(d).getByRole("spinbutton"), {
    target: { value: "200" },
  });
  expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeDisabled();
  expect(mocks.rpc.mock.calls.some(([n]) => n === "sf_collect" || n === "sf_transfer_submit")).toBe(
    false,
  );
});
it("lost response disables resubmission and positive original-key recovery resumes handoff without another recording", async () => {
  recordError = new Error("network interrupted");
  const d = await open();
  fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
    target: { value: "cash" },
  });
  fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
  await screen.findByRole("heading", { name: "نتيجة السداد غير محسومة" });
  expect(screen.queryByRole("button", { name: "تسجيل السداد" })).not.toBeInTheDocument();
  mocks.existing.mockResolvedValue({ data: { id: collectionId }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "تحقق من السداد المسجل" }));
  await screen.findByText("سُجل السداد بالفعل");
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_collect")).toHaveLength(1);
  expect(mocks.notify).toHaveBeenCalledTimes(1);
  expect(mocks.notify).toHaveBeenCalledWith({
    data: { studentId, collectionId },
  });
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_get").length).toBeGreaterThan(1);
});
it("reload preserves the original request identity and recovers without a second collection", async () => {
  recordError = new Error("network interrupted");
  const d = await open();
  fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
    target: { value: "cash" },
  });
  fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
  await screen.findByRole("heading", { name: "نتيجة السداد غير محسومة" });
  const originalKey = mocks.rpc.mock.calls.find(([name]) => name === "sf_collect")?.[1]
    ?._request_key;
  expect(originalKey).toEqual(expect.any(String));
  cleanup();
  mocks.existing.mockResolvedValue({ data: { id: collectionId }, error: null });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentFinance studentId={studentId} initialYear={year} startCollect />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "نتيجة السداد غير محسومة" });
  fireEvent.click(screen.getByRole("button", { name: "تحقق من السداد المسجل" }));
  await screen.findByText("سُجل السداد بالفعل");
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_collect")).toHaveLength(1);
  expect(mocks.rpc).toHaveBeenCalledWith("sf_get", { _student: studentId });
  expect(
    JSON.parse(sessionStorage.getItem(`sf:collection-recovery:${studentId}`) ?? "{}").key,
  ).toBe(originalKey);
  expect(mocks.notify).toHaveBeenCalledTimes(1);
  expect(mocks.notify).toHaveBeenCalledWith({
    data: { studentId, collectionId },
  });
});
it("configured-empty authorized outlets never fall back to generic cash", async () => {
  channels = { configured: true, enforced: false, outlets: [] };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentFinance studentId={studentId} initialYear={year} startCollect />
    </QueryClientProvider>,
  );
  await screen.findByText(
    "لا توجد وسيلة مفعّلة في منفذ مصرح لك به في هذا الفرع. راجع تهيئة وسائل القبض وصلاحياتها.",
  );
  const d = screen.getByRole("dialog");
  fireEvent.change(within(d).getByRole("spinbutton"), {
    target: { value: "200" },
  });
  expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeDisabled();
  expect(mocks.rpc.mock.calls.some(([n]) => n === "sf_collect")).toBe(false);
});
it("uncleared cheque cannot record from the ordinary screen without confirmation and reference", async () => {
  channels = {
    configured: true,
    enforced: false,
    outlets: [
      {
        id: "desk",
        name: "منفذ مصرح معزول",
        methods: [
          {
            id: "cheque",
            name: "شيك محصل",
            base_method: "other",
            config: { category: "traditional", type: "paper_cheque" },
          },
        ],
      },
    ],
  };
  const d = await open();
  expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeDisabled();
  fireEvent.click(within(d).getByRole("checkbox"));
  expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeDisabled();
  fireEvent.change(within(d).getByLabelText("رقم المرجع"), {
    target: { value: "isolated-cleared-reference" },
  });
  await waitFor(() =>
    expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeEnabled(),
  );
  expect(mocks.rpc.mock.calls.some(([n]) => n === "sf_collect" || n === "sf_transfer_submit")).toBe(
    false,
  );
});
it("selects a saved payer into the field and freezes the selected name in the collection payload", async () => {
  const base = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name: string, ...args: unknown[]) =>
    name === "sf_payers_for"
      ? {
          data: {
            default_name: "خالد ولي الأمر",
            saved: [{ id: "payer-2", name: "سالم المسدد" }],
          },
          error: null,
        }
      : base(name, ...args),
  );
  const d = await open();
  await waitFor(() =>
    expect(within(d).getByLabelText("اختيار المسدد")).toHaveValue("خالد ولي الأمر"),
  );
  fireEvent.change(within(d).getByLabelText("اختيار المسدد"), {
    target: { value: "سالم المسدد" },
  });
  expect(within(d).getByLabelText("اسم المسدد")).toHaveValue("سالم المسدد");
  fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
    target: { value: "cash" },
  });
  await waitFor(() =>
    expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeEnabled(),
  );
  fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
  await screen.findByText("سُجل السداد بالفعل");
  expect(mocks.rpc.mock.calls.find(([name]) => name === "sf_collect")?.[1]._p.payer_name).toBe(
    "سالم المسدد",
  );
});
it("does not mark current-year past-due fees as carried and prioritizes the actual carried source", async () => {
  const base = mocks.rpc.getMockImplementation()!;
  const old = {
    ...fixture.obligations[0]!,
    id: "00000000-0000-4000-8000-000000000035",
    year_id: "previous-year",
    balance: { ...balance, remaining: 300 },
  };
  mocks.rpc.mockImplementation(async (name: string, ...args: unknown[]) =>
    name === "sf_get"
      ? {
          data: {
            ...fixture,
            obligations: [{ ...fixture.obligations[0], due_date: "2020-01-01" }],
            previous: [
              {
                carry_id: "carry",
                direction: "debit",
                carried_amount: 300,
                carried_at: "2026-01-01",
                year: "2025/2026",
                school: "المدرسة",
                days_late: 100,
                obligation: old,
              },
            ],
          },
          error: null,
        }
      : base(name, ...args),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentFinance studentId={studentId} initialYear={year} startCollect />
    </QueryClientProvider>,
  );
  const d = await screen.findByRole("dialog");
  fireEvent.change(within(d).getByLabelText("مبلغ توزيع السداد"), {
    target: { value: "400" },
  });
  fireEvent.click(within(d).getByRole("button", { name: "توزيع مبلغ السداد" }));
  fireEvent.change(within(d).getByLabelText("طريقة السداد"), {
    target: { value: "cash" },
  });
  await waitFor(() =>
    expect(within(d).getByRole("button", { name: "تسجيل السداد" })).toBeEnabled(),
  );
  fireEvent.click(within(d).getByRole("button", { name: "تسجيل السداد" }));
  await screen.findByText("سُجل السداد بالفعل");
  expect(mocks.rpc.mock.calls.find(([name]) => name === "sf_collect")?.[1]._p.allocations).toEqual([
    { obligation_id: obligation, amount: 100 },
    { obligation_id: old.id, amount: 300 },
  ]);
});
