import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ask, askText } from "@/components/confirm";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FileList, Uploader } from "@/components/homework/files";
import { arabicError } from "@/lib/session";
import {
  GRADE_STATUS,
  SUB_STATUS,
  fromLocalInput,
  safeHref,
  schoolTime,
  statusTone,
} from "@/lib/homework";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { useT } from "@/i18n";

type Filter = "all" | "missing" | "late" | "returned" | "to_grade" | "to_publish";

/** Teacher grading screen (editable) or read-only staff view; RLS decides what rows come back. */
export function SubmissionsPanel({ h, editable }: { h: Row; editable: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSelRaw] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const dirty = useRef(false);
  const setSel = async (id: string) => {
    if (id === sel) return;
    if (
      dirty.current &&
      !(await ask(t("ws26.homework_submissions.1238"), {
        ok: t("ws26.homework_submissions.1239"),
      }))
    )
      return;
    dirty.current = false;
    setSelRaw(id);
  };
  const data = useQuery({
    queryKey: ["hw-subs", h["id"]],
    enabled: h["status"] !== "draft",
    queryFn: async () => {
      const [t, s, a, g, f] = await Promise.all([
        db
          .from("homework_targets")
          .select("*, students(full_name, user_id, csmart_no)")
          .eq("homework_id", h["id"]),
        db.from("homework_submissions").select("*").eq("homework_id", h["id"]),
        db.from("homework_attempts").select("*").eq("homework_id", h["id"]).order("attempt_no"),
        db.from("homework_grades").select("*").eq("homework_id", h["id"]),
        db
          .from("homework_submission_files")
          .select("submission_id, attempt_no, files(id, name, storage_path, size_bytes)")
          .not("attempt_no", "is", null),
      ]);
      for (const r of [t, s, a, g]) if (r.error) throw r.error;
      return (t.data as Row[])
        .map((tg) => {
          const sub = (s.data as Row[]).find((x) => x["student_id"] === tg["student_id"]) ?? null;
          const atts = (a.data as Row[]).filter((x) => x["student_id"] === tg["student_id"]);
          return {
            ...tg,
            sub,
            atts,
            grade: (g.data as Row[]).find((x) => x["student_id"] === tg["student_id"]) ?? null,
            files: ((f.data ?? []) as Row[]).filter((x) => sub && x["submission_id"] === sub["id"]),
          } as Row;
        })
        .sort((x, y) =>
          (x["students"]?.["full_name"] ?? "").localeCompare(
            y["students"]?.["full_name"] ?? "",
            "ar",
          ),
        );
    },
  });
  if (h["status"] === "draft")
    return (
      <EmptyState
        title={t("ws26.homework_submissions.1240")}
        hint={t("ws26.homework_submissions.1241")}
      />
    );
  if (data.isLoading) return <LoadingState />;
  if (data.error)
    return <ErrorState message={arabicError(data.error)} onRetry={() => data.refetch()} />;
  // late joiners awaiting a decision (or declined) are not targets yet — they live in the late-joiners panel
  const rows = (data.data ?? []).filter((r) => !["pending", "declined"].includes(r["join_status"]));
  const submitted = (r: Row) => (r["sub"]?.["attempt_count"] ?? 0) > 0;
  const needsGrade = (r: Row) =>
    submitted(r) &&
    r["sub"]["status"] !== "returned" &&
    (!r["grade"] || r["grade"]["status"] === "in_progress" || r["grade"]["needs_review"]);
  const fns: Record<Filter, (r: Row) => boolean> = {
    all: () => true,
    missing: (r) => !submitted(r) && !r["removed_at"],
    late: (r) => r["atts"].some((a: Row) => a["is_late"]),
    returned: (r) => r["sub"]?.["status"] === "returned",
    to_grade: needsGrade,
    to_publish: (r) =>
      r["grade"]?.["status"] === "graded" &&
      !r["grade"]["needs_review"] &&
      (h["kind"] !== "test" || !!r["grade"]["exam_approved_at"]),
  };
  const labels: Record<Filter, string> = {
    all: t("ws26.guidance_referrals.392"),
    missing: t("ws26.homework_export.1157"),
    late: t("ws26.homework_list.1012"),
    returned: t("ws26.homework_submissions.1242"),
    to_grade: t("ws26.homework_list.995"),
    to_publish:
      h["kind"] === "test"
        ? t("ws26.homework_submissions.1243")
        : t("ws26.homework_submissions.1244"),
  };
  const term = search.trim();
  const shown = rows
    .filter(fns[filter])
    .filter((r) => !term || (r["students"]?.["full_name"] ?? "").includes(term));
  const current = rows.find((r) => r["student_id"] === sel) ?? null;
  const idx = shown.findIndex((r) => r["student_id"] === sel);
  const readyCount = rows.filter(fns.to_publish).length;
  const isTest = h["kind"] === "test";
  const report = () => ({
    title: t("ws26.homework_submissions.1245", { p0: h["title"] }),
    filters: [
      [
        h["sections"]?.["grades"]?.["stages"]?.["name"],
        h["sections"]?.["grades"]?.["name"],
        h["sections"]?.["name"] &&
          t("ws26.homework_exam_paper.1018", { p0: h["sections"]["name"] }),
      ]
        .filter(Boolean)
        .join(" — "),
      labels[filter],
      ...(term ? [t("ws26.homework_submissions.1246", { term })] : []),
    ],
  });
  const reportHeaders = [
    t("ws26.guidance_reports.329"),
    t("ws26.homework_submissions.1247"),
    t("ws26.homework_id.220"),
    t("ws26.homework_export.1148"),
    t("ws26.homework_id.189"),
    t("ws26.homework_submissions.1248"),
    t("ws26.homework_submissions.1249"),
    t("ws26.homework_submissions.1250"),
    t("ws26.homework_submissions.1251"),
  ];
  const reportRows = () =>
    shown.map((r) => [
      r["students"]?.["full_name"] ?? "",
      r["students"]?.["csmart_no"] ?? t("ws26.homework_id.217"),
      SUB_STATUS[r["sub"]?.["status"] ?? "none"],
      r["grade"]?.["score"] ?? null,
      h["max_score"],
      GRADE_STATUS[r["grade"]?.["status"] ?? "none"],
      schoolTime(r["grade"]?.["exam_reviewed_at"]),
      schoolTime(r["grade"]?.["exam_approved_at"]),
      schoolTime(r["grade"]?.["published_at"]),
    ]);
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {t("ws26.homework_submissions.1252")}{" "}
          {editable ? t("ws26.homework_submissions.1253") : t("ws26.homework_submissions.1254")}
        </h3>
        {editable && h["max_score"] !== undefined && readyCount > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const names = rows
                .filter(fns.to_publish)
                .map(
                  (r) =>
                    `• ${r["students"]?.["full_name"]}${r["grade"]?.["score"] != null ? ` — ${r["grade"]["score"]}/${h["max_score"]}` : ""}`,
                )
                .join("\n");
              if (
                !(await ask(
                  t("ws26.homework_submissions.1255", {
                    p0: isTest
                      ? t("ws26.homework_submissions.1319")
                      : t("ws26.homework_submissions.1259"),
                    readyCount,
                    names,
                  }),
                  { ok: t("ws26.homework_submissions.1256") },
                ))
              )
                return;
              const { data: n, error } = await db.rpc("publish_results", {
                _hw: h["id"],
                _subs: null,
              });
              if (error) toast.error(arabicError(error));
              else {
                toast.success(t("ws26.homework_submissions.1257", { n }));
                qc.invalidateQueries({ queryKey: ["hw-subs", h["id"]] });
              }
            }}
          >
            {isTest ? t("ws26.homework_submissions.1258") : t("ws26.homework_submissions.1259")} (
            {readyCount})
          </Button>
        )}
      </div>
      <Input
        placeholder={t("ws26.homework_submissions.1260")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-xs"
      />
      {isTest && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportXlsx(report(), reportHeaders, reportRows())}
          >
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void exportPdf(report(), reportHeaders, reportRows()).catch((e) =>
                toast.error(arabicError(e)),
              )
            }
          >
            PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => printReport(report(), reportHeaders, reportRows())}
          >
            {t("ws26.homework_submissions.1261")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(labels) as Filter[]).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={filter === k ? "default" : "outline"}
            onClick={() => setFilter(k)}
          >
            {labels[k]} ({rows.filter(fns[k]).length})
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {shown.length} {t("ws26.homework_id.189")} {rows.length} {t("ws26.classrooms_index.45")}
        {(filter !== "all" || term) && (
          <button
            className="ms-2 text-primary underline"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
          >
            {t("ws26.homework_list.989")}
          </button>
        )}
      </p>
      <ul className="space-y-2 md:hidden">
        {shown.map((r) => {
          const last = r["atts"][r["atts"].length - 1];
          return (
            <li key={r["student_id"]}>
              <button
                className={`w-full rounded-xl border p-3 text-start text-sm ${sel === r["student_id"] ? "border-primary bg-muted/60" : ""}`}
                onClick={() => setSel(r["student_id"])}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{r["students"]?.["full_name"]}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${statusTone(r["sub"]?.["status"] ?? "none")}`}
                  >
                    {SUB_STATUS[r["sub"]?.["status"] ?? "none"]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {last
                    ? `#${last["attempt_no"]} · ${schoolTime(last["submitted_at"])}${last["is_late"] ? t("ws26.extra.late") : ""}`
                    : t("ws26.homework_submissions.1263")}{" "}
                  · {GRADE_STATUS[r["grade"]?.["status"] ?? "none"]}
                  {r["grade"]?.["score"] != null ? ` · ${r["grade"]["score"]}` : ""}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground">
            <tr>
              {[
                t("ws26.guidance_reports.329"),
                t("ws26.homework_id.220"),
                t("ws26.homework_submissions.1264"),
                t("ws26.homework_exam_create.1121"),
              ].map((x) => (
                <th key={x} className="p-2 text-start font-medium">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const last = r["atts"][r["atts"].length - 1];
              const gs = r["grade"]?.["status"] ?? "none";
              return (
                <tr
                  key={r["student_id"]}
                  className={`cursor-pointer border-t hover:bg-muted/40 ${sel === r["student_id"] ? "bg-muted/60" : ""}`}
                  onClick={() => setSel(r["student_id"])}
                >
                  <td className="p-2">
                    {r["students"]?.["full_name"]}
                    {!r["students"]?.["user_id"] && (
                      <span className="ms-1 text-xs text-muted-foreground">
                        {t("ws26.homework_submissions.1265")}
                      </span>
                    )}
                    {r["removed_at"] && (
                      <span className="ms-1 text-xs text-muted-foreground">
                        {t("ws26.homework_submissions.1266")}
                      </span>
                    )}
                    {r["join_status"] === "added" && (
                      <span className="ms-1 text-xs text-muted-foreground">
                        {t("ws26.homework_submissions.1267")}
                      </span>
                    )}
                  </td>
                  <td className="p-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${statusTone(r["sub"]?.["status"] ?? "none")}`}
                    >
                      {SUB_STATUS[r["sub"]?.["status"] ?? "none"]}
                    </span>
                  </td>
                  <td className="p-2 text-xs">
                    {last ? (
                      <>
                        #{last["attempt_no"]} · {schoolTime(last["submitted_at"])}
                        {last["is_late"] && (
                          <span className="text-destructive"> {t("ws26.homework_id.180")}</span>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                    {r["extended_due"] && (
                      <span className="block text-muted-foreground">
                        {t("ws26.homework_submissions.1268")} {schoolTime(r["extended_due"])}
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-xs">
                    {GRADE_STATUS[gs]}
                    {r["grade"]?.["score"] != null && ` · ${r["grade"]["score"]}`}
                    {r["grade"]?.["needs_review"] && (
                      <span className="block text-destructive">
                        {t("ws26.homework_submissions.1269")}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!shown.length && (
        <p className="p-3 text-sm text-muted-foreground">
          {rows.length ? t("ws26.homework_submissions.1270") : t("ws26.homework_submissions.1271")}
        </p>
      )}
      {current && (
        <StudentReview
          key={`${current["student_id"]}-${current["grade"] ? 1 : 0}-${current["sub"]?.["attempt_count"] ?? 0}`}
          h={h}
          r={current}
          editable={editable}
          onDirty={(d) => {
            dirty.current = d;
          }}
          prev={idx > 0 ? () => setSel(shown[idx - 1]?.["student_id"]) : undefined}
          next={
            idx >= 0 && idx < shown.length - 1
              ? () => setSel(shown[idx + 1]?.["student_id"])
              : undefined
          }
          refresh={() => qc.invalidateQueries({ queryKey: ["hw-subs", h["id"]] })}
        />
      )}
    </section>
  );
}

function StudentReview({
  h,
  r,
  editable,
  prev,
  next,
  refresh,
  onDirty,
}: {
  h: Row;
  r: Row;
  editable: boolean;
  onDirty: (d: boolean) => void;
  prev?: (() => void) | undefined;
  next?: (() => void) | undefined;
  refresh: () => void;
}) {
  const t = useT();
  const crit = (h["criteria"] ?? []) as Row[];
  const g = r["grade"];
  const [score, setScore] = useState<string>(g?.["score"]?.toString() ?? "");
  const [cs, setCs] = useState<string[]>(
    crit.map((_, i) => g?.["criteria_scores"]?.[i]?.toString() ?? ""),
  );
  const [fb, setFb] = useState<string>(g?.["feedback"] ?? "");
  const [retReason, setRetReason] = useState("");
  const [extReason, setExtReason] = useState("");
  const [ext, setExt] = useState("");
  const [paperNote, setPaperNote] = useState("");
  const [paperAt, setPaperAt] = useState("");
  const [conflict, setConflict] = useState<Row | null>(null);
  // Baseline = the saved version the inputs were loaded from. When a newer version arrives (own save or another window):
  // untouched inputs follow it; edited inputs are kept and a conflict notice is shown instead of overwriting them.
  const base = useRef<Row | null>(g);
  const vals = (x: Row | null) => ({
    s: x?.["score"]?.toString() ?? "",
    f: x?.["feedback"] ?? "",
    c: crit.map((_, i) => x?.["criteria_scores"]?.[i]?.toString() ?? "").join("|"),
  });
  useEffect(() => {
    if ((g?.["rev"] ?? null) === (base.current?.["rev"] ?? null)) return;
    const b = vals(base.current),
      now = vals(g);
    const untouched = score === b.s && fb === b.f && cs.join("|") === b.c;
    const same = score === now.s && fb === now.f && cs.join("|") === now.c;
    base.current = g;
    if (untouched || same) {
      setScore(now.s);
      setFb(now.f);
      setCs(now.c.split("|").slice(0, crit.length));
      setConflict(null);
    } else setConflict(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g?.["rev"]]);
  const isDirty =
    score !== (g?.["score"]?.toString() ?? "") ||
    fb !== (g?.["feedback"] ?? "") ||
    cs.some((x, i) => x !== (g?.["criteria_scores"]?.[i]?.toString() ?? ""));
  useEffect(() => {
    onDirty(isDirty);
  }, [isDirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const sub = r["sub"];
  const graded = h["max_score"] != null;
  const published = !!g?.["published_at"];
  const isTest = h["kind"] === "test";
  async function call(fn: string, args: Row, ok: string) {
    const { error } = await db.rpc(fn, args);
    if (error) {
      const stale = /rev|stale|تعارض|حديث|جلسة/i.test(error.message ?? "");
      if (stale && sub) {
        // keep the teacher's input on screen; load the newer saved version next to it — nothing is overwritten automatically
        const { data } = await db
          .from("homework_grades")
          .select("*")
          .eq("submission_id", sub["id"])
          .maybeSingle();
        setConflict((data as Row) ?? null);
        toast.error(t("ws26.homework_submissions.1272"));
        return false;
      }
      toast.error(arabicError(error), {
        action: {
          label: t("ws26.homework_submissions.1273"),
          onClick: () => void call(fn, args, ok),
        },
      });
      return false;
    }
    setConflict(null);
    if (fn === "grade_submission")
      base.current = {
        ...(g ?? {}),
        rev: -1,
        score: args["_score"],
        feedback: args["_feedback"] || null,
        criteria_scores: args["_criteria"],
      };
    onDirty(false);
    toast.success(ok);
    refresh();
    return true;
  }
  const gradeArgs = () => ({
    _sub: sub["id"],
    _score: graded && !crit.length ? Number(score) : null,
    _criteria: crit.length ? cs.map(Number) : [],
    _feedback: fb,
    _rev: (conflict ?? g)?.["rev"] ?? null,
  });
  const total = cs.reduce((s, x) => s + (Number(x) || 0), 0);
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">{r["students"]?.["full_name"]}</h4>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={!prev} onClick={prev}>
            {t("ws26.guidance_referrals.404")}
          </Button>
          <Button size="sm" variant="ghost" disabled={!next} onClick={next}>
            {t("ws26.guidance_referrals.405")}
          </Button>
        </div>
      </div>
      {r["atts"].length === 0 && (
        <p className="text-sm text-muted-foreground">{t("ws26.homework_submissions.1274")}</p>
      )}
      {[...r["atts"]].reverse().map((a: Row) => (
        <div key={a["id"]} className="rounded-lg bg-muted/40 p-3 text-sm">
          <p className="text-xs text-muted-foreground">
            {t("ws26.homework_id.177")} {a["attempt_no"]}
            {a["attempt_no"] === sub?.["attempt_count"] &&
              t("ws26.homework_submissions.1275")} ·{" "}
            {a["kind"] === "paper"
              ? t("ws26.homework_submissions.1276")
              : t("ws26.homework_id.179")}{" "}
            · {schoolTime(a["submitted_at"])} {t("ws26.homework_submissions.1277")}{" "}
            {schoolTime(a["due_applied"])}
            {a["is_late"] && <span className="text-destructive"> {t("ws26.homework_id.180")}</span>}
          </p>
          {a["body"] && <p className="mt-1 whitespace-pre-wrap">{a["body"]}</p>}
          {safeHref(a["link_url"]) && (
            <a
              href={safeHref(a["link_url"])!}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-primary underline"
              dir="ltr"
            >
              {a["link_url"]}
            </a>
          )}
          {a["note"] && (
            <p className="text-xs">
              {t("ws26.homework_id.181")} {a["note"]}
            </p>
          )}
          <FileList
            files={r["files"]
              .filter((f: Row) => f["attempt_no"] === a["attempt_no"])
              .map((f: Row) => f["files"])}
          />
        </div>
      ))}
      {g && <FeedbackFiles grade={g} editable={editable} />}
      {g && (
        <p className="text-xs text-muted-foreground">
          {t("ws26.homework_submissions.1278")} {g["attempt_no"]}{" "}
          {t("ws26.homework_submissions.1279")} {g["rubric_version"]} · {GRADE_STATUS[g["status"]]}
        </p>
      )}
      {editable && sub && sub["attempt_count"] > 0 && sub["status"] !== "returned" && (
        <div className="space-y-2">
          {graded &&
            (crit.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {crit.map((c, i) => (
                  <label key={i} className="flex items-center gap-2 text-sm">
                    {c["label"]} (0–{c["max"]})
                    <Input
                      className="w-24"
                      type="number"
                      min={0}
                      max={c["max"]}
                      value={cs[i]}
                      onChange={(e) => setCs(cs.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                  </label>
                ))}
                <p className="text-sm">
                  {t("ws26.homework_submissions.1280")} {total} / {h["max_score"]}
                </p>
              </div>
            ) : (
              <label className="flex items-center gap-2 text-sm">
                {t("ws26.homework_submissions.1281")}
                {h["max_score"]})
                <Input
                  className="w-28"
                  type="number"
                  min={0}
                  max={h["max_score"]}
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                />
              </label>
            ))}
          <Textarea
            rows={3}
            placeholder={t("ws26.homework_submissions.1282")}
            value={fb}
            onChange={(e) => setFb(e.target.value)}
          />
          {conflict && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              <p className="font-medium">{t("ws26.homework_submissions.1283")}</p>
              <p>
                {t("ws26.homework_submissions.1284")} {conflict["score"] ?? "—"}
                {conflict["feedback"] ? ` · «${conflict["feedback"]}»` : ""}
              </p>
              <p>
                {t("ws26.homework_submissions.1285")} {crit.length ? total : score || "—"}
                {fb ? ` · «${fb}»` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const n = vals(conflict);
                    base.current = conflict;
                    setScore(n.s);
                    setFb(n.f);
                    setCs(n.c.split("|").slice(0, crit.length));
                    setConflict(null);
                    onDirty(false);
                    refresh();
                  }}
                >
                  {t("ws26.homework_submissions.1286")}
                </Button>
                <span className="self-center text-xs text-muted-foreground">
                  {t("ws26.homework_submissions.1287")}
                </span>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() =>
                call(
                  "grade_submission",
                  { ...gradeArgs(), _final: !isTest },
                  isTest
                    ? t("ws26.homework_submissions.1288")
                    : published || conflict
                      ? t("ws26.homework_submissions.1289")
                      : t("ws26.homework_submissions.1290"),
                )
              }
            >
              {isTest
                ? t("ws26.homework_submissions.1291")
                : conflict
                  ? t("ws26.homework_submissions.1292")
                  : published
                    ? t("ws26.homework_submissions.1293")
                    : t("ws26.homework_submissions.1294")}
            </Button>
            {isTest && g && !published && !g["needs_review"] && (
              <>
                {!g["exam_reviewed_at"] && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isDirty}
                    onClick={() =>
                      call(
                        "exam_result_action",
                        {
                          _sub: sub["id"],
                          _action: "review",
                          _rev: g["rev"],
                        },
                        t("ws26.homework_submissions.1295"),
                      )
                    }
                  >
                    {t("ws26.homework_submissions.1296")}
                  </Button>
                )}
                {g["exam_reviewed_at"] && !g["exam_approved_at"] && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isDirty}
                    onClick={() =>
                      call(
                        "exam_result_action",
                        {
                          _sub: sub["id"],
                          _action: "approve",
                          _rev: g["rev"],
                        },
                        t("ws26.homework_submissions.1297"),
                      )
                    }
                  >
                    {t("ws26.homework_id.166")}
                  </Button>
                )}
              </>
            )}
            {g?.["status"] === "graded" && !g["needs_review"] && (
              <Button
                size="sm"
                variant="outline"
                disabled={isTest && (!g["exam_approved_at"] || isDirty)}
                onClick={() =>
                  call(
                    "publish_results",
                    { _hw: h["id"], _subs: [sub["id"]] },
                    t("ws26.homework_submissions.1298"),
                  )
                }
              >
                {isTest ? t("ws26.homework_id.168") : t("ws26.homework_submissions.1299")}
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              {isTest
                ? t("ws26.homework_submissions.1300")
                : published
                  ? t("ws26.homework_submissions.1301")
                  : t("ws26.homework_submissions.1302")}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 border-t pt-2">
            <Input
              className="flex-1"
              placeholder={t("ws26.homework_submissions.1303")}
              value={retReason}
              onChange={(e) => setRetReason(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!retReason.trim()}
              onClick={() =>
                call(
                  "return_submission",
                  { _sub: sub["id"], _reason: retReason },
                  t("ws26.homework_submissions.1304"),
                )
              }
            >
              {t("ws26.homework_id.148")}
            </Button>
          </div>
        </div>
      )}
      {editable && !r["removed_at"] && (
        <div className="space-y-2 border-t pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="datetime-local"
              className="w-56"
              value={ext}
              onChange={(e) => setExt(e.target.value)}
              aria-label={t("ws26.homework_submissions.1305")}
            />
            <Input
              className="flex-1"
              placeholder={t("ws26.homework_submissions.1306")}
              value={extReason}
              onChange={(e) => setExtReason(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!ext || !extReason.trim()}
              onClick={() =>
                call(
                  "extend_homework",
                  {
                    _id: h["id"],
                    _student: r["student_id"],
                    _due: fromLocalInput(ext),
                    _reason: extReason,
                  },
                  t("ws26.homework_submissions.1307"),
                )
              }
            >
              {t("ws26.homework_submissions.1308")}
            </Button>
          </div>
          {(h["submission_types"] as string[]).includes("paper") && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="datetime-local"
                className="w-56"
                value={paperAt}
                onChange={(e) => setPaperAt(e.target.value)}
                aria-label={t("ws26.homework_submissions.1309")}
              />
              <Input
                className="flex-1"
                placeholder={t("ws26.homework_submissions.1310")}
                value={paperNote}
                onChange={(e) => setPaperNote(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  call(
                    "record_paper_submission",
                    {
                      _hw: h["id"],
                      _student: r["student_id"],
                      _received: fromLocalInput(paperAt),
                      _note: paperNote,
                    },
                    t("ws26.homework_submissions.1311"),
                  )
                }
              >
                {t("ws26.homework_id.149")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Teacher feedback attachments: stored on the grade; hidden from student/family until the result is published (can_read_file). */
export function FeedbackFiles({ grade, editable }: { grade: Row; editable: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const key = ["fb-files", grade["id"]];
  const q = useQuery({
    queryKey: key,
    queryFn: async () =>
      (
        await db
          .from("files")
          .select("*")
          .eq("source_type", "feedback")
          .eq("source_id", grade["id"])
          .order("created_at")
      ).data as Row[],
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  if (!editable && !q.data?.length) return null;
  return (
    <div className="space-y-1 rounded-lg border border-dashed p-3">
      <p className="text-xs font-semibold">
        {t("ws26.homework_submissions.1312")}{" "}
        {editable && (
          <span className="font-normal text-muted-foreground">
            (
            {grade["published_at"]
              ? t("ws26.homework_submissions.1313")
              : t("ws26.homework_submissions.1314")}
            )
          </span>
        )}
      </p>
      <FileList
        files={q.data ?? []}
        onRemove={
          editable
            ? async (f) => {
                const { error } = await db.rpc("remove_feedback_file", {
                  _file: f["id"],
                });
                if (error) toast.error(arabicError(error));
                else {
                  toast.success(t("ws26.homework_submissions.1315"));
                  refresh();
                }
              }
            : undefined
        }
      />
      {editable && (
        <Uploader
          label={t("ws26.homework_submissions.1316")}
          create={async (f) => {
            const { data, error } = await db.rpc("create_feedback_file", {
              _grade: grade["id"],
              _name: f.name,
              _mime: f.type,
              _size: f.size,
            });
            if (error) throw error;
            return data[0];
          }}
          release={(fid) => db.rpc("remove_feedback_file", { _file: fid })}
          onDone={refresh}
        />
      )}
    </div>
  );
}
