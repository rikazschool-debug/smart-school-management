import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const m = vi.hoisted(() => ({
  catalog: vi.fn(),
  roster: vi.fn(),
  ready: vi.fn(),
  lookup: vi.fn(),
  execute: vi.fn(),
  save: vi.fn(),
  suppliers: vi.fn(),
  registry: vi.fn(),
  supplierLookup: vi.fn(),
  rpc: vi.fn(),
  services: vi.fn(),
  serviceSave: vi.fn(),
  ask: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useSearch: () => ({}), useNavigate: () => m.navigate }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: m.rpc } }));
vi.mock("@/components/confirm", () => ({ ask: m.ask, askText: vi.fn() }));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  getWafeqPhase2Catalog: m.catalog,
  getWafeqPhase2Students: m.roster,
  getWafeqPhase2Readiness: m.ready,
  lookupWafeqStudent: m.lookup,
  executeWafeqStudentContact: m.execute,
  saveWafeqStudentReference: m.save,
  getWafeqPhase2Suppliers: m.suppliers,
  getWafeqRegisteredSuppliers: m.registry,
  lookupWafeqRegisteredSupplier: m.supplierLookup,
  getWafeqPhase2Services: m.services,
  saveWafeqPhase2Service: m.serviceSave,
  approveWafeqPhase2ServiceMatches: vi.fn(),
  syncWafeqStudentReferences: vi.fn(),
  simulateWafeqStudentContact: vi.fn(),
  readWafeqPhase2Simulation: vi.fn(),
  simulateWafeqPhase2: vi.fn(),
  simulateWafeqSupplier: vi.fn(),
}));
import { WafeqPhase2Contacts } from "@/components/integrations/wafeq-phase2";
import { WafeqCustomerMatching } from "@/components/integrations/wafeq-customers";
import { WafeqPhase2ServiceBindings } from "@/components/integrations/wafeq-phase2-services";
const student = {
  id: "s",
  name: "طالب اختبار",
  student_number: "000158",
  national_id: "1000000000",
  guardian_name: "ولي اختبار",
  guardian_national_id: "1000000001",
  phone: "0500000000",
  school: "فرع اختبار",
  match: { state: "ready", reason: "مطابقة متحققة" },
};
beforeEach(() => {
  vi.clearAllMocks();
  m.ask.mockResolvedValue(false);
  m.catalog.mockResolvedValue(JSON.stringify({ studentFieldReady: true }));
  m.roster.mockResolvedValue(JSON.stringify({ total: 1, students: [student] }));
  m.ready.mockResolvedValue({ total: 1, ready: 1, conflicts: 0, missingNumber: 0 });
  m.registry.mockResolvedValue(
    JSON.stringify({ suppliers: [{ id: "supplier", name: "مورد اختبار", code: "SP" }], links: [] }),
  );
  m.rpc.mockResolvedValue({
    data: {
      rows: [{ id: "s", name: "طالب اختبار", suggestions: [], status: "linked", link_id: "link" }],
      total: 1,
      counts: { linked: 1 },
    },
    error: null,
  });
  m.services.mockResolvedValue(JSON.stringify({ schools: [], years: [], links: [] }));
});
afterEach(cleanup);
function mount(node: React.ReactNode) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {node}
    </QueryClientProvider>,
  );
}
function expand(text: string) {
  fireEvent.click(screen.getByText(text, { selector: "summary span" }));
}
it("phase-two matching waits for user request, uses one menu, preserves C-Smart and never writes on preview", async () => {
  mount(<WafeqPhase2Contacts orgId="isolated" connectionId="test" onDirty={vi.fn()} />);
  await waitFor(() => expect(m.ready).toHaveBeenCalled());
  expect(m.roster).not.toHaveBeenCalled();
  // The primary panel opens on entry; no click is needed to reach its controls.
  fireEvent.click(screen.getByRole("button", { name: "معاينة المطابقة" }));
  await waitFor(() =>
    expect(m.roster).toHaveBeenCalledWith({
      data: { orgId: "isolated", connectionId: "test", q: "", offset: 0, preview: true },
    }),
  );
  expect(
    within(
      screen.getByText("الطلاب والعملاء", { selector: "summary span" }).closest("details")!,
    ).queryByRole("table"),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "عرض الطلاب" }));
  expect(await screen.findByText("000158")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "الإجراءات" }));
  expect(await screen.findByRole("button", { name: "حفظ الربط المتحقق" })).toBeVisible();
  expect(screen.getByRole("button", { name: "تعديل المرجع", hidden: true })).not.toBeVisible();
  expect(m.execute).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
  expect(m.lookup).not.toHaveBeenCalled();
});
it("canceling student link confirmation performs no write", async () => {
  mount(<WafeqPhase2Contacts orgId="isolated" connectionId="test" onDirty={vi.fn()} />);
  expand("الطلاب والعملاء");
  fireEvent.click(screen.getByRole("button", { name: "عرض الطلاب" }));
  await screen.findByText("000158");
  fireEvent.click(screen.getByRole("button", { name: "الإجراءات" }));
  fireEvent.click(await screen.findByRole("button", { name: "حفظ الربط المتحقق" }));
  await waitFor(() => expect(m.ask).toHaveBeenCalled());
  expect(m.lookup).not.toHaveBeenCalled();
});
it("supplier creation and local linking remain separate independently confirmed actions", async () => {
  mount(<WafeqPhase2Contacts orgId="isolated" connectionId="test" onDirty={vi.fn()} />);
  expand("الموردون");
  fireEvent.click(screen.getByRole("button", { name: "قراءة سجل الموردين للربط" }));
  await screen.findByText(/مورد اختبار · SP/);
  fireEvent.click(screen.getByRole("button", { name: "الإجراءات" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "الخطوة 2: إنشاء جهة المورد في وافق فقط" }),
  );
  await waitFor(() => expect(m.ask).toHaveBeenCalled());
  expect(m.supplierLookup).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "الخطوة 3: حفظ الربط في ركاز فقط" })).toBeVisible();
});
it("financial matching also hides the roster and keeps only one action menu per student", async () => {
  mount(<WafeqCustomerMatching orgId="isolated" connectionId="test" owner customers={[]} />);
  await waitFor(() => expect(m.rpc).toHaveBeenCalled());
  fireEvent.click(screen.getByText("مطابقة وربط العملاء"));
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "عرض الطلاب" }));
  expect(await screen.findByRole("table")).toBeVisible();
  expect(screen.getAllByRole("button", { name: "الإجراءات" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "فك الربط" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "الإجراءات" }));
  expect(await screen.findByRole("button", { name: "فك الربط" })).toBeVisible();
  expect(m.rpc.mock.calls.every(([name]) => name === "wf_customer_matches")).toBe(true);
});
it("service editor and heavy list start hidden and opening a dialog performs no write", async () => {
  mount(<WafeqPhase2ServiceBindings orgId="isolated" connectionId="test" onDirty={vi.fn()} />);
  await waitFor(() => expect(m.services).toHaveBeenCalled());
  fireEvent.click(screen.getByText(/ربط الخدمات حسب الفرع/, { selector: "summary" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "إضافة ربط خدمة" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByLabelText("المدرسة")).toBeVisible();
  expect(m.serviceSave).not.toHaveBeenCalled();
});
