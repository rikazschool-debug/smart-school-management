import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: Record<string, (v?: unknown) => unknown> = {};
    b["middleware"] = () => b;
    b["inputValidator"] = () => b;
    b["handler"] = (fn) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.admin },
}));
import { prepareImportedStudentFees } from "@/lib/wafeq-financial.functions";
const data = {
  studentId: "00000000-0000-4000-8000-000000000001",
  yearId: "00000000-0000-4000-8000-000000000002",
  terms: [1],
  due1: "2027-09-15",
  due2: null,
};
let available: boolean, placed: boolean;
function run() {
  const invoke = prepareImportedStudentFees as unknown as (args: unknown) => Promise<unknown>;
  return invoke({
    data,
    context: {
      supabase: {
        rpc: mocks.rpc,
        from: (table: string) => {
          const q = {
            select: () => q,
            eq: () => q,
            single: async () => ({
              data: available ? { school_id: "school" } : null,
              error: available ? null : { message: "denied" },
            }),
            maybeSingle: async () => ({
              data: table === "enrollments" && placed ? { id: "enrollment" } : null,
              error: null,
            }),
          };
          return q;
        },
      },
    },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  available = true;
  placed = true;
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.admin.mockResolvedValue({ data: { fees: 1, skipped: 1 }, error: null });
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  "https://api.kalmalki.com",
  "https://other.supabase.co",
  "https://czoaudsfbinpkwqsmhrd.supabase.co",
])("saves exact selected terms/dates on authorized backend %s", async (url) => {
  vi.stubEnv("SUPABASE_URL", url);
  expect(await run()).toEqual({ fees: 1, skipped: 1 });
  expect(mocks.admin).toHaveBeenCalledExactlyOnceWith("_student_import_fees", {
    _student: data.studentId,
    _year: data.yearId,
    _terms: [1],
    _due1: "2027-09-15",
    _due2: null,
  });
});
it.each(["can_edit_students", "can_place_students"])(
  "requires caller permission %s before privileged writing",
  async (permission) => {
    mocks.rpc.mockImplementation(async (name) => ({
      data: name !== permission,
      error: null,
    }));
    await expect(run()).rejects.toThrow("غير مصرح");
    expect(mocks.admin).not.toHaveBeenCalled();
  },
);
it("rejects an unavailable student before the privileged writer", async () => {
  available = false;
  await expect(run()).rejects.toThrow("الطالب غير متاح");
  expect(mocks.admin).not.toHaveBeenCalled();
});
it("requires placement in the exact year before writing fees", async () => {
  placed = false;
  await expect(run()).rejects.toThrow("غير مسكّن");
  expect(mocks.admin).not.toHaveBeenCalled();
});
it("reports missing deployment without claiming saved fees or bypassing it", async () => {
  mocks.admin.mockResolvedValue({
    data: null,
    error: { code: "PGRST202", message: "internal" },
  });
  await expect(run()).rejects.toThrow("يلزم تحديث الخدمة");
  expect(mocks.admin).toHaveBeenCalledTimes(1);
});
it("preserves paid/accounting protection errors on retry", async () => {
  mocks.admin.mockResolvedValue({
    data: null,
    error: {
      code: "P0001",
      message: "لا تُعدّل رسومًا عليها سداد أو مرتبطة محاسبيًا",
    },
  });
  await expect(run()).rejects.toThrow("عليها سداد");
});
