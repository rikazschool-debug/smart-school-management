import { useState } from "react";
import { PeoplePicker, usePeopleByIds } from "@/components/people-picker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarCheck } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ask } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { schoolYearsQuery } from "@/lib/school-years";
import { useSchoolYear } from "@/lib/workspace-year";
import { useSession } from "@/lib/session";
import { arabicError } from "@/lib/session";
import { displayAcademicYear } from "@/lib/academic-year";
import { useT, t as tr } from "@/i18n";
import { arrow } from "@/i18n/ws25-fmt";

export const YEAR_STATUS: Record<string, string> = {
  get preparing() {
    return tr("ws25.co.school_years.1");
  },
  get current() {
    return tr("ws25.co.school_years.2");
  },
  get closed() {
    return tr("ws25.co.school_years.3");
  },
};
const TONE: Record<string, string> = {
  preparing: "bg-warning/15 text-warning-foreground",
  current: "bg-success/15 text-success",
  closed: "bg-muted text-muted-foreground",
};

export function YearBadge({ status }: { status: string }) {
  return (
    <span className={"rounded-full px-2 py-0.5 text-xs " + (TONE[status] ?? "bg-muted")}>
      {YEAR_STATUS[status] ?? status}
    </span>
  );
}

export function useSchoolYears(school: string | null | undefined) {
  const { user } = useSession();
  return useQuery(schoolYearsQuery(user.id, school ?? null));
}

