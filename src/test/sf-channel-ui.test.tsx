import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  ask: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq.functions", () => ({
  prepareWafeqSyntheticCollections: vi.fn(),
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask, askText: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));
import { CollectionChannels } from "@/components/student-finance/channels";
const fixture = {
  enforced: false,
  methods: [
    {
      id: "cash",
      code: "CA",
      name: "صندوق مخصص",
      base_method: "cash",
      config: { category: "traditional", type: "cash" },
      active: true,
      used: 2,
      school_ids: ["branch"],
    },
  ],
  outlets: [
    {
      id: "desk",
      code: "OU",
      name: "منفذ اختبار",
      kind: "cash_box",
      school_id: "branch",
      methods: ["cash"],
      users: ["employee"],
      active: true,
      used: 2,
    },
  ],
  schools: [{ id: "branch", name: "مدرسة اختبار" }],
  staff: [
    { id: "employee", name: "موظف مصرح", school_ids: ["branch"] },
    { id: "other", name: "موظف فرع آخر", school_ids: ["other-branch"] },
  ],
  accounts: [],
  ledger: [],
  bank_accounts: [],
  method_access: [],
};
let store: typeof fixture;
beforeEach(() => {
  vi.clearAllMocks();
  store = structuredClone(fixture);
  mocks.ask.mockResolvedValue(true);
  mocks.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === "sf_channels_setup") return { data: structuredClone(store), error: null };
    if (name === "sf_method_save") {
      const p = args["_p"] as (typeof fixture.methods)[number];
      store.methods.push({ ...p, id: "new-method", used: 0, active: true });
      return { data: "new-method", error: null };
    }
    if (name === "sf_outlet_save") {
      const p = args["_p"] as (typeof fixture.outlets)[number] & { method_access?: boolean };
      if (p["method_access"]) return { data: p["id"], error: null };
      store.outlets.push({
        ...p,
        id: "new-outlet",
        used: 0,
        active: true,
        users: [],
      });
      return { data: "new-outlet", error: null };
    }
    return {
      data: name === "sf_pos_tariff_list" || name === "sf_perm_status" ? [] : null,
      error: null,
    };
  });
});
afterEach(cleanup);
async function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels orgId="isolated" />
    </QueryClientProvider>,
  );
  await screen.findByText("وسائل ومنافذ القبض · 1 وسيلة");
  expect(screen.getByLabelText("بحث وسائل القبض")).toBeVisible();
}
function add() {
  fireEvent.click(screen.getByRole("button", { name: "إضافة وسيلة قبض" }));
  return within(screen.getByRole("dialog"));
}
function fill(d: ReturnType<typeof within>) {
  const method = within(d.getByRole("group", { name: "وسيلة القبض" }));
  fireEvent.change(method.getByLabelText("الرمز"), {
    target: { value: "TEST" },
  });
  fireEvent.change(d.getByLabelText(/اسم الوسيلة المخصص/), {
    target: { value: "وسيلة اختبار فقط" },
  });
  const outlet = within(d.getByRole("group", { name: "بيانات المنفذ · صندوق نقدي" }));
  fireEvent.change(outlet.getByLabelText("الرمز"), {
    target: { value: "TEST-OUT" },
  });
  fireEvent.change(d.getByLabelText("اسم المنفذ"), {
    target: { value: "منفذ جديد" },
  });
}
it("validates both records before one save; type-specific bank/POS/cash fields and no employee grants in dialog", async () => {
  await open();
  const d = add();
  expect(d.queryByLabelText("رقم الجهاز TID")).not.toBeInTheDocument();
  expect(d.queryByLabelText("البنك")).not.toBeInTheDocument();
  expect(d.queryByText("الموظفون المصرح لهم باستخدامه")).not.toBeInTheDocument();
  expect(d.getByRole("button", { name: "حفظ" })).toBeDisabled();
  fireEvent.change(d.getByLabelText("فئة الدفع"), {
    target: { value: "cards" },
  });
  fireEvent.change(d.getByLabelText("نوع الدفع"), {
    target: { value: "debit" },
  });
  fireEvent.change(d.getByLabelText("شبكة البطاقة"), {
    target: { value: "mada" },
  });
  expect(d.getByLabelText("رقم الجهاز TID")).toBeVisible();
  expect(d.queryByLabelText("حساب عجز الصندوق في وافق")).not.toBeInTheDocument();
  fireEvent.change(d.getByLabelText("فئة الدفع"), {
    target: { value: "transfers" },
  });
  fireEvent.change(d.getByLabelText("نوع الدفع"), {
    target: { value: "local" },
  });
  expect(d.getByLabelText("البنك")).toBeVisible();
  expect(d.queryByLabelText("رقم الجهاز TID")).not.toBeInTheDocument();
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_method_save")).toBe(false);
});
it("one save persists both records, preserves grants and reports success only after relationship readback", async () => {
  await open();
  const d = add();
  fill(d);
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.rpc).toHaveBeenCalledWith("sf_outlet_save", {
    _org: "isolated",
    _p: expect.objectContaining({ methods: ["new-method"], kind: "cash_box" }),
  });
  const payload = mocks.rpc.mock.calls.find(([name]) => name === "sf_outlet_save")![1]._p;
  expect(payload).not.toHaveProperty("users");
  expect(mocks.success).toHaveBeenCalledWith(
    "حُفظت وسيلة القبض والمنفذ وتُحقق من ارتباطهما",
    expect.anything(),
  );
  expect(
    mocks.rpc.mock.calls.filter(([name]) => name === "sf_channels_setup").length,
  ).toBeGreaterThanOrEqual(3);
});
it("known outlet failure resumes outlet only, without another method write or false success", async () => {
  const original = mocks.rpc.getMockImplementation()!;
  let fail = true;
  mocks.rpc.mockImplementation(async (name, args) =>
    name === "sf_outlet_save" && fail
      ? ((fail = false), { data: null, error: { code: "P0001", message: "المنفذ غير صالح" } })
      : original(name, args),
  );
  await open();
  const d = add();
  fill(d);
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await screen.findByText(/الوسيلة محفوظة. المنفذ غير صالح/);
  expect(mocks.success).not.toHaveBeenCalled();
  fireEvent.click(d.getByRole("button", { name: "استكمال الحفظ والتحقق" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_method_save")).toHaveLength(1);
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_outlet_save")).toHaveLength(2);
});
it("unknown outlet outcome prevents resubmission and exposes a read-only verification action", async () => {
  const original = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name, args) => {
    if (name === "sf_outlet_save") throw new Error("network failure");
    return original(name, args);
  });
  await open();
  const d = add();
  fill(d);
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await screen.findByText(/الوسيلة محفوظة. network failure/);
  expect(d.getByRole("button", { name: "استكمال الحفظ والتحقق" })).toBeDisabled();
  fireEvent.click(d.getByRole("button", { name: "التحقق من نتيجة الحفظ" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(2));
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_outlet_save")).toHaveLength(1);
  expect(mocks.success).not.toHaveBeenCalled();
});
it("reuses an identical existing method instead of creating a second method", async () => {
  await open();
  const d = add();
  fill(d);
  fireEvent.change(d.getByLabelText(/اسم الوسيلة المخصص/), {
    target: { value: "صندوق مخصص" },
  });
  fireEvent.click(d.getByLabelText("مدرسة اختبار"));
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_method_save")).toHaveLength(0);
  expect(mocks.rpc).toHaveBeenCalledWith("sf_outlet_save", {
    _org: "isolated",
    _p: expect.objectContaining({ methods: ["cash"] }),
  });
});
it("canceled close keeps unsaved input and performs no write", async () => {
  mocks.ask.mockResolvedValue(false);
  await open();
  const d = add();
  fill(d);
  fireEvent.click(d.getByRole("button", { name: "إلغاء" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(d.getByLabelText("اسم المنفذ")).toHaveValue("منفذ جديد");
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_method_save")).toBe(false);
});
it("independent permissions filter branch staff and save existing method/outlet grants only", async () => {
  await open();
  fireEvent.click(screen.getByRole("tab", { name: "صلاحيات القبض" }));
  fireEvent.change(screen.getByLabelText("وسيلة القبض وصلاحياتها"), {
    target: { value: "cash" },
  });
  fireEvent.change(screen.getByLabelText("منفذ صلاحيات الوسيلة"), {
    target: { value: "desk" },
  });
  const section = screen.getByLabelText("وسيلة القبض وصلاحياتها").closest("section")!;
  expect(within(section).queryByLabelText("موظف فرع آخر")).not.toBeInTheDocument();
  fireEvent.click(within(section).getByLabelText("موظف مصرح"));
  fireEvent.click(within(section).getByRole("button", { name: "حفظ الصلاحيات" }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("sf_outlet_save", {
      _org: "isolated",
      _p: { id: "desk", method_access: [{ method_id: "cash", users: [] }] },
    }),
  );
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_method_save")).toBe(false);
});
it("setup failures stay visible without inventing empty channels", async () => {
  mocks.rpc.mockResolvedValue({
    data: null,
    error: { message: "تعذر الاتصال" },
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels orgId="isolated" />
    </QueryClientProvider>,
  );
  await screen.findByText("تعذر الاتصال");
  expect(screen.queryByRole("button", { name: "إضافة وسيلة قبض" })).not.toBeInTheDocument();
});
it("missing relationship readback does not report success and retry only reads saved records", async () => {
  const original = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name, args) => {
    const result = await original(name, args);
    if (name === "sf_channels_setup" && store.outlets.length > 1) {
      result.data.outlets[1].methods = [];
    }
    return result;
  });
  await open();
  const d = add();
  fill(d);
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await screen.findByText(/لم يُثبت الربط بعد/);
  expect(mocks.success).not.toHaveBeenCalled();
  fireEvent.click(d.getByRole("button", { name: "استكمال الحفظ والتحقق" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(2));
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_method_save")).toHaveLength(1);
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_outlet_save")).toHaveLength(1);
});
it("conflicting existing method is refused rather than cloned", async () => {
  await open();
  const d = add();
  fill(d);
  fireEvent.change(d.getByLabelText(/اسم الوسيلة المخصص/), {
    target: { value: "صندوق مخصص" },
  });
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await screen.findByText(/توجد وسيلة بهذا الاسم أو الرمز/);
  expect(
    mocks.rpc.mock.calls.some(([name]) => name === "sf_method_save" || name === "sf_outlet_save"),
  ).toBe(false);
  expect(mocks.success).not.toHaveBeenCalled();
});
it("existing branch grants remain unchanged and block an incompatible outlet move", async () => {
  store.schools.push({ id: "other-branch", name: "فرع آخر" });
  store.outlets[0]!.used = 0;
  await open();
  fireEvent.click(screen.getByRole("button", { name: "إجراءات المنفذ" }));
  fireEvent.click(screen.getByRole("button", { name: "تعديل المنفذ" }));
  const d = within(screen.getByRole("dialog"));
  fireEvent.change(d.getByLabelText("المدرسة أو الفرع"), {
    target: { value: "other-branch" },
  });
  expect(d.getByRole("button", { name: "حفظ" })).toBeDisabled();
  expect(d.getByText(/الفرع المختار لا يتوافق/)).toBeVisible();
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_outlet_save")).toBe(false);
  expect(store.outlets[0]!.users).toEqual(["employee"]);
});

it("POS commission fields are directly available during addition and persist in the existing outlet payload", async () => {
  await open();
  const d = add();
  fill(d);
  fireEvent.change(d.getByLabelText("فئة الدفع"), {
    target: { value: "cards" },
  });
  fireEvent.change(d.getByLabelText("نوع الدفع"), {
    target: { value: "debit" },
  });
  fireEvent.change(d.getByLabelText("شبكة البطاقة"), {
    target: { value: "mada" },
  });
  fireEvent.change(d.getByLabelText("نسبة العمولة %"), {
    target: { value: "2.25" },
  });
  fireEvent.change(d.getByLabelText("عمولة ثابتة لكل عملية"), {
    target: { value: "1.50" },
  });
  fireEvent.change(d.getByLabelText("ضريبة العمولة %"), {
    target: { value: "15" },
  });
  fireEvent.click(d.getByRole("button", { name: "حفظ" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.rpc).toHaveBeenCalledWith("sf_outlet_save", {
    _org: "isolated",
    _p: expect.objectContaining({
      kind: "pos",
      fee_pct: "2.25",
      fee_fixed: "1.50",
      fee_vat_pct: "15",
    }),
  });
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_outlet_save")).toHaveLength(1);
});

it("external tariff register opens the single device editor without a tariff write", async () => {
  Object.assign(store.methods[0]!, {
    base_method: "mada",
    config: { category: "cards", type: "debit", network: "mada" },
  });
  Object.assign(store.outlets[0]!, { kind: "pos", fee_pct: 2 });
  await open();
  expect(screen.getByText("سجل تعرفات نقاط البيع المؤرخة")).toBeVisible();
  expect(screen.queryByRole("button", { name: "إضافة تعرفة" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "فتح نموذج الوسيلة والجهاز" }));
  const d = within(screen.getByRole("dialog"));
  expect(d.getByRole("button", { name: "إضافة تعرفة" })).toBeVisible();
  expect(d.getByLabelText("الجهاز")).toHaveValue("desk");
  expect(
    mocks.rpc.mock.calls.some(
      ([name]) => name === "sf_pos_tariff_save" || name === "sf_pos_tariff_end",
    ),
  ).toBe(false);
});

it("device editor tariff history excludes other devices and retains its original end action", async () => {
  Object.assign(store.methods[0]!, {
    base_method: "mada",
    config: { category: "cards", type: "debit", network: "mada" },
  });
  Object.assign(store.outlets[0]!, { kind: "pos" });
  const original = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name, args) =>
    name === "sf_pos_tariff_list"
      ? {
          data: [
            {
              id: "own-tariff",
              outlet_id: "desk",
              outlet: "منفذ اختبار",
              fee_pct: 2,
              starts: "2026-12-17",
            },
            {
              id: "other-tariff",
              outlet_id: "another",
              outlet: "جهاز آخر غير مختار",
              fee_pct: 9,
              starts: "2026-12-17",
            },
          ],
          error: null,
        }
      : original(name, args),
  );
  await open();
  expect(screen.getByText("سجل تعرفات نقاط البيع المؤرخة")).toBeVisible();
  await screen.findByText("2%");
  expect(screen.queryByRole("button", { name: /^إنهاء$/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "فتح نموذج الوسيلة والجهاز" }));
  const d = within(screen.getByRole("dialog"));
  await waitFor(() => expect(d.getByText("2%")).toBeVisible());
  expect(d.queryByText("جهاز آخر غير مختار")).not.toBeInTheDocument();
  expect(d.getByRole("button", { name: /^إنهاء$/ })).toBeVisible();
  expect(
    mocks.rpc.mock.calls.some(
      ([name]) => name === "sf_pos_tariff_save" || name === "sf_pos_tariff_end",
    ),
  ).toBe(false);
});

it("a method with two outlets displays both and opens the explicitly requested outlet without a write", async () => {
  store.outlets.push({
    ...store.outlets[0]!,
    id: "desk-two",
    code: "OU2",
    name: "منفذ ثانٍ محدد",
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels
        orgId="isolated"
        filters={{ outlet: "desk-two", method: "cash", school: "branch" }}
      />
    </QueryClientProvider>,
  );
  await screen.findByLabelText("السجل المطلوب");
  // The requested record is a labelled section; opening its editor must use that exact outlet.
  const section = screen.getByLabelText("السجل المطلوب");
  expect(section).toHaveTextContent("منفذ ثانٍ محدد");
  expect(screen.getByRole("table", { name: "وسائل القبض ومنافذها" })).toHaveTextContent(
    "منفذ اختبار",
  );
  fireEvent.click(
    within(section).getByRole("button", {
      name: "فتح إعداد الوسيلة أو المنفذ",
    }),
  );
  expect(within(screen.getByRole("dialog")).getByLabelText("اسم المنفذ")).toHaveValue(
    "منفذ ثانٍ محدد",
  );
  expect(
    mocks.rpc.mock.calls.every(([name]) => !["sf_method_save", "sf_outlet_save"].includes(name)),
  ).toBe(true);
});

it("search and school/type/status filters use the current method/outlet table and remain read-only", async () => {
  const change = vi.fn();
  const view = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels orgId="isolated" filters={{ school: "branch" }} onFilters={change} />
    </QueryClientProvider>,
  );
  await screen.findByRole("table", { name: "وسائل القبض ومنافذها" });
  fireEvent.change(screen.getByLabelText("نوع وسيلة القبض"), {
    target: { value: "mada" },
  });
  expect(change).toHaveBeenCalledWith({ type: "mada" });
  view.rerender(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels
        orgId="isolated"
        filters={{ school: "branch", type: "mada" }}
        onFilters={change}
      />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("لا توجد وسائل مطابقة.")).toBeVisible();
  expect(
    mocks.rpc.mock.calls.every(
      ([name]) => !["sf_method_save", "sf_outlet_save", "sf_collect"].includes(name),
    ),
  ).toBe(true);
});

it("a changed outlet marks its navigation draft immediately without saving", async () => {
  const dirty = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CollectionChannels
        orgId="isolated"
        filters={{ outlet: "desk", method: "cash" }}
        onDirty={dirty}
      />
    </QueryClientProvider>,
  );
  const section = await screen.findByLabelText("السجل المطلوب");
  fireEvent.click(
    within(section).getByRole("button", {
      name: "فتح إعداد الوسيلة أو المنفذ",
    }),
  );
  dirty.mockClear();
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("اسم المنفذ"), {
    target: { value: "مسودة فورية" },
  });
  expect(dirty).toHaveBeenCalledWith(true);
  expect(
    mocks.rpc.mock.calls.every(([name]) => !["sf_method_save", "sf_outlet_save"].includes(name)),
  ).toBe(true);
});
