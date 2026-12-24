import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  catalog: vi.fn(),
  roster: vi.fn(),
  lookup: vi.fn(),
  save: vi.fn(),
  simulate: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/integrations/shared", () => ({
  Card: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/lib/wafeq-phase2.functions", () => ({
  executeWafeqStudentContact: mocks.simulate,
  syncWafeqStudentReferences: mocks.save,
  getWafeqPhase2Readiness: async () => ({
    ready: 1,
    total: 1,
    missingAddress: 0,
    missingNumber: 0,
    conflicts: 0,
  }),
  getWafeqRegisteredSuppliers: mocks.roster,
  lookupWafeqRegisteredSupplier: mocks.lookup,
  simulateWafeqStudentContact: mocks.simulate,
  readWafeqPhase2Simulation: mocks.roster,
  getWafeqPhase2Suppliers: mocks.roster,
  getWafeqPhase2Catalog: mocks.catalog,
  getWafeqPhase2Students: mocks.roster,
  lookupWafeqStudent: mocks.lookup,
  saveWafeqStudentReference: mocks.save,
  simulateWafeqPhase2: mocks.simulate,
  simulateWafeqSupplier: mocks.simulate,
}));
import { WafeqPhase2Contacts } from "@/components/integrations/wafeq-phase2";
it("current live-field readiness permits explicit student lookup, never automatic save or contact creation", async () => {
  mocks.catalog.mockResolvedValue(
    JSON.stringify({
      studentFieldReady: true,
      studentFieldId: "cf_hcPjTfApF8cp7TVxyhBjvo",
      studentFieldReason: "حقل نصي لجهات الاتصال يحفظ الأصفار الأولى",
      termFieldReady: true,
      termFieldReason:
        "حقل الفصل الدراسي متحقق؛ يُستخدم فقط الفصل المتاح في تقويم ركاز، ولا يُفعّل الثالث تلقائيًا",
    }),
  );
  mocks.roster.mockResolvedValue(
    JSON.stringify({
      total: 1,
      students: [
        {
          id: "student",
          name: "طالب اختباري",
          school: "مدرسة اختبارية",
          student_number: "000158",
          national_id: "1000000001",
          address: "",
          guardian_name: "ولي أمر اختباري",
          guardian_national_id: "1000000002",
          phone: "0500000000",
        },
      ],
    }),
  );
  mocks.lookup.mockResolvedValue({
    state: "missing",
    reason: "غير موجود بعد اكتمال البحث",
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqPhase2Contacts orgId="org" connectionId="connection" onDirty={vi.fn()} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /^الإجراءات$/ }));
  const lookup = await screen.findByRole("button", { name: /^فحص المطابقة$/ });
  await waitFor(() => expect(lookup).toBeEnabled());
  expect(mocks.lookup).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "حفظ الربط المتحقق" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "إنشاء أو استكمال العميل فعليًا" })).toBeEnabled();
  fireEvent.click(lookup);
  await waitFor(() =>
    expect(mocks.lookup).toHaveBeenCalledWith({
      data: {
        orgId: "org",
        connectionId: "connection",
        studentId: "student",
        save: false,
      },
    }),
  );
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.simulate).not.toHaveBeenCalled();
});
