import { Link } from "@tanstack/react-router";
import { selectCls } from "@/components/ui/native-select";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { arabicError, useSchool } from "@/lib/session";
import { canAuthorHomework } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { ExportBar } from "@/components/homework/export";
import { StudentHomework } from "@/components/homework/student-homework";
import { HW_STATUS, SUB_STATUS, schoolTime, statusTone } from "@/lib/homework";
import { useT } from "@/i18n";
import { useWorkspaceYear } from "@/lib/workspace-year";

export function HomeworkList({
  kind = "homework",
  initialCourse = "",
}: {
  kind?: "homework" | "test";
  initialCourse?: string;
}) {
  const t = useT();
  const ctx = useSchool();
  const permissions = useSchoolPerms(ctx?.schoolId);
  if (!ctx?.schoolId) return <EmptyState title={t("ws26.homework_new.229")} />;
  if (ctx.role === "student") return <StudentList schoolId={ctx.schoolId} kind={kind} />;
  if (ctx.role === "guardian") return <GuardianList schoolId={ctx.schoolId} kind={kind} />;
  if (permissions?.["bt_homework.view"] === false) return <ForbiddenState />;
  return (
    <StaffList
      kind={kind}
      initialCourse={initialCourse}
      schoolId={ctx.schoolId}
      author={canAuthorHomework(ctx.role) && permissions?.["bt_homework.create"] !== false}
    />
  );
}

