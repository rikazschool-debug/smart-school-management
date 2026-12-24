import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sanadScope } from "../lib/sanad-scope.server";
import { runSanadTool } from "../lib/sanad-tools.server";

const school = "10000000-0000-4000-8000-000000000001";
const year = "20000000-0000-4000-8000-000000000001";
const student = "30000000-0000-4000-8000-000000000001";
const ctx = {
  schoolId: school,
  yearId: year,
  userId: "owner",
  roleLabel: "مدير النظام",
};
function client({ allowed = true, active = true, available = true } = {}) {
  const filters: Array<[string, string, unknown]> = [];
  const from = vi.fn((table: string) => {
    const result =
      table === "schools"
        ? { id: school, name: "اختبار", org_id: "org", is_active: active }
        : table === "academic_years"
          ? {
              id: year,
              available,
              start_date: "2027-08-01",
              end_date: "2028-07-31",
            }
          : table === "students"
            ? {
                id: student,
                school_id: school,
                full_name: "طالب اختبار",
                is_synthetic: true,
              }
            : [];
    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push([table, column, value]);
        return builder;
      },
      is: (column: string, value: unknown) => {
        filters.push([table, column, value]);
        return builder;
      },
      gte: (column: string, value: unknown) => {
        filters.push([table, `${column}>=`, value]);
        return builder;
      },
      lte: (column: string, value: unknown) => {
        filters.push([table, `${column}<=`, value]);
        return builder;
      },
      maybeSingle: async () => ({ data: result, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({
          data: table === "schools" ? [result] : result,
          error: null,
        }).then(resolve),
    };
    return builder;
  });
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === "year_allowed"
        ? allowed
        : name === "sf_family"
          ? {
              children: [
                {
                  student: {
                    id: student,
                    full_name: "طفل",
                    school_id: school,
                    national_id: "private-national-id",
                    phone: "private-phone",
                  },
                  summary: { remaining: 100 },
                  obligations: [],
                },
                {
                  student: {
                    id: "other",
                    full_name: "ابن فرع آخر",
                    school_id: "another-school",
                  },
                  summary: { remaining: 200 },
                  obligations: [],
                },
              ],
            }
          : null,
    error: null,
  }));
  return { db: { from, rpc } as unknown as SupabaseClient, filters, from, rpc };
}
describe("Sanad selected scope", () => {
  it("minimizes family identity and excludes children outside the selected group", async () => {
    const c = client();
    const r = await runSanadTool(c.db, "family_accounts", {}, { ...ctx, orgId: "org" });
    const output = r.output as {
      count: number;
      children: Array<{ student: Record<string, unknown> }>;
    };
    expect(output.count).toBe(1);
    expect(output.children[0]?.student).toMatchObject({
      id: student,
      name: "طفل",
      schoolId: school,
    });
    expect(JSON.stringify(output)).not.toContain("private-national-id");
    expect(JSON.stringify(output)).not.toContain("private-phone");
    expect(JSON.stringify(output)).not.toContain("ابن فرع آخر");
  });
  it("keeps explicit 2027/2028 date bounds", async () => {
    const { db } = client();
    expect(await sanadScope(db, ctx, null, null, true)).toMatchObject({
      school,
      year,
      start: "2027-08-01",
      end: "2028-07-31",
    });
  });
  it("refuses a school belonging to another group even if the caller can read it", async () => {
    await expect(sanadScope(client().db, { ...ctx, orgId: "other-org" })).rejects.toThrow(
      "المجموعة الحالية",
    );
  });
  it("refuses a different school before reading any records even for an owner", async () => {
    const c = client();
    await expect(sanadScope(c.db, ctx, "10000000-0000-4000-8000-000000000002")).rejects.toThrow(
      "السياق الحالي",
    );
    expect(c.from).not.toHaveBeenCalled();
  });
  it("refuses an explicit year override", async () => {
    const c = client();
    await expect(
      sanadScope(c.db, ctx, school, "20000000-0000-4000-8000-000000000002", true),
    ).rejects.toThrow("العام خارج");
    expect(c.from).not.toHaveBeenCalled();
  });
  it("does not choose a current year when none is selected", async () => {
    await expect(
      sanadScope(client().db, { ...ctx, yearId: null }, null, null, true),
    ).rejects.toThrow("حدد العام");
  });
  it.each([{ active: false }, { available: false }, { allowed: false }])(
    "refuses inactive or unavailable/revoked scope %j",
    async (options) => {
      await expect(sanadScope(client(options).db, ctx, null, null, true)).rejects.toThrow();
    },
  );
  it("filters attendance by the selected year's actual dates", async () => {
    const c = client();
    await runSanadTool(c.db, "student_attendance", { studentId: student }, ctx);
    expect(c.filters).toContainEqual(["attendance_days", "date>=", "2027-08-01"]);
    expect(c.filters).toContainEqual(["attendance_days", "date<=", "2028-07-31"]);
    expect(c.filters).toContainEqual(["attendance_days", "student_id", student]);
  });
  it("reads only a student's active homework targets in the selected year", async () => {
    const c = client();
    await runSanadTool(c.db, "student_homework", { studentId: student }, ctx);
    expect(c.filters).toContainEqual(["homework", "year_id", year]);
    expect(c.filters).toContainEqual(["homework", "homework_targets.student_id", student]);
    expect(c.filters).toContainEqual(["homework", "homework_targets.removed_at", null]);
  });
});
