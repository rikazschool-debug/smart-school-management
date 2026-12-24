import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, Clock3, TrendingUp } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { arabicError } from "@/lib/session";
import { SUB_STATUS, schoolTime, statusTone } from "@/lib/homework";
import { usePageMeta } from "@/lib/page-meta";
import { useT } from "@/i18n";

const Badge = ({ s, map }: { s: string; map: Record<string, string> }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(s)}`}>{map[s] ?? s}</span>
);

/** A student's own homework list (student page, guardian page, child overview). Lives outside the route file so routes stay split. */
export function StudentHomework({
  studentId,
  guardian,
  kind,
}: {
  studentId: string;
  guardian?: boolean;
  kind?: "homework" | "test";
}) {
  const t = useT();
  const [tab, setTab] = useState<"due" | "late" | "done" | "returned" | "all">("due");
  const schoolAppearance = usePageMeta()?.appearance === "school";
  const list = useQuery({
    queryKey: ["hw-student", studentId],
    queryFn: async () => {
      const { data, error } = await db.rpc("student_homework", {
        _student: studentId,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  if (list.isLoading) return <LoadingState />;
  if (list.error)
    return <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />;
  const now = Date.now();
  const rows = (list.data ?? []).filter((r) => !kind || (r["kind"] ?? "homework") === kind);
  const pending = (r: Row) =>
    ["none", "draft"].includes(r["sub_status"]) && !r["removed"] && r["status"] !== "archived";
  const groups = {
    due: rows.filter((r) => pending(r) && new Date(r["effective_due"]).getTime() >= now),
    late: rows.filter((r) => pending(r) && new Date(r["effective_due"]).getTime() < now),
    returned: rows.filter((r) => r["sub_status"] === "returned"),
    done: rows.filter((r) => ["submitted", "resubmitted", "paper"].includes(r["sub_status"])),
    all: rows,
  };
  const labels = {
    due: t("ws26.homework_student_homework.1179"),
    late: t("ws26.homework_student_homework.1180"),
    returned: t("ws26.homework_export.1160"),
    done: t("ws26.homework_student_homework.1181"),
    all: t("ws26.guidance_referrals.392"),
  };
  const published =
    kind === "test" && schoolAppearance ? rows.filter((r) => r["result_published"] === true) : [];
  return (
    <>
      {published.length > 0 && (
        <section
          aria-label={t("ws26.homework_student_homework.1182")}
          className="workspace-feature mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg px-5 py-4 sm:px-7"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t("ws26.homework_student_homework.1182")}</p>
            <p className="mt-1 font-display text-3xl tabular-nums">{published.length}</p>
          </div>
          <TrendingUp aria-hidden className="size-7 shrink-0 text-workspace-feature-accent" />
        </section>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? "default" : "outline"}
            onClick={() => setTab(k)}
          >
            {labels[k]} ({groups[k].length})
          </Button>
        ))}
      </div>
      {!groups[tab].length ? (
        <EmptyState
          title={
            kind === "test"
              ? t("ws26.homework_student_homework.1183")
              : t("ws26.homework_student_homework.1184")
          }
        />
      ) : (
        <ul className={schoolAppearance ? "grid gap-3" : "grid gap-3 md:grid-cols-2"}>
          {groups[tab].map((r) =>
            schoolAppearance ? (
              <li key={r["id"]} className="rounded-lg border bg-card p-4">
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary"
                  >
                    <BookOpen className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="wrap-break-word text-xs text-muted-foreground">{r["subject"]}</p>
                    <Link
                      to="/app/homework/$id"
                      params={{ id: r["id"] }}
                      search={guardian ? { student: studentId } : {}}
                      className="wrap-break-word font-bold hover:text-primary hover:underline"
                    >
                      {r["title"]}
                    </Link>
                  </div>
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    aria-label={t("ws26.homework_student_homework.1185", {
                      p0: r["title"],
                    })}
                    title={t("ws26.homework_student_homework.1185", {
                      p0: r["title"],
                    })}
                  >
                    <Link
                      to="/app/homework/$id"
                      params={{ id: r["id"] }}
                      search={guardian ? { student: studentId } : {}}
                    >
                      <ArrowLeft className="ltr:rotate-180" aria-hidden />
                    </Link>
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
                  <Badge s={r["sub_status"]} map={SUB_STATUS} />
                  <span className="inline-flex items-center gap-1">
                    <Clock3 aria-hidden className="size-3 shrink-0" />
                    {schoolTime(r["effective_due"])}
                    {r["effective_due"] !== r["due_at"] && t("ws26.homework_student_homework.1186")}
                  </span>
                </div>
                {r["last_late"] && (
                  <p className="mt-2 text-xs text-destructive">
                    {t("ws26.homework_student_homework.1187")}
                  </p>
                )}
                {r["removed"] && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("ws26.homework_student_homework.1188")}
                  </p>
                )}
                <p className="mt-2 text-sm">
                  {r["result_published"]
                    ? r["score"] != null
                      ? t("ws26.homework_id.171", {
                          p0: r["score"],
                          p1: r["max_score"],
                        })
                      : t("ws26.homework_student_homework.1189")
                    : r["max_score"] == null
                      ? t("ws26.homework_new.247")
                      : t("ws26.homework_student_homework.1190")}
                </p>
                {r["result_published"] && r["score"] != null && Number(r["max_score"]) > 0 && (
                  <progress
                    className="workspace-score mt-2 block h-1.5 w-full overflow-hidden rounded-full"
                    aria-label={t("ws26.homework_student_homework.1191", {
                      p0: r["title"],
                    })}
                    value={Number(r["score"])}
                    max={Number(r["max_score"])}
                  />
                )}
              </li>
            ) : (
              <li key={r["id"]} className="rounded-2xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to="/app/homework/$id"
                    params={{ id: r["id"] }}
                    search={guardian ? { student: studentId } : {}}
                    className="font-semibold text-primary"
                  >
                    {r["title"]}
                  </Link>
                  <Badge s={r["sub_status"]} map={SUB_STATUS} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {r["kind"] === "test" ? t("ws26.homework_new.256") : t("ws26.homework_new.255")} ·{" "}
                  {r["subject"]}
                </p>
                <p className="mt-2 text-sm">
                  {t("ws26.homework_id.205")} {schoolTime(r["effective_due"])}
                  {r["effective_due"] !== r["due_at"] && t("ws26.homework_student_homework.1186")}
                </p>
                {r["last_late"] && (
                  <p className="text-xs text-destructive">
                    {t("ws26.homework_student_homework.1187")}
                  </p>
                )}
                {r["removed"] && (
                  <p className="text-xs text-muted-foreground">
                    {t("ws26.homework_student_homework.1188")}
                  </p>
                )}
                <p className="mt-1 text-sm">
                  {r["result_published"]
                    ? r["score"] != null
                      ? t("ws26.homework_id.171", {
                          p0: r["score"],
                          p1: r["max_score"],
                        })
                      : t("ws26.homework_student_homework.1189")
                    : r["max_score"] == null
                      ? t("ws26.homework_new.247")
                      : t("ws26.homework_student_homework.1190")}
                </p>
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}