const Badge = ({ s, map }: { s: string; map: Record<string, string> }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(s)}`}>{map[s] ?? s}</span>
);

function StaffList({
  schoolId,
  author,
  kind,
  initialCourse,
}: {
  schoolId: string;
  author: boolean;
  kind: "homework" | "test";
  initialCourse: string;
}) {
  const t = useT();
  const year = useWorkspaceYear(schoolId)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  const [course, setCourse] = useState(initialCourse);
  const [status, setStatus] = useState("");

  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [course, status, q, kind]);
  const courses = useQuery({
    queryKey: ["hw-courses", schoolId, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("courses")
        .select("id, subjects(name), sections(name)")
        .eq("school_id", schoolId)
        .eq("year_id", year);
      if (error) throw error;
      return data as Row[];
    },
  });
  const list = useQuery({
    queryKey: ["hw-list", schoolId, course, status, q, page, kind, year],
    queryFn: async () => {
      const { data, error } = await db.rpc("homework_list_year", {
        _year: year,
        _school: schoolId,
        _course: course || null,
        _status: status || null,
        _q: q || null,
        _limit: 20,
        _offset: page * 20,
        _kind: kind || null,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const total = Number(list.data?.[0]?.["total"] ?? 0);
  return (
    <>
      <PageHeader
        title={kind === "test" ? t("ws26.homework_id.225") : t("ws26.homework_id.226")}
        desc={author ? t("ws26.homework_list.984") : t("ws26.homework_list.985")}
        action={
          author ? (
            <Button asChild>
              <Link to="/app/homework/new" search={{ kind }}>
                <Plus className="h-4 w-4" />{" "}
                {kind === "test" ? t("ws26.homework_new.238") : t("ws26.homework_list.986")}
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 rounded-xl border bg-card p-3">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Input
            className="h-9 sm:w-64"
            placeholder={t("ws26.homework_list.987")}
            aria-label={t("ws26.homework_list.987")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className={selectCls("w-full sm:w-auto", true)}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            aria-label={t("ws26.results.11")}
          >
            <option value="">{t("ws26.homework_list.988")}</option>
            {courses.data?.map((c) => (
              <option key={c["id"]} value={c["id"]}>
                {c["subjects"]?.["name"]} — {c["sections"]?.["name"]}
              </option>
            ))}
          </select>
          <select
            className={selectCls("w-full sm:w-auto", true)}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label={t("ws26.guidance_reports.330")}
          >
            <option value="">{t("ws26.guidance_programs.543")}</option>
            {Object.entries(HW_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {(q || course || status) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQ("");
                setCourse("");
                setStatus("");
              }}
            >
              {t("ws26.homework_list.989")}
            </Button>
          )}
        </div>
        <div className="mt-3 border-t pt-3">
          {course ? (
            <ExportBar course={course} kinds={["homework", "submissions", "pending", "results"]} />
          ) : (
            <p className="text-xs text-muted-foreground">{t("ws26.homework_list.990")}</p>
          )}
        </div>
      </div>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState
          title={kind === "test" ? t("ws26.homework_list.991") : t("ws26.homework_list.992")}
          hint={author ? t("ws26.homework_list.993") : undefined}
          action={
            author ? (
              <Button asChild variant="outline">
                <Link to="/app/homework/new" search={{ kind }}>
                  <Plus className="h-4 w-4" />{" "}
                  {kind === "test" ? t("ws26.homework_new.238") : t("ws26.homework_list.986")}
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  {[
                    t("ws26.homework_list.994"),
                    t("ws26.guidance_reports.330"),
                    t("ws26.homework_id.101"),
                    t("ws26.homework_id.220"),
                    t("ws26.homework_list.995"),
                    t("ws26.results.1"),
                  ].map((h) => (
                    <th key={h} className="px-4 py-3 text-start font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.map((r) => (
                  <tr key={r["id"]} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        to="/app/homework/$id"
                        params={{ id: r["id"] }}
                        className="font-semibold text-foreground hover:text-primary"
                      >
                        {r["title"]}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {r["kind"] === "test"
                          ? t("ws26.homework_new.256")
                          : t("ws26.homework_new.255")}{" "}
                        · {r["subject"]} — {r["section"]}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge s={r["status"]} map={HW_STATUS} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{schoolTime(r["due_at"])}</td>
                    <td className="px-4 py-3">
                      <Progress done={r["submitted"]} total={r["targets"]} late={r["late"]} />
                    </td>
                    <td className="px-4 py-3">
                      {Number(r["to_grade"]) > 0 ? (
                        <span className="rounded-full bg-warning/20 px-2.5 py-0.5 text-xs font-semibold text-warning-foreground">
                          {r["to_grade"]}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r["max_score"] == null
                        ? t("ws26.homework_list.996")
                        : t("ws26.homework_list.997", {
                            p0: r["published_results"],
                            p1: r["unpublished"]
                              ? t("ws26.homework_list.1317", {
                                  p0: r["unpublished"],
                                })
                              : "",
                          })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {list.data.map((r) => (
              <li key={r["id"]}>
                <Link
                  to="/app/homework/$id"
                  params={{ id: r["id"] }}
                  className="block rounded-xl border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 font-semibold">{r["title"]}</p>
                    <Badge s={r["status"]} map={HW_STATUS} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r["subject"]} — {r["section"]} · {schoolTime(r["due_at"])}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <Progress done={r["submitted"]} total={r["targets"]} late={r["late"]} />
                    {Number(r["to_grade"]) > 0 && (
                      <span className="text-xs font-semibold text-warning-foreground">
                        {t("ws26.homework_list.998")} {r["to_grade"]}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {total > 20 && (
        <div className="mt-3 flex items-center gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t("ws26.guidance_referrals.404")}
          </Button>
          <span>
            {page + 1} / {Math.ceil(total / 20)}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={(page + 1) * 20 >= total}
            onClick={() => setPage(page + 1)}
          >
            {t("ws26.guidance_referrals.405")}
          </Button>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("ws26.homework_list.999")}</p>
    </>
  );
}

function StudentList({ schoolId, kind }: { schoolId: string; kind: "homework" | "test" }) {
  const t = useT();
  const me = useQuery({
    queryKey: ["me-student", schoolId],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      const { data, error } = await db
        .from("students")
        .select("id")
        .eq("school_id", schoolId)
        .eq("user_id", auth.user?.id)
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  if (me.isLoading) return <LoadingState />;
  if (me.error) return <ErrorState message={arabicError(me.error)} onRetry={() => me.refetch()} />;
  if (!me.data) return <EmptyState title={t("ws26.homework_list.1000")} />;
  return (
    <>
      <PageHeader
        title={kind === "test" ? t("ws26.homework_list.1001") : t("ws26.homework_list.1002")}
        desc={kind === "test" ? t("ws26.homework_list.1003") : t("ws26.homework_list.1004")}
      />
      <StudentHomework studentId={me.data["id"]} kind={kind} />
    </>
  );
}

function GuardianList({ schoolId, kind }: { schoolId: string; kind: "homework" | "test" }) {
  const t = useT();
  const kids = useQuery({
    queryKey: ["hw-kids", schoolId],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      const { data, error } = await db
        .from("student_guardians")
        .select("students(id, full_name), guardians!inner(user_id)")
        .eq("school_id", schoolId)
        .eq("verified", true)
        .eq("can_follow", true)
        .eq("guardians.user_id", auth.user?.id);
      if (error) throw error;
      return (data as Row[]).map((r) => r["students"]).filter(Boolean) as Row[];
    },
  });
  const [kid, setKid] = useState("");
  useEffect(() => {
    if (!kid && kids.data?.[0]) setKid(kids.data[0]["id"]);
  }, [kids.data, kid]);
  if (kids.isLoading) return <LoadingState />;
  if (kids.error)
    return <ErrorState message={arabicError(kids.error)} onRetry={() => kids.refetch()} />;
  if (!kids.data?.length)
    return <EmptyState title={t("ws26.results.3")} hint={t("ws26.homework_list.1005")} />;
  return (
    <>
      <PageHeader
        title={kind === "test" ? t("ws26.homework_list.1006") : t("ws26.homework_list.1007")}
        desc={kind === "test" ? t("ws26.homework_list.1008") : t("ws26.homework_list.1009")}
      />
      <ExportBar course={null} kinds={["family"]} note={t("ws26.homework_list.1010")} />
      <div className="mb-4 flex flex-wrap gap-2">
        {kids.data.map((k) => (
          <Button
            key={k["id"]}
            variant={kid === k["id"] ? "default" : "outline"}
            size="sm"
            onClick={() => setKid(k["id"])}
          >
            {k["full_name"]}
          </Button>
        ))}
      </div>
      {kid && <StudentHomework studentId={kid} kind={kind} guardian />}
    </>
  );
}

function Progress({ done, total, late }: { done: unknown; total: unknown; late: unknown }) {
  const t = useT();
  const d = Number(done ?? 0),
    tot = Number(total ?? 0),
    l = Number(late ?? 0);
  const pct = tot ? Math.round((d / tot) * 100) : 0;
  return (
    <div
      className="min-w-32"
      title={t("ws26.homework_list.1011", {
        d,
        t: tot,
        p2: l ? t("ws26.homework_list.1318", { l }) : "",
      })}
    >
      <div className="flex justify-between text-xs">
        <span className="font-semibold">
          {d}/{tot}
        </span>
        {l > 0 && (
          <span className="text-warning-foreground">
            {t("ws26.homework_list.1012")} {l}
          </span>
        )}
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("ws26.homework_list.1013")}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
