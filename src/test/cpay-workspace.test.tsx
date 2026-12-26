import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { setLangMemory } from "@/i18n";
import type { CpayWorkspaceData } from "@/lib/cpay-management";

const fns = vi.hoisted(() => ({
  workspace: vi.fn(),
  save: vi.fn(),
  test: vi.fn(),
  check: vi.fn(),
  merchant: vi.fn(),
  inquire: vi.fn(),
}));
vi.mock("@/lib/cpay-merchant.functions", () => ({ cpayMerchantAdmin: fns.merchant }));
vi.mock("@/lib/cpay-management.functions", () => ({
  cpayWorkspace: fns.workspace,
  saveCpayConfiguration: fns.save,
  testCpayConnection: fns.test,
  checkCpayReceivers: fns.check,
  inquireCpayPayment: fns.inquire,
}));
vi.mock("@tanstack/react-start", async (o) => ({
  ...(await o<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { CpayCard, CpayWorkspace } from "@/components/integrations/cpay";

const empty: CpayWorkspaceData = {
  access: "sandbox",
  gateways: [],
  schools: [
    { id: "s1", name: "مدرسة أ", kind: "school" },
    { id: "s2", name: "فرع ب", kind: "branch" },
  ],
  counts: { total: 0, paid: 0, pending: 0, failed: 0, matched: 0 },
  operations: [],
  notifications: [],
  events: [],
};
const op = (id: string, over: Record<string, unknown>) => ({
  id,
  gateway_id: "g1",
  school_id: "s1",
  school_name: "مدرسة أ",
  student_id: "st" + id,
  student_name: "طالب " + id,
  student_number: "900" + id,
  obligation_id: "o",
  fee_kind: "tuition",
  amount: 500,
  currency: "SAR",
  status: "pending",
  transaction_id: "77" + id,
  checkout_url: "https://cpay-stg.classera.com/pay/" + id,
  collection_id: null,
  created_at: "2026-12-22T09:00:00Z",
  updated_at: "2026-12-22T09:00:00Z",
  invoice_no: "INV" + id,
  order_id: Number("77" + id),
  merchant_id: 11,
  cpay_transaction_id: null,
  ...over,
});
const ready: CpayWorkspaceData = {
  ...empty,
  gateways: [
    {
      id: "g1",
      revision: 2,
      last_test_at: "2026-12-22T08:00:00Z",
      last_test_ok: true,
      last_payment_test_at: null,
      last_error: null,
      last_operation_at: "2026-12-22T09:30:00Z",
      created_at: "2026-12-22T07:00:00Z",
      config: {
        name: "C-Pay",
        environment: "test",
        baseUrl: "https://cpay-stg.classera.com",
        signatureProfile: "cpay-hmac-sha256-hex64",
      },
      credentials: { secretKey: true, productKey: true, tokenKey: true },
      receiverBound: false,
      merchants: [
        {
          merchant_id: 11,
          product_id: 7,
          school_id: "s1",
          school_name: "مدرسة أ",
          school_kind: "school",
          merchant_name: "تاجر أ",
          merchant_email: "a@example.test",
          merchant_phone: "+966500000000",
          updated_at: "2026-12-22T07:00:00Z",
          active: false,
          default: false,
        },
      ],
    },
  ],
  counts: { total: 3, paid: 2, pending: 1, failed: 0, matched: 1 },
  operations: [
    op("1", {}),
    op("2", { status: "paid", collection_id: "c2" }),
    op("3", { status: "paid" }),
  ] as CpayWorkspaceData["operations"],
  notifications: [
    {
      guid: "00000000-0000-4000-8000-000000000001",
      request_id: "2",
      gateway_id: "g1",
      status: "paid",
      duplicate: true,
      created_at: "2026-12-22T09:31:00Z",
    },
  ],
  events: [
    {
      id: "e1",
      event: "cpay_connection_test_passed",
      request_id: null,
      gateway_id: "g1",
      actor: "مدير النظام",
      created_at: "2026-12-22T08:00:00Z",
    },
  ],
};
function ui(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
function Page({ start = "overview" }: { start?: string }) {
  return <CpayWorkspace orgId="00000000-0000-4000-8000-000000000011" tab={start} onTab={vi.fn()} />;
}
beforeEach(() => {
  for (const f of Object.values(fns)) f.mockReset();
  fns.workspace.mockResolvedValue(ready);
  setLangMemory("ar");
});
afterEach(() => {
  cleanup();
  setLangMemory("ar");
});

describe("C-Pay connected-service card", () => {
  it("shows logo, status, environment, last test, last payment and last error, and opens management", async () => {
    const manage = vi.fn();
    ui(<CpayCard orgId="00000000-0000-4000-8000-000000000011" onManage={manage} />);
    const card = await screen.findByRole("region", {
      name: "C-Pay – كلاسيرا للدفع الإلكتروني",
    });
    expect(await within(card).findByText("اجتاز آخر اختبار اتصال")).toBeInTheDocument();
    expect(within(card).getByAltText("C-Pay")).toBeInTheDocument();
    fireEvent.error(within(card).getByAltText("C-Pay"));
    expect(within(card).getByRole("img", { name: "C-Pay" })).toHaveTextContent("C-Pay");
    expect(within(card).getByText("البيئة التجريبية (Sandbox)")).toBeInTheDocument();
    for (const label of ["آخر اختبار اتصال:", "آخر عملية دفع:", "آخر خطأ:"])
      expect(within(card).getByText(label)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "إدارة C-Pay" }));
    expect(manage).toHaveBeenCalledTimes(1);
  });
  it("is honest before setup and after a failed test", async () => {
    fns.workspace.mockResolvedValue(empty);
    ui(<CpayCard orgId="00000000-0000-4000-8000-000000000011" onManage={vi.fn()} />);
    expect(await screen.findByText("لم يُعدّ الربط")).toBeInTheDocument();
    expect(screen.getByText("لم يُجرَ بعد")).toBeInTheDocument();
    cleanup();
    fns.workspace.mockResolvedValue({
      ...ready,
      gateways: [
        {
          ...ready.gateways[0]!,
          last_test_ok: false,
          last_error: "رفض C-Pay طلب المصادقة (401)",
        },
      ],
    });
    ui(<CpayCard orgId="00000000-0000-4000-8000-000000000011" onManage={vi.fn()} />);
    expect(await screen.findByText("فشل آخر اختبار اتصال")).toBeInTheDocument();
    expect(screen.getByText("رفض C-Pay طلب المصادقة (401)")).toBeInTheDocument();
  });
  it("explains a refused environment instead of showing a status", async () => {
    fns.workspace.mockRejectedValue(new Error("Test environment only"));
    ui(<CpayCard orgId="00000000-0000-4000-8000-000000000011" onManage={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("البيئة الفعلية غير متاحة هنا");
  });
});

describe("C-Pay management page", () => {
  it("has the six sections and reports the chosen one", async () => {
    const onTab = vi.fn();
    ui(<CpayWorkspace orgId="00000000-0000-4000-8000-000000000011" tab="overview" onTab={onTab} />);
    const tabs = await screen.findByRole("tablist");
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual([
      "نظرة عامة",
      "الاتصال والتجار",
      "روابط الاستقبال",
      "عمليات الدفع",
      "المطابقة المالية",
      "الإشعارات والتدقيق",
    ]);
    fireEvent.click(within(tabs).getByRole("tab", { name: "عمليات الدفع" }));
    expect(onTab).toHaveBeenCalledWith("operations");
    expect(screen.getByText("مطابقة ومسجلة").nextElementSibling).toHaveTextContent("1");
    expect(screen.getAllByText("محفوظ ومشفّر")).toHaveLength(3);
    expect(screen.getByText("غير مفعّل للسداد")).toBeInTheDocument();
  });
  it("starts from an empty state that leads to setup", async () => {
    fns.workspace.mockResolvedValue(empty);
    const onTab = vi.fn();
    ui(<CpayWorkspace orgId="00000000-0000-4000-8000-000000000011" tab="overview" onTab={onTab} />);
    fireEvent.click(await screen.findByRole("button", { name: "إعداد C-Pay التجريبي" }));
    expect(onTab).toHaveBeenCalledWith("settings");
  });
  it("saves a single group connection before linking schools and clears secrets", async () => {
    fns.workspace.mockResolvedValue(empty);
    fns.save.mockResolvedValue({ id: "g1" });
    ui(<Page start="settings" />);
    const button = await screen.findByRole("button", { name: "حفظ الاتصال مشفّرًا" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("معرّف المنتج ProductId"), { target: { value: "7" } });
    for (const el of document.querySelectorAll('input[type="password"]'))
      fireEvent.change(el, { target: { value: "synthetic" } });
    fireEvent.click(button);
    await waitFor(() =>
      expect(fns.save).toHaveBeenCalledExactlyOnceWith({
        data: {
          action: "group",
          orgId: "00000000-0000-4000-8000-000000000011",
          gatewayId: null,
          revision: 0,
          productId: 7,
          secrets: { secretKey: "synthetic", productKey: "synthetic", tokenKey: "synthetic" },
        },
      }),
    );
    await waitFor(() => expect(button).toBeDisabled());
    for (const el of document.querySelectorAll('input[type="password"]'))
      expect(el).toHaveValue("");
    expect(fns.merchant).not.toHaveBeenCalled();
  });
  it("uses shared product on a new branch without revealing or resubmitting the group keys", async () => {
    fns.workspace.mockResolvedValue({
      ...ready,
      gateways: [{ ...ready.gateways[0], sandboxProductId: 7, merchants: [] }],
    });
    fns.save.mockResolvedValue({ id: "g1" });
    ui(<Page start="settings" />);
    expect(await screen.findByRole("button", { name: "اختبار الاتصال" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /فرع ب/ }));
    expect(screen.getByLabelText("معرّف المنتج ProductId")).toHaveAttribute("readonly");
    fireEvent.change(screen.getByLabelText("معرّف التاجر MerchantId"), { target: { value: "13" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعداد التجريبي" }));
    await waitFor(() =>
      expect(fns.save).toHaveBeenCalledWith({
        data: expect.objectContaining({
          schoolId: "s2",
          productId: 7,
          merchantId: 13,
          secrets: { secretKey: "", tokenKey: "", productKey: "" },
        }),
      }),
    );
    expect(fns.merchant).not.toHaveBeenCalled();
  });
  it("offers registration links without any Sandbox credentials and never lists live merchants", async () => {
    fns.workspace.mockResolvedValue(empty);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    ui(<Page start="receivers" />);
    fireEvent.click(await screen.findByRole("button", { name: "نسخ بيانات الاختبار لكلاسيرا" }));
    expect(writeText).toHaveBeenCalledWith(
      "C-Pay | Sandbox\nWebhook URL: https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011\nCallback URL: https://cpay.kalmalki.com/api/public/payments/cpay-test/callback?cpay=sandbox.00000000-0000-4000-8000-000000000011",
    );
    expect(fns.merchant).not.toHaveBeenCalled();
    expect(fns.check).not.toHaveBeenCalled();
  });
  it("saves merchant contact data before keys arrive without sending any credentials", async () => {
    fns.workspace.mockResolvedValue(empty);
    fns.save.mockResolvedValue({ id: "g1" });
    ui(<Page start="settings" />);
    const save = await screen.findByRole("button", {
      name: "حفظ الإعداد التجريبي",
    });
    expect(save).toBeDisabled();
    expect(screen.getByRole("button", { name: "اختبار الاتصال" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "البيئة الفعلية غير متاحة هنا" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("المدرسة أو الفرع"), {
      target: { value: "s2" },
    });
    fireEvent.change(screen.getByLabelText("معرّف التاجر MerchantId"), {
      target: { value: "11" },
    });
    fireEvent.change(screen.getByLabelText("معرّف المنتج ProductId"), {
      target: { value: "7" },
    });
    fireEvent.change(screen.getByLabelText("اسم التاجر"), {
      target: { value: "تاجر ب" },
    });
    const key = screen.getByLabelText("TokenKey للتحقق من الإشعارات") as HTMLInputElement;
    expect(key.type).toBe("password");
    fireEvent.change(key, { target: { value: "typed-token" } });
    expect(save).toBeDisabled();
    fireEvent.change(key, { target: { value: "" } });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    fireEvent.click(save);
    await waitFor(() => expect(fns.save).toHaveBeenCalledTimes(1));
    expect(fns.save.mock.calls[0]![0].data).toEqual({
      orgId: "00000000-0000-4000-8000-000000000011",
      gatewayId: null,
      schoolId: "s2",
      merchantId: 11,
      productId: 7,
      merchantName: "تاجر ب",
      merchantEmail: "",
      merchantPhone: "",
      secrets: { secretKey: "", productKey: "", tokenKey: "" },
    });
    expect(await screen.findByRole("status")).toHaveTextContent("دون تفعيل السداد");
    expect((screen.getByLabelText("TokenKey للتحقق من الإشعارات") as HTMLInputElement).value).toBe(
      "",
    );
  });
  it("shows the server's reason when saving is refused and keeps the form", async () => {
    fns.save.mockRejectedValue(new Error("معرّف التاجر مرتبط بمدرسة أخرى"));
    ui(<Page start="settings" />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "تعديل بيانات التاجر — مدرسة أ",
      }),
    );
    expect((screen.getByLabelText("معرّف التاجر MerchantId") as HTMLInputElement).value).toBe("11");
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعداد التجريبي" }));
    expect(await screen.findByRole("status")).toHaveTextContent("معرّف التاجر مرتبط بمدرسة أخرى");
    expect((screen.getByLabelText("اسم التاجر") as HTMLInputElement).value).toBe("تاجر أ");
  });
  it("runs the connection test only on a complete setup and reports both outcomes", async () => {
    fns.test.mockResolvedValueOnce({ ok: true, text: "" }).mockResolvedValueOnce({
      ok: false,
      text: "رفض C-Pay طلب المصادقة (401)",
    });
    ui(<Page start="settings" />);
    const button = await screen.findByRole("button", {
      name: "اختبار الاتصال",
    });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText(/اجتاز GenerateToken/)).toBeInTheDocument();
    expect(fns.test).toHaveBeenCalledWith({
      data: { orgId: "00000000-0000-4000-8000-000000000011", gatewayId: "g1" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "اختبار الاتصال" }));
    expect(await screen.findByText(/لم يجتز اختبار الاتصال: رفض C-Pay/)).toBeInTheDocument();
  });
  it("keeps the connection test closed until the three keys and a merchant are saved", async () => {
    fns.workspace.mockResolvedValue({
      ...ready,
      gateways: [
        {
          ...ready.gateways[0]!,
          credentials: { secretKey: true, productKey: false, tokenKey: true },
        },
      ],
    });
    ui(<Page start="settings" />);
    expect(await screen.findByRole("button", { name: "اختبار الاتصال" })).toBeDisabled();
    expect(screen.getByText(/يتاح اختبار الاتصال بعد حفظ SecretKey/)).toBeInTheDocument();
  });
  it("lists both receiver URLs, copies them and reports an unpublished host as unreachable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    fns.check.mockResolvedValue({
      callback: { reachable: false, status: null },
      webhook: { reachable: true, status: 503 },
      checkedAt: "2026-12-22T10:00:00Z",
    });
    ui(<Page start="receivers" />);
    expect(
      await screen.findByText(
        "https://cpay.kalmalki.com/api/public/payments/cpay-test/callback?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("لم يُفحص بعد")).toHaveLength(2);
    expect(screen.getByText(/رابطا الإنتاج موحّدان لجميع مدارس المجموعة/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "نسخ — webhook" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "التحقق من الوصول الخارجي" }));
    expect(await screen.findByText("تعذّر الوصول أو لم يُنشر المسار")).toBeInTheDocument();
    expect(screen.getByText("الخادم يستجيب — هذا لا يثبت جاهزية التحصيل")).toBeInTheDocument();
    expect(screen.getByText("503")).toBeInTheDocument();
  });
  it("copies exactly the five saved C-Pay registration values without keys", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    ui(<Page start="receivers" />);
    const button = await screen.findByRole("button", {
      name: "نسخ بيانات التسجيل الخمسة",
    });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        [
          "Merchant Name: تاجر أ",
          "Email Address: a@example.test",
          "Phone Number: +966500000000",
          "Webhook URL: https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011",
          "Callback URL: https://cpay.kalmalki.com/api/public/payments/cpay-test/callback?cpay=sandbox.00000000-0000-4000-8000-000000000011",
        ].join("\n"),
      ),
    );
    expect(writeText.mock.calls[0]![0]).not.toContain("synthetic");
  });
  it("does not invent missing merchant registration contacts", async () => {
    fns.workspace.mockResolvedValue({
      ...ready,
      gateways: [
        {
          ...ready.gateways[0]!,
          merchants: [{ ...ready.gateways[0]!.merchants[0]!, merchant_email: null }],
        },
      ],
    });
    ui(<Page start="receivers" />);
    expect(await screen.findByRole("button", { name: "نسخ بيانات التسجيل الخمسة" })).toBeDisabled();
    expect(screen.getByText(/احفظ اسم التاجر وبريده وهاتفه/)).toBeInTheDocument();
  });
  it("filters payments by text and status, opens pending links safely and inquires only pending payments", async () => {
    fns.inquire.mockResolvedValue({
      ok: true,
      status: "paid",
      duplicate: false,
      text: "",
    });
    ui(<Page start="operations" />);
    expect(await screen.findByText("طالب 1")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(4);
    expect(screen.getAllByText("500.00")).toHaveLength(3);
    expect(screen.getByText("يحتاج مراجعة")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "فتح" });
    expect(link).toHaveAttribute("href", "https://cpay-stg.classera.com/pay/1");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getAllByRole("button", { name: "الاستعلام والمطابقة" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "الاستعلام والمطابقة" }));
    await waitFor(() =>
      expect(fns.inquire).toHaveBeenCalledWith({
        data: { orgId: "00000000-0000-4000-8000-000000000011", requestId: "1" },
      }),
    );
    fireEvent.change(screen.getByLabelText("الحالة"), {
      target: { value: "paid" },
    });
    expect(screen.queryByText("طالب 1")).not.toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("الحالة"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText(/ابحث باسم الطالب/), {
      target: { value: "INV3" },
    });
    expect(screen.getAllByRole("row")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(/ابحث باسم الطالب/), {
      target: { value: "لا يوجد" },
    });
    expect(screen.getByText("لا توجد عمليات C-Pay محفوظة في بيئة الاختبار.")).toBeInTheDocument();
  });
  it("reconciles only paid payments and flags one with no collection", async () => {
    ui(<Page start="reconciliation" />);
    expect(await screen.findByText("طالب 2")).toBeInTheDocument();
    expect(screen.queryByText("طالب 1")).not.toBeInTheDocument();
    expect(screen.getByText("مسجل ومرتبط")).toBeInTheDocument();
    expect(screen.getByText("لا يوجد تحصيل مرتبط")).toBeInTheDocument();
  });
  it("shows a refund for reconciliation without deleting or changing the original collection", async () => {
    fns.workspace.mockResolvedValue({
      ...ready,
      operations: [
        op("4", {
          status: "paid",
          collection_id: "c4",
          provider_status: "refunded",
        }),
      ],
    });
    ui(<Page start="reconciliation" />);
    expect(await screen.findByText("مسترد بالكامل")).toBeInTheDocument();
    expect(screen.getByText("مسجل ومرتبط")).toBeInTheDocument();
  });
  it("shows notifications, replays, audit and the owner-only rule", async () => {
    ui(<Page start="logs" />);
    expect(await screen.findByText("00000000-0000-4000-8000-000000000001")).toBeInTheDocument();
    expect(screen.getByText(/إعادة بدون تكرار التحصيل/)).toBeInTheDocument();
    expect(screen.getByText("نجاح اختبار الاتصال")).toBeInTheDocument();
    expect(screen.getByText("مدير النظام")).toBeInTheDocument();
    expect(screen.getByText(/متاحة لمدير النظام فقط/)).toBeInTheDocument();
  });
  it("renders in English with the same data", async () => {
    setLangMemory("en");
    ui(<Page start="logs" />);
    expect(await screen.findByText("Connection test passed")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Reconciliation" })).toBeInTheDocument();
    expect(screen.getByText("C-Pay – Classera electronic payments")).toBeInTheDocument();
  });
  it("allows all production panels without payment links, key inputs or sandbox actions", async () => {
    fns.workspace.mockResolvedValue({ ...ready, access: "production-read" });
    ui(<CpayWorkspace orgId="00000000-0000-4000-8000-000000000011" />);
    const tabs = await screen.findAllByRole("tab");
    expect(tabs).toHaveLength(6);
    for (const t of tabs) {
      fireEvent.click(t);
      expect(t).toHaveAttribute("aria-selected", "true");
      expect(document.querySelector('input[type="password"], a[href*="classera"]')).toBeNull();
    }
    fireEvent.click(tabs[1]!);
    expect(screen.getByRole("heading", { name: "مدرسة أ" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /فرع ب/ })).toBeInTheDocument();
    expect(screen.getByText(/HMAC/)).toBeInTheDocument();
    fireEvent.click(tabs[2]!);
    expect(screen.getByText(/cpay-test\/webhook/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "نسخ بيانات الاختبار لكلاسيرا" })).toBeEnabled();
    expect(fns.merchant).not.toHaveBeenCalled();
    for (const f of [fns.test, fns.check, fns.save, fns.inquire]) expect(f).not.toHaveBeenCalled();
  });
  it("falls back to an unknown URL section safely", async () => {
    ui(<Page start="not-a-section" />);
    expect(await screen.findByRole("tab", { name: "نظرة عامة" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

describe("C-Pay pre-registration from production", () => {
  it("copies scoped test links without a merchant, keys, saving or a network probe", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    fns.workspace.mockResolvedValue({ ...empty, access: "production-read", merchantSetup: true });
    fns.merchant.mockResolvedValue({ profiles: [] });
    ui(<Page start="receivers" />);
    const button = await screen.findByRole("button", { name: "نسخ بيانات الاختبار لكلاسيرا" });
    const prefix = "https://cpay.kalmalki.com/api/public/payments/cpay-test/";
    for (const name of ["Webhook", "Callback"]) {
      fireEvent.click(screen.getByRole("button", { name: "نسخ — " + name }));
      expect(writeText).toHaveBeenLastCalledWith(
        prefix + name.toLowerCase() + "?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      );
    }
    fireEvent.click(button);
    expect(writeText).toHaveBeenLastCalledWith(
      [
        "C-Pay | Sandbox",
        "Webhook URL: " + prefix + "webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011",
        "Callback URL: " + prefix + "callback?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      ].join("\n"),
    );
    fireEvent.click(screen.getByText(/بيانات التاجر للنسخ فقط/));
    fireEvent.change(screen.getByLabelText("اسم التاجر"), { target: { value: "QA Example" } });
    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), {
      target: { value: "qa@example.invalid" },
    });
    fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "0000" } });
    fireEvent.click(button);
    expect(writeText).toHaveBeenLastCalledWith(
      [
        "Merchant Name: QA Example",
        "Email Address: qa@example.invalid",
        "Phone Number: 0000",
        "C-Pay | Sandbox",
        "Webhook URL: " + prefix + "webhook?cpay=sandbox.00000000-0000-4000-8000-000000000011",
        "Callback URL: " + prefix + "callback?cpay=sandbox.00000000-0000-4000-8000-000000000011",
      ].join("\n"),
    );
    expect(await screen.findAllByText("لم يُضف تاجر")).toHaveLength(2);
    expect(screen.getAllByText(/cpay=group/)).toHaveLength(2);
    expect(screen.getByText(/للتسجيل فقط/)).toBeInTheDocument();
    expect(fns.save).not.toHaveBeenCalled();
    expect(fns.check).not.toHaveBeenCalled();
    expect(fns.merchant).toHaveBeenCalledWith({
      data: { orgId: "00000000-0000-4000-8000-000000000011", action: "list" },
    });
  });
  it("marks unready school connections, preserves school scope and rejects unavailable receivers", async () => {
    fns.workspace.mockResolvedValue({ ...empty, access: "production-read", merchantSetup: true });
    const profile = {
      schoolId: "s1",
      merchantId: 11,
      productId: 22,
      ok: true,
      verified: true,
      receiverReady: true,
      gatewayId: "gw1",
    };
    fns.merchant.mockResolvedValue({
      connection: { productId: 22, ok: true },
      profiles: [profile, { ...profile, schoolId: "s2", gatewayId: "gw2", receiverReady: false }],
    });
    fns.check.mockResolvedValue({
      callback: { reachable: true, confirmed: true, status: 400 },
      webhook: { reachable: true, confirmed: false, status: 503 },
      checkedAt: "2026-12-26T09:15:00Z",
    });
    const org = "00000000-0000-4000-8000-000000000001";
    ui(<CpayWorkspace orgId={org} tab="receivers" onTab={vi.fn()} />);
    expect(await screen.findByText(/webhook[?]cpay=group/)).toHaveTextContent("cpay=group." + org);
    expect(screen.queryByText(/cpay=gw1/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cpay=gw2/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "التحقق من الوصول الخارجي" }));
    expect(await screen.findByText(/لم يتم التحقق من المسارين/)).toBeInTheDocument();
  });
  it("shows exactly one live pair and copies only that group's URLs while school switches remain independent", async () => {
    const org = "00000000-0000-4000-8000-000000000002";
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const schools = Array.from({ length: 4 }, (_, i) => ({
      id: "s" + i,
      name: "School " + i,
      kind: "school",
    }));
    fns.workspace.mockResolvedValue({
      ...empty,
      schools,
      access: "production-read",
      merchantSetup: true,
    });
    fns.merchant.mockResolvedValue({
      connection: { productId: 22, ok: true },
      profiles: schools.map((school, i) => ({
        schoolId: school.id,
        merchantId: 11 + i,
        productId: 22,
        ok: true,
        verified: true,
        receiverReady: true,
        gatewayId: "gw" + i,
        enabled: i === 2,
      })),
    });
    ui(<CpayWorkspace orgId={org} tab="receivers" onTab={vi.fn()} />);
    const button = await screen.findByRole("button", { name: "نسخ رابطَي الإنتاج للمجموعة" });
    expect(screen.getAllByText(/cpay=group/)).toHaveLength(2);
    expect(await screen.findAllByText("الدفع مفعّل")).toHaveLength(1);
    expect(screen.getAllByText("الدفع متوقف")).toHaveLength(3);
    await act(async () => {
      fireEvent.click(button);
    });
    const prefix = "https://cpay.kalmalki.com/api/public/payments/";
    expect(writeText).toHaveBeenCalledWith(
      [
        "C-Pay | Production",
        "Webhook URL: " + prefix + "webhook?cpay=group." + org,
        "Callback URL: " + prefix + "callback?cpay=group." + org,
      ].join("\n"),
    );
    expect(fns.check).not.toHaveBeenCalled();
    expect(fns.save).not.toHaveBeenCalled();
  });
});
