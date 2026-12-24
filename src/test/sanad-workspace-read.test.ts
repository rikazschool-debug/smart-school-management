import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runSanadTool } from "../lib/sanad-tools.server";

const school = "10000000-0000-4000-8000-000000000001";
const year = "20000000-0000-4000-8000-000000000001";
const teacher = "30000000-0000-4000-8000-000000000001";
const ctx = {
  schoolId: school,
  yearId: year,
  orgId: "org",
  userId: "caller",
  roleLabel: "معلم",
};
function client({
  counselor = true,
  canRefer = false,
  total = 51,
  yearAllowed = true,
  rpcError = false,
} = {}) {
  const filters: Array<[string, string, unknown]> = [];
  const from = vi.fn((table: string) => {
    const row =
      table === "schools"
        ? { id: school, org_id: "org", name: "مدرسة الاختبار", is_active: true }
        : table === "academic_years"
          ? {
              available: true,
              name: "2027/2028",
              start_date: "2027-08-01",
              end_date: "2028-07-31",
            }
          : { id: teacher, full_name: "أحمد" };
    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push([table, column, value]);
        return builder;
      },
      ilike: (column: string, value: unknown) => {
        filters.push([table, column, value]);
        return builder;
      },
      maybeSingle: async () => ({ data: row, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [row], error: null }).then(resolve),
    };
    return builder;
  });
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === "year_allowed"
        ? yearAllowed
        : name === "edu_guidance_me"
          ? { counselor, can_refer: canRefer, stats: true }
          : name === "edu_find"
            ? {
                total,
                rows: [
                  {
                    id: "case",
                    ref_no: "CASE-1",
                    person: "طالب",
                    status: "open",
                    record_date: "2027-09-01",
                    title: "متابعة",
                    plan: { secret: "PRIVATE-PLAN" },
                    description: "PRIVATE-NOTE",
                    national_id: "PRIVATE-ID",
                  },
                ],
              }
            : null,
    error: rpcError && name === "edu_find" ? { message: "internal" } : null,
  }));
  return { db: { from, rpc } as unknown as SupabaseClient, filters, from, rpc };
}
describe("Sanad workspace reads enforce native authority and selected scope", () => {
  it("reads only a selected teacher's active published year timetable", async () => {
    const c = client();
    const r = await runSanadTool(c.db, "teacher_schedule", { teacherId: teacher }, ctx);
    expect(r.view.status).toBe("completed");
    expect(c.filters).toContainEqual(["teachers", "school_id", school]);
    expect(c.filters).toContainEqual(["timetable_slots", "school_id", school]);
    expect(c.filters).toContainEqual(["timetable_slots", "teacher_id", teacher]);
    expect(c.filters).toContainEqual(["timetable_slots", "timetables.year_id", year]);
    expect(c.filters).toContainEqual(["timetable_slots", "timetables.status", "published"]);
    expect(c.filters).toContainEqual(["timetable_slots", "timetables.is_active", true]);
  });
  it("uses the canonical guidance list, exact date filters and source pagination", async () => {
    const c = client();
    const r = await runSanadTool(
      c.db,
      "guidance_records",
      { kind: "case", query: "طالب", offset: 50 },
      ctx,
    );
    expect(c.rpc).toHaveBeenCalledWith("edu_find", {
      _school: school,
      _kind: "case",
      _f: { q: "طالب", from: "2027-08-01", to: "2028-07-31" },
      _offset: 50,
      _limit: 50,
    });
    expect(r.output).toMatchObject({ count: 1, total: 51, nextOffset: null });
    expect(JSON.stringify(r.output)).not.toMatch(/PRIVATE/);
  });
  it.each(["مدير المدرسة", "وكيل", "معلم", "ولي أمر", "طالب"])(
    "does not infer counselor authority from the role label %s",
    async (roleLabel) => {
      const c = client({ counselor: false, canRefer: true });
      await expect(
        runSanadTool(
          c.db,
          "guidance_records",
          { kind: "case", query: "", offset: 0 },
          { ...ctx, roleLabel },
        ),
      ).rejects.toThrow("لا تملك صلاحية");
      expect(c.rpc.mock.calls.some(([name]) => name === "edu_find")).toBe(false);
    },
  );
  it("permits limited referral rows through native authority without private fields", async () => {
    const c = client({ counselor: false, canRefer: true });
    expect(
      (
        await runSanadTool(
          c.db,
          "guidance_records",
          { kind: "referral", query: "", offset: 0 },
          ctx,
        )
      ).view.status,
    ).toBe("completed");
  });
  it("refuses unavailable years before private or timetable reads", async () => {
    const c = client({ yearAllowed: false });
    await expect(
      runSanadTool(c.db, "teacher_schedule", { teacherId: teacher }, ctx),
    ).rejects.toThrow("العام المحدد");
    expect(c.from.mock.calls.some(([table]) => table === "timetable_slots")).toBe(false);
  });
  it("does not disguise native read failure as an empty successful result", async () => {
    await expect(
      runSanadTool(
        client({ rpcError: true }).db,
        "guidance_records",
        { kind: "case", query: "", offset: 0 },
        ctx,
      ),
    ).rejects.toThrow("تعذرت قراءة");
  });
  it("rejects invalid pagination before reading records", async () => {
    const c = client();
    await expect(
      runSanadTool(c.db, "guidance_records", { kind: "case", query: "", offset: -1 }, ctx),
    ).rejects.toThrow();
    expect(c.rpc.mock.calls.some(([name]) => name === "edu_find")).toBe(false);
  });
  it("does not claim an unverified total", async () => {
    await expect(
      runSanadTool(
        client({ total: 0 }).db,
        "guidance_records",
        { kind: "case", query: "", offset: 0 },
        ctx,
      ),
    ).rejects.toThrow("عدد السجلات");
  });
});