/** Year shown on a school's pages: the one in `value`, otherwise the school's approved current year. */
export function YearPicker({
  school,
  value,
  onChange,
}: {
  school: string;
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const t = useT();
  const scope = useSchoolYear(school, value);
  const rows = scope.years;
  const v = scope.year?.id ?? "";
  const sel = rows.find((y) => y["id"] === v);
  if (scope.loading || !rows.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="view-year" className="text-sm font-semibold">
        {t("ws25.co.school_years.4")}
      </label>
      <select
        id="view-year"
        className={selectCls("min-w-[11rem]")}
        value={v}
        onChange={(e) => {
          scope.select(e.target.value);
          onChange(e.target.value);
        }}
      >
        {!v && <option value="">العام المختار غير متاح</option>}
        {rows.map((y) => (
          <option key={y["id"]} value={y["id"]}>
            {displayAcademicYear(y["name"])} — {YEAR_STATUS[y["status"]] ?? ""}
          </option>
        ))}
      </select>
      {sel && <YearBadge status={sel["status"]} />}
    </div>
  );
}

/** The school's current approved year and the one being prepared, with dates and status (read-only). */
export function SchoolYearsStatus({ school, open }: { school: string; open?: string }) {
  const t = useT();
  const q = useSchoolYears(school);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const rows = (q.data ?? []).filter((y) => y["status"] !== "closed");
  const openId = open ?? String((q.data ?? []).find((y) => y["is_current"])?.["id"] ?? "");
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="flex items-center gap-2 font-bold">
          <CalendarCheck className="size-5 text-primary" />
          {t("ws25.co.school_years.5")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.6")}</p>
      </div>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.7")}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((y) => (
            <li
              key={y["id"]}
              className={
                "rounded-xl border p-3 " +
                (y["id"] === openId ? "border-primary ring-1 ring-primary/40" : "")
              }
            >
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {displayAcademicYear(y["name"])} <YearBadge status={y["status"]} />
                {y["id"] === openId && (
                  <span className="text-xs text-primary">{t("ws25.co.school_years.8")}</span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {y["start_date"]} {arrow()} {y["end_date"]}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Owner: each school's status for every group year, and the separate «اعتماد كعام حالي» action. */
export function SchoolYearApprovals({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["org-school-years", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select(
          "id,name,kind,academic_years(id,name,start_date,end_date,status,is_current,available)",
        )
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return data as Row[];
    },
  });
  const approve = async (s: Row, y: Row) => {
    if (
      !(await ask(
        t("ws25.co.school_years.9", {
          p0: displayAcademicYear(y["name"]),
          p1: s["name"],
        }),
        { ok: t("ws25.co.school_years.10") },
      ))
    )
      return;
    const { error } = await db.rpc(
      "school_year_approve" as never,
      { _school: s["id"], _year: y["id"] } as never,
    );
    if (error) return void toast.error(arabicError(error));
    toast.success(t("ws25.co.school_years.11"));
    void qc.invalidateQueries();
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const schools = (q.data ?? []).filter((s) => s["kind"] !== "branch");
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="font-bold">{t("ws25.co.school_years.12")}</h2>
        <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.13")}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-start text-muted-foreground">
              <th className="p-2 text-start">{t("ws25.co.school_years.14")}</th>
              <th className="p-2 text-start">{t("ws25.co.school_years.15")}</th>
            </tr>
          </thead>
          <tbody>
            {schools.map((s) => {
              const ys = ((s["academic_years"] ?? []) as Row[])
                .filter((y) => y["available"])
                .sort((a, b) => String(b["start_date"]).localeCompare(String(a["start_date"])));
              return (
                <tr key={s["id"]} className="border-b align-top">
                  <td className="p-2 font-semibold">{s["name"]}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-2">
                      {ys.length ? (
                        ys.map((y) => (
                          <span
                            key={y["id"]}
                            className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1"
                          >
                            {displayAcademicYear(y["name"])} <YearBadge status={y["status"]} />
                            {y["status"] === "preparing" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7"
                                onClick={() => void approve(s, y)}
                              >
                                {t("ws25.co.school_years.16")}
                              </Button>
                            )}
                          </span>
                        ))
                      ) : (
                        <span className="text-muted-foreground">
                          {t("ws25.co.school_years.17")}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Owner: which grades each school offers in a chosen year. No selection saved = every grade offered. */
export function OfferedGrades({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [school, setSchool] = useState("");
  const [year, setYear] = useState("");
  const [sel, setSel] = useState<string[] | null>(null);
  const schools = useQuery({
    queryKey: ["og-schools", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,kind")
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return (data as Row[]).filter((s) => s["kind"] !== "branch");
    },
  });
  const years = useSchoolYears(school || null);
  const grades = useQuery({
    queryKey: ["og-grades", school],
    enabled: !!school,
    queryFn: async () => {
      const { data, error } = await db
        .from("grades")
        .select("id,name,sort_order,stages(name,sort_order)")
        .eq("school_id", school)
        .eq("available", true);
      if (error) throw error;
      return (data as Row[]).sort(
        (a, b) =>
          (a["stages"]?.sort_order ?? 0) - (b["stages"]?.sort_order ?? 0) ||
          (a["sort_order"] ?? 0) - (b["sort_order"] ?? 0),
      );
    },
  });
  const saved = useQuery({
    queryKey: ["og-saved", year],
    enabled: !!year,
    queryFn: async () => {
      const { data, error } = await db
        .from("school_year_grades" as never)
        .select("grade_id")
        .eq("year_id", year);
      if (error) throw error;
      return (data as Row[]).map((r) => String(r["grade_id"]));
    },
  });
  const all = (grades.data ?? []).map((g) => String(g["id"]));
  const cur = sel ?? (saved.data?.length ? saved.data : all);
  const save = async () => {
    const list = cur.length === all.length ? [] : cur;
    if (!cur.length) return void toast.error(t("ws25.co.school_years.18"));
    const { error } = await db.rpc(
      "school_year_grades_set" as never,
      { _school: school, _year: year, _grades: list } as never,
    );
    if (error) return void toast.error(arabicError(error));
    toast.success(t("ws25.co.school_years.19"));
    setSel(null);
    void qc.invalidateQueries({ queryKey: ["og-saved", year] });
  };
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="font-bold">{t("ws25.co.school_years.20")}</h2>
        <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.21")}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label={t("ws25.co.school_years.14")}
          className={selectCls("min-w-[12rem]")}
          value={school}
          onChange={(e) => {
            setSchool(e.target.value);
            setYear("");
            setSel(null);
          }}
        >
          <option value="">{t("ws25.co.school_years.22")}</option>
          {(schools.data ?? []).map((s) => (
            <option key={s["id"]} value={s["id"]}>
              {s["name"]}
            </option>
          ))}
        </select>
        <select
          aria-label={t("ws25.co.school_years.23")}
          className={selectCls("min-w-[12rem]")}
          value={year}
          disabled={!school}
          onChange={(e) => {
            setYear(e.target.value);
            setSel(null);
          }}
        >
          <option value="">{t("ws25.co.school_years.24")}</option>
          {(years.data ?? [])
            .filter((y) => y["status"] !== "closed")
            .map((y) => (
              <option key={y["id"]} value={y["id"]}>
                {displayAcademicYear(y["name"])} — {YEAR_STATUS[y["status"]] ?? ""}
              </option>
            ))}
        </select>
      </div>
      {school &&
        year &&
        (grades.isLoading || saved.isLoading ? (
          <LoadingState rows={2} />
        ) : !all.length ? (
          <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.25")}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {(grades.data ?? []).map((g) => {
                const id = String(g["id"]);
                const on = cur.includes(id);
                return (
                  <label
                    key={id}
                    className={
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm " +
                      (on ? "border-primary bg-primary/5" : "")
                    }
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setSel(on ? cur.filter((x) => x !== id) : [...cur, id])}
                    />
                    {g["stages"]?.name} — {g["name"]}
                  </label>
                );
              })}
            </div>
            <Button onClick={() => void save()} disabled={sel === null}>
              {t("ws25.co.school_years.26")}
            </Button>
          </>
        ))}
    </section>
  );
}

/** Owner: «صلاحيات الوصول للأعوام السابقة» — per named user, school and closed year: مغلق / عرض فقط / عرض وتعديل (year_access_level, audited). */
const LEVELS: [string, string][] = [
  ["closed", "مغلق"],
  ["view", "عرض فقط"],
  ["edit", "عرض وتعديل"],
];
export function YearAccess({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [school, setSchool] = useState("");
  const [years, setYears] = useState<string[]>([]);
  const [users, setUsers] = useState<string[]>([]);
  const [level, setLevel] = useState("view");
  const schools = useQuery({
    queryKey: ["ya-schools", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,kind")
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return (data as Row[]).filter((s) => s["kind"] !== "branch");
    },
  });
  const ys = useSchoolYears(school || null);
  const closed = (ys.data ?? []).filter((y) => y["status"] === "closed");
  const list = useQuery({
    queryKey: ["ya-list", school],
    enabled: !!school,
    queryFn: async () => {
      const { data, error } = await db
        .from("year_access" as never)
        .select("id,year_id,user_id,allow,can_edit,updated_at,academic_years(name)")
        .eq("school_id", school)
        .not("user_id", "is", null)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Row[];
    },
  });
  const people = usePeopleByIds(
    { purpose: "perm", school: school || null, org },
    (list.data ?? []).map((r) => r["user_id"]).filter(Boolean) as string[],
  );
  const nameOf = (id: string) =>
    (people.data as { user_id: string; full_name: string }[] | undefined)?.find(
      (x) => x.user_id === id,
    )?.full_name ?? t("ws25.co.school_years.27");
  const run = async (yearsArg: string[], user: string, lv: string) => {
    const { error } = await db.rpc(
      "year_access_level" as never,
      { _school: school, _years: yearsArg, _user: user, _level: lv } as never,
    );
    if (error) {
      toast.error(arabicError(error));
      return false;
    }
    void qc.invalidateQueries({ queryKey: ["ya-list", school] });
    void qc.invalidateQueries({ queryKey: ["workspace-years"] });
    return true;
  };
  const submit = async () => {
    if (!years.length) return void toast.error(t("ws25.co.school_years.28"));
    if (!users.length) return void toast.error(t("ws25.co.school_years.29"));
    let okAll = true;
    for (const u of users) okAll = (await run(years, u, level)) && okAll;
    if (okAll) toast.success("حُفظ مستوى الوصول");
  };
  const lvOf = (r: Row) => (!r["allow"] ? "closed" : r["can_edit"] ? "edit" : "view");
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="font-bold">{t("ws25.co.school_years.32")}</h2>
        <p className="text-sm text-muted-foreground">
          كل عام سابق مغلق افتراضيًا على الجميع عدا مدير النظام. امنح الوصول لمستخدم بعينه في مدرسة
          وعام محددين.
        </p>
      </div>
      <select
        aria-label={t("ws25.co.school_years.34")}
        className={selectCls("min-w-[12rem]")}
        value={school}
        onChange={(e) => {
          setSchool(e.target.value);
          setYears([]);
        }}
      >
        <option value="">{t("ws25.co.school_years.22")}</option>
        {(schools.data ?? []).map((s) => (
          <option key={s["id"]} value={s["id"]}>
            {s["name"]}
          </option>
        ))}
      </select>
      {school && (
        <>
          {!closed.length ? (
            <p className="text-sm text-muted-foreground">{t("ws25.co.school_years.35")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {closed.map((y) => {
                const on = years.includes(y["id"]);
                return (
                  <label
                    key={y["id"]}
                    className={
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm " +
                      (on ? "border-primary bg-primary/5" : "")
                    }
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setYears(on ? years.filter((x) => x !== y["id"]) : [...years, y["id"]])
                      }
                    />
                    {displayAcademicYear(y["name"])}
                  </label>
                );
              })}
            </div>
          )}
          <PeoplePicker
            purpose="perm"
            school={school}
            org={org}
            value={users}
            onChange={setUsers}
            label={t("ws25.co.school_years.37")}
          />
          <div role="radiogroup" aria-label="مستوى الوصول" className="flex flex-wrap gap-3 text-sm">
            {LEVELS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="ya-level"
                  checked={level === k}
                  onChange={() => setLevel(k)}
                />
                {l}
              </label>
            ))}
          </div>
          <Button onClick={() => void submit()}>حفظ مستوى الوصول</Button>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="p-2 text-start">{t("ws25.co.school_years.23")}</th>
                  <th className="p-2 text-start">{t("ws25.co.school_years.41")}</th>
                  <th className="p-2 text-start">{t("ws25.co.school_years.42")}</th>
                  <th className="p-2 text-start">{t("ws25.co.school_years.43")}</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((r) => (
                  <tr key={r["id"]} className="border-b">
                    <td className="p-2">{displayAcademicYear(r["academic_years"]?.name ?? "")}</td>
                    <td className="p-2">{nameOf(r["user_id"])}</td>
                    <td className="p-2">
                      <select
                        aria-label="مستوى الوصول"
                        className={selectCls()}
                        value={lvOf(r)}
                        onChange={(e) => void run([r["year_id"]], r["user_id"], e.target.value)}
                      >
                        {LEVELS.map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 text-xs text-muted-foreground">
                      {String(r["updated_at"]).slice(0, 10)}
                    </td>
                  </tr>
                ))}
                {!list.data?.length && (
                  <tr>
                    <td colSpan={4} className="p-3 text-center text-muted-foreground">
                      {t("ws25.co.school_years.48")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
