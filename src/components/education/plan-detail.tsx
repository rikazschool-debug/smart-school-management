import { OfflineNote } from "./offline-note";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  Printer,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { askText } from "@/components/confirm";
import { EvidenceTab, openEvidenceFile } from "./plan-evidence";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { schoolTime } from "@/lib/homework";
import {
  DEFAULT_SHARE,
  SHARE_LABELS,
  TEACHER_SOURCES,
  type Share,
  type TGoal,
  EDU_AREAS,
  EDU_CATEGORIES,
  EDU_LABELS,
  EDU_PRIORITY,
  EVIDENCE_SOURCES,
  OUTCOMES,
  PHASES,
  PLAN_STATUS,
  baselineText,
  compareMeasures,
  goalDone,
  goalMark,
  isOverdue,
  measureText,
  type EduRecord,
  type Measure,
} from "./model";
import { useT, t as tr } from "@/i18n";
import { arrow } from "@/i18n/ws25-fmt";
import { lazyList } from "@/i18n/ws25";

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(name, args);
  if (r.error) throw r.error;
  return r.data as T;
}
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const EVENT_LABEL: Record<string, string> = {
  get create() {
    return tr("ws25.edu.plan_detail.1");
  },
  get update() {
    return tr("ws25.edu.plan_detail.2");
  },
  get session() {
    return tr("ws25.edu.plan_detail.3");
  },
  get measure() {
    return tr("ws25.edu.plan_detail.4");
  },
  get evidence() {
    return tr("ws25.edu.plan_detail.5");
  },
  get evidence_share() {
    return tr("ws25.edu.plan_detail.6");
  },
  get evidence_unshare() {
    return tr("ws25.edu.plan_detail.7");
  },
  get home_note() {
    return tr("ws25.edu.plan_detail.8");
  },
  get self_note() {
    return tr("ws25.edu.plan_detail.9");
  },
  get mark() {
    return tr("ws25.edu.plan_detail.10");
  },
  get unmark() {
    return tr("ws25.edu.plan_detail.11");
  },
  get follow() {
    return tr("ws25.edu.plan_detail.12");
  },
  get ack() {
    return tr("ws25.edu.plan_detail.13");
  },
};
const goalName = (r: EduRecord, g: number | null) =>
  g === null || g === undefined
    ? tr("ws25.edu.plan_detail.14")
    : tr("ws25.edu.plan_detail.15", { p0: g + 1, p1: r.goals[g] ?? "" });

export function PlanDetail({
  id,
  school,
  schoolName,
  changed,
  openWizard,
}: {
  id: string;
  school: string;
  schoolName?: string | undefined;
  changed: () => void;
  openWizard: (r: EduRecord) => void;
}) {
  const tx = useT();
  const detail = useQuery({
    queryKey: ["edu-detail", id],
    queryFn: () => rpc<EduRecord>("edu_detail", { _id: id }),
  });
  const [busy, setBusy] = useState(false);
  if (detail.isLoading) return <LoadingState />;
  if (detail.error) return <ErrorState message={arabicError(detail.error)} />;
  const r = detail.data;
  if (!r) return null;
  const refresh = async () => {
    changed();
    await detail.refetch();
  };
  if (r.guardian_view)
    return <GuardianPlan r={r} busy={busy} setBusy={setBusy} refresh={refresh} />;
  const live = r.status === "active" || r.status === "review";
  const edit = r.can_edit;
  const fu = r.followups ?? [];
  const ms = r.measures ?? [];
  const ss = r.sessions ?? [];
  const det = r.plan?.goal_details ?? [];
  const actDone = r.goals.filter((_, i) => goalDone(fu, i, "activity")).length;
  const mastered = r.goals.filter((_, i) => goalDone(fu, i, "mastery")).length;
  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await refresh();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function mark(i: number, kind: "activity" | "mastery", done: boolean) {
    let note = "";
    if (!done) {
      const t = await askText(
        tx("ws25.edu.plan_detail.18", {
          p0: kind === "activity" ? tx("ws25.edu.plan_detail.16") : tx("ws25.edu.plan_detail.17"),
          p1: i + 1,
        }),
        { required: true, long: true, ok: tx("ws25.edu.plan_detail.19") },
      );
      if (t === null) return;
      note = t;
    }
    await act(
      () =>
        rpc("edu_mark", {
          _id: r!.id,
          _goal: i,
          _mark: kind,
          _done: done,
          _note: note,
        }),
      done ? tx("ws25.edu.plan_detail.20") : tx("ws25.edu.plan_detail.21"),
    );
  }
  const meta = (t: string) => ({
    title: `${t} — ${r.title}`,
    school: schoolName,
    filters: [r.person, r.course ?? "", PLAN_STATUS[r.status] ?? r.status].filter(Boolean),
  });
  const tdet = (r.plan?.goal_details ?? []) as unknown as Partial<TGoal>[];
  const reportRows = () =>
    (r.kind === "teacher_plan"
      ? [
          [tx("ws25.edu.plan_detail.22"), TEACHER_SOURCES[r.plan?.source ?? ""] ?? ""],
          [
            tx("ws25.edu.plan_detail.23"),
            r.visit
              ? r.visit.visible
                ? `${r.visit.record_date} · ${r.visit.title}`
                : tx("ws25.edu.plan_detail.24")
              : "",
          ],
          [
            tx("ws25.edu.plan_detail.25"),
            (r.plan as { strengths?: string } | undefined)?.strengths ?? "",
          ],
          [tx("ws25.edu.plan_detail.26"), r.plan?.opportunity ?? ""],
          [tx("ws25.edu.plan_detail.27"), r.description],
          [tx("ws25.edu.plan_detail.28"), r.due_date ?? ""],
          ...r.goals.map((g, i) => [
            `${i + 1}. ${g}`,
            [
              tdet[i]?.indicator &&
                tx("ws25.edu.plan_detail.29", {
                  indicator: tdet[i]?.indicator,
                }),
              tdet[i]?.support && tx("ws25.edu.plan_detail.30", { support: tdet[i]?.support }),
              tx("ws25.edu.plan_detail.33", {
                p0: goalDone(fu, i) ? tx("ws25.edu.plan_detail.31") : tx("ws25.edu.plan_detail.32"),
              }),
              tx("ws25.edu.plan_detail.36", {
                p0: goalDone(fu, i, "mastery")
                  ? tx("ws25.edu.plan_detail.34")
                  : tx("ws25.edu.plan_detail.35"),
              }),
            ]
              .filter(Boolean)
              .join(" · "),
          ]),
          ...(r.self_notes ?? []).map((n) => [
            tx("ws25.edu.plan_detail.37", { p0: schoolTime(n.created_at) }),
            n.note,
          ]),
        ]
      : [
          [
            tx("ws25.edu.plan_detail.38"),
            (r.plan?.skills ?? []).join(tx("ws25.edu.plan_detail.39")),
          ],
          [tx("ws25.edu.plan_detail.27"), r.description],
          [tx("ws25.edu.plan_detail.40"), baselineText(r.plan?.baseline)],
          [tx("ws25.edu.plan_detail.28"), r.due_date ?? ""],
          ...r.goals.flatMap((g, i) => {
            const c = compareMeasures(ms.filter((m) => m.goal_index === i));
            return [
              [
                `${i + 1}. ${g}`,
                tx("ws25.edu.plan_detail.41", {
                  p0: goalDone(fu, i)
                    ? tx("ws25.edu.plan_detail.31")
                    : tx("ws25.edu.plan_detail.32"),
                  p1: goalDone(fu, i, "mastery")
                    ? tx("ws25.edu.plan_detail.34")
                    : tx("ws25.edu.plan_detail.35"),
                }),
              ],
              [
                tx("ws25.edu.plan_detail.42", { p0: i + 1 }),
                c.latest
                  ? `${measureText(c.start!)} ${arrow()} ${measureText(c.latest)}${c.change ? ` (${c.change})` : ""}`
                  : tx("ws25.edu.plan_detail.43"),
              ],
            ];
          }),
        ]
    )
      .concat(
        ss.map((x) => [
          tx("ws25.edu.plan_detail.44", { session_date: x.session_date }),
          `${x.activity}${x.achieved ? ` — ${x.achieved}` : ""}`,
        ]),
        [
          [
            tx("ws25.edu.plan_detail.45"),
            r.plan?.outcome ? `${OUTCOMES[r.plan.outcome]} — ${r.plan.outcome_note ?? ""}` : "",
          ],
        ],
      )
      .filter(([, x]) => x) as [string, string][];
  const report = async (fmt: "pdf" | "xlsx" | "print") => {
    const m = meta(EDU_LABELS[r.kind]);
    const h = [tx("ws25.edu.plan_detail.46"), tx("ws25.edu.plan_detail.47")];
    const rows = reportRows();
    if (fmt === "xlsx") exportXlsx(m, h, rows);
    else if (fmt === "pdf") await exportPdf(m, h, rows);
    else printReport(m, h, rows);
  };
  // Blank follow-up sheet: one block of empty rows per goal, to fill by hand during sessions.
  const sheet = async (fmt: "pdf" | "print") => {
    const h = [
      tx("ws25.edu.plan_detail.48"),
      tx("ws25.edu.plan_detail.49"),
      tx("ws25.edu.plan_detail.50"),
      tx("ws25.edu.plan_detail.51"),
      tx("ws25.edu.plan_detail.52"),
    ];
    const rows = r.goals.flatMap((g, i) => [
      [`${i + 1}. ${g}`, "", "", "", ""],
      ["", "", "", "", ""],
      ["", "", "", "", ""],
    ]);
    const m = meta(tx("ws25.edu.plan_detail.53"));
    if (fmt === "pdf") await exportPdf(m, h, rows);
    else printReport(m, h, rows);
  };
  return (
    <div className="space-y-4">
      <OfflineNote />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{r.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {r.person}
            {r.course ? ` · ${r.course}` : ""} ·{" "}
            <span className="rounded bg-secondary px-1.5">{PLAN_STATUS[r.status] ?? r.status}</span>
            {isOverdue(r, today()) && r.status !== "draft" && (
              <span className="ms-2 text-destructive">{tx("ws25.edu.plan_detail.54")}</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {!r.guardian_view && (
            <>
              <Button variant="outline" size="sm" onClick={() => void report("pdf")}>
                <FileDown className="size-4" />
                {tx("ws25.edu.plan_detail.55")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => void report("xlsx")}>
                <FileSpreadsheet className="size-4" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={() => void report("print")}>
                <Printer className="size-4" />
                {tx("ws25.edu.plan_detail.56")}
              </Button>
              {r.goals.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => void sheet("pdf")}>
                  <ClipboardCheck className="size-4" />
                  {tx("ws25.edu.plan_detail.53")}
                </Button>
              )}
            </>
          )}
          {edit && r.status !== "closed" && (
            <Button variant="outline" size="sm" onClick={() => openWizard(r)}>
              {r.status === "draft" ? tx("ws25.edu.plan_detail.57") : tx("ws25.edu.plan_detail.58")}
            </Button>
          )}
        </div>
      </div>
      {edit && <PlanStatusBar r={r} school={school} changed={() => void refresh()} />}
      <Tabs defaultValue="summary" dir="rtl">
        <TabsList className="h-auto w-full flex-wrap justify-start">
          {(
            [
              ["summary", tx("ws25.edu.plan_detail.59")],
              ["goals", tx("ws25.edu.plan_detail.60")],
              ["sessions", tx("ws25.edu.plan_detail.61", { length: ss.length })],
              [
                "evidence",
                tx("ws25.edu.plan_detail.62", {
                  length: (r.evidence ?? []).length,
                }),
              ],
              ["measures", tx("ws25.edu.plan_detail.63", { length: ms.length })],
              r.kind === "teacher_plan"
                ? [
                    "selfnotes",
                    tx("ws25.edu.plan_detail.64", {
                      length: (r.self_notes ?? []).length,
                    }),
                  ]
                : ["guardian", tx("ws25.edu.plan_detail.65")],
              ["log", tx("ws25.edu.plan_detail.66")],
            ] as [string, string][]
          ).map(([k, l]) => (
            <TabsTrigger key={k} value={k}>
              {l}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="summary" className="space-y-3 pt-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <Stat
              label={tx("ws25.edu.plan_detail.16")}
              value={`${actDone} / ${r.goals.length}`}
              hint={tx("ws25.edu.plan_detail.67")}
            />
            <Stat
              label={tx("ws25.edu.plan_detail.17")}
              value={`${mastered} / ${r.goals.length}`}
              hint={tx("ws25.edu.plan_detail.68")}
            />
            <Stat
              label={tx("ws25.edu.plan_detail.69")}
              value={ss.at(-1)?.session_date ?? "—"}
              hint={tx("ws25.edu.plan_detail.70", {
                length: ss.length,
                length_: ms.length,
              })}
            />
          </div>
          {r.kind === "teacher_plan" ? <TeacherFacts r={r} /> : <PlanFacts r={r} />}
          <dl className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
            {(
              [
                [tx("ws25.edu.plan_detail.71"), EDU_CATEGORIES[r.kind][r.category] ?? r.category],
                [EDU_AREAS[r.kind].label, EDU_AREAS[r.kind].options[r.area] ?? ""],
                [tx("ws25.edu.plan_detail.72"), EDU_PRIORITY[r.priority] ?? ""],
                [tx("ws25.edu.plan_detail.73"), r.record_date],
                [tx("ws25.edu.plan_detail.28"), r.due_date ?? ""],
                [tx("ws25.edu.plan_detail.74"), r.actions],
              ] as [string, string][]
            )
              .filter(([, x]) => x)
              .map(([k, x]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="whitespace-pre-wrap">{x}</dd>
                </div>
              ))}
          </dl>
        </TabsContent>
        <TabsContent value="goals" className="space-y-3 pt-3">
          {!live && edit && (
            <p className="text-xs text-muted-foreground">{tx("ws25.edu.plan_detail.75")}</p>
          )}
          {r.goals.map((g, i) => {
            const d = det[i];
            const am = goalMark(fu, i, "activity");
            const mm = goalMark(fu, i, "mastery");
            const hasM = ms.some((m) => m.goal_index === i);
            return (
              <section
                key={i}
                className="space-y-2 rounded-lg border p-3"
                aria-label={tx("ws25.edu.plan_detail.76", { p0: i + 1 })}
              >
                <p className="font-semibold">
                  {i + 1}. {g}
                </p>
                {d && (
                  <p className="text-xs leading-6 text-muted-foreground">
                    {[
                      d.skill && tx("ws25.edu.plan_detail.77", { skill: d.skill }),
                      d.baseline && tx("ws25.edu.plan_detail.78", { baseline: d.baseline }),
                      d.target && tx("ws25.edu.plan_detail.79", { target: d.target }),
                      d.mastery && tx("ws25.edu.plan_detail.80", { mastery: d.mastery }),
                      d.activity && tx("ws25.edu.plan_detail.81", { activity: d.activity }),
                      d.strategy && tx("ws25.edu.plan_detail.82", { strategy: d.strategy }),
                      d.resources &&
                        tx("ws25.edu.plan_detail.83", {
                          resources: d.resources,
                        }),
                      d.owner && tx("ws25.edu.plan_detail.84", { owner: d.owner }),
                      d.verify && tx("ws25.edu.plan_detail.85", { verify: d.verify }),
                      d.start && tx("ws25.edu.plan_detail.86", { start: d.start }),
                      d.review && tx("ws25.edu.plan_detail.87", { review: d.review }),
                      d.end && tx("ws25.edu.plan_detail.88", { end: d.end }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["activity", "mastery"] as const).map((k) => {
                    const m = k === "activity" ? am : mm;
                    const on = m?.completed === true;
                    return (
                      <div
                        key={k}
                        className={`rounded-md border p-2 text-sm ${on ? "border-primary/50 bg-primary/5" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1 font-medium">
                            {on && <CheckCircle2 className="size-4 text-primary" />}
                            {k === "activity"
                              ? tx("ws25.edu.plan_detail.16")
                              : tx("ws25.edu.plan_detail.17")}
                          </span>
                          {edit &&
                            live &&
                            (on ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void mark(i, k, false)}
                              >
                                <RotateCcw className="size-4" />
                                {tx("ws25.edu.plan_detail.89")}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || (k === "mastery" && !hasM)}
                                title={
                                  k === "mastery" && !hasM
                                    ? tx("ws25.edu.plan_detail.90")
                                    : undefined
                                }
                                onClick={() => void mark(i, k, true)}
                              >
                                {tx("ws25.edu.plan_detail.91")}
                              </Button>
                            ))}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {m
                            ? `${on ? tx("ws25.edu.plan_detail.92") : tx("ws25.edu.plan_detail.89")} ${m.actor_name} · ${schoolTime(m.created_at)}${!on ? ` — ${m.note}` : ""}`
                            : k === "mastery" && !hasM
                              ? tx("ws25.edu.plan_detail.93")
                              : tx("ws25.edu.plan_detail.94")}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="text-xs text-muted-foreground">{tx("ws25.edu.plan_detail.95")}</p>
        </TabsContent>
        <TabsContent value="sessions" className="space-y-3 pt-3">
          {edit && live && (
            <SessionForm
              r={r}
              busy={busy}
              submit={(p) =>
                act(
                  () => rpc("edu_session_add", { _id: r.id, _p: p }),
                  tx("ws25.edu.plan_detail.96"),
                )
              }
            />
          )}
          {!ss.length ? (
            <p className="text-sm text-muted-foreground">{tx("ws25.edu.plan_detail.97")}</p>
          ) : (
            <ol className="space-y-2">
              {[...ss].reverse().map((x) => (
                <li key={x.id} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">
                    {x.session_date} · {x.activity}
                  </p>
                  <p className="text-xs text-muted-foreground">{goalName(r, x.goal_index)}</p>
                  {x.achieved && (
                    <p className="mt-1">
                      {tx("ws25.edu.plan_detail.98")} {x.achieved}
                    </p>
                  )}
                  {x.note && (
                    <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{x.note}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {x.actor_name} · {schoolTime(x.created_at)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>
        <TabsContent value="evidence" className="space-y-2 pt-3">
          <p className="text-xs text-muted-foreground">
            {tx("ws25.edu.plan_detail.99")}{" "}
            {(r.plan?.evidence ?? [])
              .map((e) => EVIDENCE_SOURCES[e] ?? e)
              .join(tx("ws25.edu.plan_detail.39")) || "—"}
          </p>
          <EvidenceTab r={r} canAdd={edit && (live || r.status === "ready")} refresh={refresh} />
        </TabsContent>
        <TabsContent value="measures" className="space-y-3 pt-3">
          {edit && (live || r.status === "ready") && (
            <MeasureForm
              r={r}
              busy={busy}
              preOnly={r.status === "ready"}
              submit={(p) =>
                act(
                  () => rpc("edu_measure_add", { _id: r.id, _p: p }),
                  tx("ws25.edu.plan_detail.100"),
                )
              }
            />
          )}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  {[
                    tx("ws25.edu.plan_detail.48"),
                    tx("ws25.edu.plan_detail.101"),
                    tx("ws25.edu.plan_detail.102"),
                    tx("ws25.edu.plan_detail.103"),
                    tx("ws25.edu.plan_detail.104"),
                    tx("ws25.edu.plan_detail.105"),
                  ].map((h) => (
                    <th key={h} className="whitespace-nowrap p-2 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.goals.map((g, i) => {
                  const mine = ms.filter((m) => m.goal_index === i);
                  const c = compareMeasures(mine);
                  return (
                    <tr key={i} className="border-t">
                      <td className="p-2">
                        {i + 1}. {g}
                      </td>
                      <td className="p-2">{det[i]?.target || "—"}</td>
                      <td className="whitespace-nowrap p-2">
                        {c.start ? `${measureText(c.start)} · ${PHASES[c.start.phase]}` : "—"}
                      </td>
                      <td className="whitespace-nowrap p-2">
                        {c.latest ? `${measureText(c.latest)} · ${c.latest.measured_on}` : "—"}
                      </td>
                      <td className="p-2">
                        {c.change ?? (
                          <span className="text-xs text-muted-foreground">{c.reason}</span>
                        )}
                      </td>
                      <td className="p-2">
                        {mine.length} {tx("ws25.edu.plan_detail.106")}
                        {c.latest?.sample
                          ? tx("ws25.edu.plan_detail.107", {
                              sample: c.latest.sample,
                            })
                          : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {ms.length > 0 && (
            <ol className="space-y-1 text-sm">
              {[...ms].reverse().map((m) => (
                <li key={m.id} className="rounded border p-2">
                  <span className="font-medium">
                    {PHASES[m.phase]} · {measureText(m)}
                  </span>{" "}
                  — {m.tool} · {goalName(r, m.goal_index)} · {m.measured_on}
                  <span className="block text-xs text-muted-foreground">
                    {m.actor_name}
                    {m.note ? ` — ${m.note}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>
        <TabsContent value="selfnotes" className="space-y-2 pt-3 text-sm">
          <SelfNotes r={r} busy={busy} act={act} />
        </TabsContent>
        <TabsContent value="guardian" className="space-y-2 pt-3 text-sm">
          <p>
            {r.shared ? tx("ws25.edu.plan_detail.108") : tx("ws25.edu.plan_detail.109")}{" "}
            {tx("ws25.edu.plan_detail.110")}
          </p>
          {r.can_ack && (
            <Button
              variant="outline"
              disabled={busy || !!r.acks?.length}
              onClick={() =>
                void act(
                  () => rpc("edu_ack", { _id: r.id, _rev: r.rev }),
                  tx("ws25.edu.plan_detail.111"),
                )
              }
            >
              <ClipboardCheck className="size-4" />
              {r.acks?.length ? tx("ws25.edu.plan_detail.112") : tx("ws25.edu.plan_detail.113")}
            </Button>
          )}
          {r.shared && (
            <p className="text-xs text-muted-foreground">
              {tx("ws25.edu.plan_detail.114")}{" "}
              {(Object.keys(SHARE_LABELS) as (keyof Share)[])
                .filter((k) => (r.plan?.share ?? DEFAULT_SHARE)[k])
                .map((k) => SHARE_LABELS[k])
                .join(tx("ws25.edu.plan_detail.39"))}{" "}
              {tx("ws25.edu.plan_detail.115")} {(r.evidence ?? []).filter((e) => e.shared).length}
              {tx("ws25.edu.plan_detail.116")}
            </p>
          )}
          {(r.home_notes ?? []).length > 0 && (
            <div className="space-y-1">
              <p className="font-medium">{tx("ws25.edu.plan_detail.117")}</p>
              {(r.home_notes ?? []).map((h) => (
                <p key={h.id} className="rounded bg-muted/40 p-2">
                  {h.note}
                  <span className="block text-xs text-muted-foreground">
                    {h.name} · {schoolTime(h.created_at)}
                  </span>
                </p>
              ))}
            </div>
          )}
          {edit && r.shared && (
            <p className="text-xs text-muted-foreground">
              {r.acks?.length
                ? r.acks
                    .map((a) =>
                      tx("ws25.edu.plan_detail.118", {
                        name: a.name,
                        p1: schoolTime(a.created_at),
                      }),
                    )
                    .join(" · ")
                : tx("ws25.edu.plan_detail.119")}
            </p>
          )}
        </TabsContent>
        <TabsContent value="log" className="pt-3">
          {!(r.events ?? []).length ? (
            <p className="text-sm text-muted-foreground">{tx("ws25.edu.plan_detail.120")}</p>
          ) : (
            <ol className="space-y-2 border-s ps-4 text-sm">
              {(r.events ?? []).map((e, k) => (
                <li key={k}>
                  <p>
                    {EVENT_LABEL[e.action] ?? e.action}
                    {typeof e.details?.["status"] === "string"
                      ? ` — ${PLAN_STATUS[e.details["status"] as string] ?? String(e.details["status"])}`
                      : ""}
                    {typeof e.details?.["goal"] === "number"
                      ? tx("ws25.edu.plan_detail.121", {
                          p0: Number(e.details["goal"]) + 1,
                        })
                      : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {e.actor_name} · {schoolTime(e.created_at)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function SessionForm({
  r,
  busy,
  submit,
}: {
  r: EduRecord;
  busy: boolean;
  submit: (p: Record<string, unknown>) => Promise<void>;
}) {
  const tx = useT();
  const empty = {
    session_date: today(),
    goal_index: "",
    activity: "",
    achieved: "",
    note: "",
  };
  const [v, setV] = useState(empty);
  return (
    <form
      className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        await submit({
          ...v,
          goal_index: v.goal_index === "" ? null : Number(v.goal_index),
        });
        setV(empty);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="ses-date" className="text-xs">
          {tx("ws25.edu.plan_detail.49")}
        </Label>
        <Input
          id="ses-date"
          type="date"
          max={today()}
          value={v.session_date}
          onChange={(e) => setV({ ...v, session_date: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ses-goal" className="text-xs">
          {tx("ws25.edu.plan_detail.48")}
        </Label>
        <select
          id="ses-goal"
          className={selectCls("w-full")}
          value={v.goal_index}
          onChange={(e) => setV({ ...v, goal_index: e.target.value })}
        >
          <option value="">{tx("ws25.edu.plan_detail.14")}</option>
          {r.goals.map((g, i) => (
            <option key={i} value={i}>
              {i + 1}. {g}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ses-act" className="text-xs">
          {tx("ws25.edu.plan_detail.122")}
        </Label>
        <Input
          id="ses-act"
          required
          minLength={2}
          maxLength={1000}
          placeholder={tx("ws25.edu.plan_detail.123")}
          value={v.activity}
          onChange={(e) => setV({ ...v, activity: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ses-ach" className="text-xs">
          {tx("ws25.edu.plan_detail.124")}
        </Label>
        <Input
          id="ses-ach"
          maxLength={2000}
          placeholder={tx("ws25.edu.plan_detail.125")}
          value={v.achieved}
          onChange={(e) => setV({ ...v, achieved: e.target.value })}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="ses-note" className="text-xs">
          {tx("ws25.edu.plan_detail.126")}
        </Label>
        <Textarea
          id="ses-note"
          rows={2}
          maxLength={4000}
          value={v.note}
          onChange={(e) => setV({ ...v, note: e.target.value })}
        />
      </div>
      <Button className="sm:col-span-2 sm:w-fit" disabled={busy || v.activity.trim().length < 2}>
        <Plus className="size-4" />
        {tx("ws25.edu.plan_detail.127")}
      </Button>
    </form>
  );
}

function MeasureForm({
  r,
  busy,
  preOnly,
  submit,
}: {
  r: EduRecord;
  busy: boolean;
  preOnly: boolean;
  submit: (p: Record<string, unknown>) => Promise<void>;
}) {
  const tx = useT();
  const empty = {
    phase: preOnly ? "pre" : "formative",
    goal_index: r.goals.length ? "0" : "",
    scale: "count" as Measure["scale"],
    score: "",
    total: "",
    level: "",
    scale_label: "",
    tool: "",
    sample: "",
    measured_on: today(),
    note: "",
  };
  const [v, setV] = useState(empty);
  const f = (k: keyof typeof v) => ({
    value: String(v[k]),
    onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
  });
  const ok =
    v.tool.trim().length >= 2 &&
    (v.scale === "count"
      ? v.score !== "" &&
        v.total !== "" &&
        Number(v.total) > 0 &&
        Number(v.score) <= Number(v.total) &&
        Number(v.score) >= 0
      : !!v.level.trim());
  return (
    <form
      className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        await submit({
          ...v,
          goal_index: v.goal_index === "" ? null : Number(v.goal_index),
          sample: v.sample || null,
        });
        setV({
          ...empty,
          phase: v.phase,
          goal_index: v.goal_index,
          tool: v.tool,
          total: v.total,
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="ms-phase" className="text-xs">
          {tx("ws25.edu.plan_detail.128")}
        </Label>
        <select id="ms-phase" className={selectCls("w-full")} {...f("phase")}>
          {Object.entries(PHASES)
            .filter(([k]) => !preOnly || k === "pre")
            .map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-goal" className="text-xs">
          {tx("ws25.edu.plan_detail.48")}
        </Label>
        <select id="ms-goal" className={selectCls("w-full")} {...f("goal_index")}>
          {r.goals.map((g, i) => (
            <option key={i} value={i}>
              {i + 1}. {g.slice(0, 50)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-date" className="text-xs">
          {tx("ws25.edu.plan_detail.49")}
        </Label>
        <Input id="ms-date" type="date" max={today()} {...f("measured_on")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-tool" className="text-xs">
          {tx("ws25.edu.plan_detail.129")}
        </Label>
        <Input
          id="ms-tool"
          placeholder={tx("ws25.edu.plan_detail.130")}
          maxLength={300}
          {...f("tool")}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-scale" className="text-xs">
          {tx("ws25.edu.plan_detail.131")}
        </Label>
        <select id="ms-scale" className={selectCls("w-full")} {...f("scale")}>
          <option value="count">{tx("ws25.edu.plan_detail.132")}</option>
          <option value="scale">{tx("ws25.edu.plan_detail.133")}</option>
        </select>
      </div>
      {v.scale === "count" ? (
        <div className="flex items-end gap-2 text-sm">
          <div className="space-y-1">
            <Label htmlFor="ms-score" className="text-xs">
              {tx("ws25.edu.plan_detail.134")}
            </Label>
            <Input id="ms-score" inputMode="decimal" className="w-20" {...f("score")} />
          </div>
          <span className="pb-2">{tx("ws25.edu.plan_detail.135")}</span>
          <div className="space-y-1">
            <Label htmlFor="ms-total" className="text-xs">
              {tx("ws25.edu.plan_detail.136")}
            </Label>
            <Input id="ms-total" inputMode="decimal" className="w-20" {...f("total")} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="ms-level" className="text-xs">
              {tx("ws25.edu.plan_detail.137")}
            </Label>
            <Input id="ms-level" {...f("level")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ms-sl" className="text-xs">
              {tx("ws25.edu.plan_detail.138")}
            </Label>
            <Input id="ms-sl" placeholder="1–4" {...f("scale_label")} />
          </div>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="ms-sample" className="text-xs">
          {tx("ws25.edu.plan_detail.139")}
        </Label>
        <Input id="ms-sample" inputMode="numeric" {...f("sample")} />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="ms-note" className="text-xs">
          {tx("ws25.edu.plan_detail.140")}
        </Label>
        <Input id="ms-note" maxLength={1000} {...f("note")} />
      </div>
      <Button className="sm:col-span-3 sm:w-fit" disabled={busy || !ok}>
        <Plus className="size-4" />
        {tx("ws25.edu.plan_detail.141")}
      </Button>
      <p className="text-xs text-muted-foreground sm:col-span-3">
        {tx("ws25.edu.plan_detail.142")}
      </p>
    </form>
  );
}

const NEXT: Record<string, [string, string] | undefined> = {
  ready: lazyList<[string, string]>(["active", "ws25.manual.nxt1"]),
  active: lazyList<[string, string]>(["review", "ws25.manual.nxt2"]),
  review: lazyList<[string, string]>(["active", "ws25.manual.nxt3"]),
};
export function PlanStatusBar({
  r,
  school,
  changed,
}: {
  r: EduRecord;
  school: string;
  changed: () => void;
}) {
  const tx = useT();
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [o, setO] = useState({ outcome: "", outcome_note: "", next_step: "" });
  async function move(status: string, extra: Record<string, string> = {}) {
    setBusy(true);
    try {
      await rpc("edu_save", {
        _school: school,
        _id: r.id,
        _rev: r.rev,
        _p: {
          kind: r.kind,
          title: r.title,
          description: r.description,
          category: r.category,
          area: r.area,
          priority: r.priority,
          record_date: r.record_date,
          due_date: r.due_date,
          actions: r.actions,
          level: r.level,
          rating: r.rating,
          shared: r.shared,
          student_id: r.student_id,
          teacher_id: r.teacher_id,
          course_id: r.course_id,
          goals: r.goals,
          plan: { ...(r.plan ?? {}), ...extra },
          status,
        },
      });
      toast.success(tx("ws25.edu.plan_detail.143", { p0: PLAN_STATUS[status] ?? "" }));
      setClosing(false);
      changed();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  if (r.status === "draft" || r.status === "closed") return null;
  const n = NEXT[r.status];
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{tx("ws25.edu.plan_detail.144")}</span>
        <span className="rounded-md bg-secondary px-2 py-0.5 font-medium">
          {PLAN_STATUS[r.status]}
        </span>
        <span className="flex-1" />
        {n && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void move(n[0])}>
            {n[1]}
          </Button>
        )}
        {r.status === "review" && (
          <Button size="sm" disabled={busy} onClick={() => setClosing(!closing)}>
            {tx("ws25.edu.plan_detail.145")}
          </Button>
        )}
      </div>
      {closing && (
        <div className="grid gap-2 sm:grid-cols-3">
          <select
            aria-label={tx("ws25.edu.plan_detail.146")}
            className={selectCls("w-full")}
            value={o.outcome}
            onChange={(e) => setO({ ...o, outcome: e.target.value })}
          >
            <option value="">{tx("ws25.edu.plan_detail.147")}</option>
            {Object.entries(OUTCOMES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <Input
            aria-label={tx("ws25.edu.plan_detail.148")}
            placeholder={tx("ws25.edu.plan_detail.149")}
            value={o.outcome_note}
            onChange={(e) => setO({ ...o, outcome_note: e.target.value })}
          />
          <Input
            aria-label={tx("ws25.edu.plan_detail.150")}
            placeholder={tx("ws25.edu.plan_detail.150")}
            value={o.next_step}
            onChange={(e) => setO({ ...o, next_step: e.target.value })}
          />
          <Button
            className="sm:col-span-3"
            disabled={busy || !o.outcome || !o.outcome_note.trim()}
            onClick={() => void move("closed", o)}
          >
            {tx("ws25.edu.plan_detail.151")}
          </Button>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            {tx("ws25.edu.plan_detail.152")}
          </p>
        </div>
      )}
    </div>
  );
}
export function PlanFacts({ r }: { r: EduRecord }) {
  const tx = useT();
  const p = r.plan;
  if (!p) return null;
  const det = p.goal_details ?? [];
  return (
    <div className="space-y-3">
      <dl className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2">
        {(
          [
            [tx("ws25.edu.plan_detail.153"), (p.skills ?? []).join(tx("ws25.edu.plan_detail.39"))],
            [tx("ws25.edu.plan_detail.154"), p.unit],
            [tx("ws25.edu.plan_detail.25"), p.strengths],
            [
              tx("ws25.edu.plan_detail.155"),
              (p.evidence ?? [])
                .map((e) => EVIDENCE_SOURCES[e] ?? e)
                .join(tx("ws25.edu.plan_detail.39")),
            ],
            [tx("ws25.edu.plan_detail.40"), baselineText(p.baseline)],
            [tx("ws25.edu.plan_detail.156"), p.notes],
            [
              tx("ws25.edu.plan_detail.45"),
              p.outcome ? `${OUTCOMES[p.outcome] ?? p.outcome} — ${p.outcome_note ?? ""}` : "",
            ],
            [tx("ws25.edu.plan_detail.150"), p.next_step ?? ""],
          ] as [string, string | undefined][]
        )
          .filter(([, x]) => x)
          .map(([k, x]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="whitespace-pre-wrap">{x}</dd>
            </div>
          ))}
      </dl>
      {det.length > 0 && (
        <ol className="space-y-2">
          {r.goals.map((g, i) => {
            const d = det[i];
            return (
              <li key={i} className="rounded-lg bg-muted/40 p-3 text-sm">
                <p className="font-semibold">
                  {i + 1}. {g}
                </p>
                {d && (
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    {[
                      d.skill && tx("ws25.edu.plan_detail.77", { skill: d.skill }),
                      d.baseline && tx("ws25.edu.plan_detail.78", { baseline: d.baseline }),
                      d.target && tx("ws25.edu.plan_detail.79", { target: d.target }),
                      d.mastery && tx("ws25.edu.plan_detail.157", { mastery: d.mastery }),
                      d.activity && tx("ws25.edu.plan_detail.81", { activity: d.activity }),
                      d.strategy && tx("ws25.edu.plan_detail.82", { strategy: d.strategy }),
                      d.owner && tx("ws25.edu.plan_detail.84", { owner: d.owner }),
                      d.verify && tx("ws25.edu.plan_detail.158", { verify: d.verify }),
                      d.review && tx("ws25.edu.plan_detail.159", { review: d.review }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function GuardianPlan({
  r,
  busy,
  setBusy,
  refresh,
}: {
  r: EduRecord;
  busy: boolean;
  setBusy: (b: boolean) => void;
  refresh: () => Promise<void>;
}) {
  const tx = useT();
  const [note, setNote] = useState("");
  const det = r.plan?.goal_details ?? [];
  const pr = r.progress ?? [];
  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await refresh();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{r.title}</h2>
        <p className="text-sm text-muted-foreground">
          {r.person}
          {r.course ? ` · ${r.course}` : ""} · {PLAN_STATUS[r.status] ?? r.status}
          {r.due_date ? tx("ws25.edu.plan_detail.160", { due_date: r.due_date }) : ""}
        </p>
      </div>
      {r.description && (
        <section>
          <h3 className="mb-1 text-sm font-semibold">{tx("ws25.edu.plan_detail.27")}</h3>
          <p className="text-sm leading-7">{r.description}</p>
          {(r.plan?.skills ?? []).length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {tx("ws25.edu.plan_detail.161")}{" "}
              {(r.plan?.skills ?? []).join(tx("ws25.edu.plan_detail.39"))}
            </p>
          )}
        </section>
      )}
      {r.goals.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{tx("ws25.edu.plan_detail.162")}</h3>
          {r.goals.map((g, i) => {
            const d = det[i];
            const p = pr[i];
            return (
              <div key={i} className="rounded-lg border p-3 text-sm">
                <p className="font-medium">
                  {i + 1}. {g}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    d?.target && tx("ws25.edu.plan_detail.79", { target: d.target }),
                    d?.start && tx("ws25.edu.plan_detail.86", { start: d.start }),
                    d?.review && tx("ws25.edu.plan_detail.87", { review: d.review }),
                    d?.end && tx("ws25.edu.plan_detail.88", { end: d.end }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {p && (
                  <p className="mt-1 text-xs">
                    {tx("ws25.edu.plan_detail.163")}{" "}
                    {p.activity ? tx("ws25.edu.plan_detail.31") : tx("ws25.edu.plan_detail.32")}{" "}
                    {tx("ws25.edu.plan_detail.164")}{" "}
                    {p.mastery ? tx("ws25.edu.plan_detail.34") : tx("ws25.edu.plan_detail.165")}
                    {p.latest ? tx("ws25.edu.plan_detail.166", { latest: p.latest }) : ""}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}
      {r.plan?.home_activities && (
        <section>
          <h3 className="mb-1 text-sm font-semibold">{tx("ws25.edu.plan_detail.167")}</h3>
          <p className="whitespace-pre-wrap text-sm leading-7">{r.plan.home_activities}</p>
        </section>
      )}
      {(r.evidence ?? []).length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">{tx("ws25.edu.plan_detail.168")}</h3>
          {(r.evidence ?? []).map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{e.title}</span>
              {e.files.map((f, i) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant="outline"
                  onClick={() => void openEvidenceFile(f.path, f.name)}
                >
                  {tx("ws25.edu.plan_detail.169")} {i + 1}
                </Button>
              ))}
            </div>
          ))}
        </section>
      )}
      {r.can_ack && (
        <div className="space-y-1 border-t pt-3">
          <Button
            variant="outline"
            disabled={busy || !!r.acks?.length}
            onClick={() =>
              void act(
                () => rpc("edu_ack", { _id: r.id, _rev: r.rev }),
                tx("ws25.edu.plan_detail.111"),
              )
            }
          >
            <ClipboardCheck className="size-4" />
            {r.acks?.length
              ? tx("ws25.edu.plan_detail.170", {
                  p0: schoolTime(r.acks[0]!.created_at),
                })
              : tx("ws25.edu.plan_detail.113")}
          </Button>
          <p className="text-xs text-muted-foreground">{tx("ws25.edu.plan_detail.171")}</p>
        </div>
      )}
      {(r.can_home_note || (r.home_notes ?? []).length > 0) && (
        <section className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-semibold">{tx("ws25.edu.plan_detail.172")}</h3>
          {(r.home_notes ?? []).map((h) => (
            <p key={h.id} className="rounded bg-muted/40 p-2 text-sm">
              {h.note}
              <span className="block text-xs text-muted-foreground">
                {schoolTime(h.created_at)}
              </span>
            </p>
          ))}
          {r.can_home_note && (
            <>
              <Textarea
                aria-label={tx("ws25.edu.plan_detail.173")}
                maxLength={2000}
                placeholder={tx("ws25.edu.plan_detail.174")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={busy || note.trim().length < 2}
                onClick={() =>
                  void act(async () => {
                    await rpc("edu_home_note", { _id: r.id, _note: note });
                    setNote("");
                  }, tx("ws25.edu.plan_detail.175"))
                }
              >
                <Plus className="size-4" />
                {tx("ws25.edu.plan_detail.176")}
              </Button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function TeacherFacts({ r }: { r: EduRecord }) {
  const tx = useT();
  const p = r.plan ?? ({} as NonNullable<EduRecord["plan"]>);
  const det = (p.goal_details ?? []) as unknown as Partial<TGoal>[];
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4" />
        {tx("ws25.edu.plan_detail.177")}
      </p>
      <dl className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2">
        {(
          [
            [tx("ws25.edu.plan_detail.22"), TEACHER_SOURCES[p.source ?? ""] ?? ""],
            [
              tx("ws25.edu.plan_detail.23"),
              r.visit
                ? r.visit.visible
                  ? `${r.visit.record_date} · ${r.visit.title}`
                  : tx("ws25.edu.plan_detail.24")
                : "",
            ],
            [tx("ws25.edu.plan_detail.25"), (p as { strengths?: string }).strengths ?? ""],
            [tx("ws25.edu.plan_detail.26"), p.opportunity ?? ""],
            [
              tx("ws25.edu.plan_detail.45"),
              p.outcome ? `${OUTCOMES[p.outcome] ?? p.outcome} — ${p.outcome_note ?? ""}` : "",
            ],
          ] as [string, string][]
        )
          .filter(([, x]) => x)
          .map(([k, x]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="whitespace-pre-wrap">{x}</dd>
            </div>
          ))}
      </dl>
      {r.goals.length > 0 && (
        <ol className="space-y-2">
          {r.goals.map((g, i) => {
            const d = det[i];
            return (
              <li key={i} className="rounded-lg bg-muted/40 p-3 text-sm">
                <p className="font-semibold">
                  {i + 1}. {g}
                </p>
                {d && (
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    {[
                      d.indicator &&
                        tx("ws25.edu.plan_detail.29", {
                          indicator: d.indicator,
                        }),
                      d.support && tx("ws25.edu.plan_detail.30", { support: d.support }),
                      d.owner && tx("ws25.edu.plan_detail.84", { owner: d.owner }),
                      d.evidence &&
                        tx("ws25.edu.plan_detail.178", {
                          evidence: d.evidence,
                        }),
                      d.impact && tx("ws25.edu.plan_detail.179", { impact: d.impact }),
                      d.feedback &&
                        tx("ws25.edu.plan_detail.180", {
                          feedback: d.feedback,
                        }),
                      d.review && tx("ws25.edu.plan_detail.159", { review: d.review }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
function SelfNotes({
  r,
  busy,
  act,
}: {
  r: EduRecord;
  busy: boolean;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const tx = useT();
  const [note, setNote] = useState("");
  const [goal, setGoal] = useState("");
  return (
    <>
      {!(r.self_notes ?? []).length ? (
        <p className="text-muted-foreground">{tx("ws25.edu.plan_detail.181")}</p>
      ) : (
        (r.self_notes ?? []).map((n) => (
          <p key={n.id} className="rounded bg-muted/40 p-2">
            {n.goal_index !== null ? tx("ws25.edu.plan_detail.182", { p0: n.goal_index + 1 }) : ""}
            {n.note}
            <span className="block text-xs text-muted-foreground">
              {n.name} · {schoolTime(n.created_at)}
            </span>
          </p>
        ))
      )}
      {r.can_self_note && (
        <div className="space-y-2">
          <select
            aria-label={tx("ws25.edu.plan_detail.48")}
            className={selectCls("w-full sm:w-72")}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          >
            <option value="">{tx("ws25.edu.plan_detail.14")}</option>
            {r.goals.map((g, i) => (
              <option key={i} value={i}>
                {i + 1}. {g.slice(0, 50)}
              </option>
            ))}
          </select>
          <Textarea
            aria-label={tx("ws25.edu.plan_detail.183")}
            maxLength={3000}
            placeholder={tx("ws25.edu.plan_detail.184")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy || note.trim().length < 2}
            onClick={() =>
              void act(async () => {
                await rpc("edu_self_note", {
                  _id: r.id,
                  _goal: goal === "" ? null : Number(goal),
                  _note: note,
                });
                setNote("");
              }, tx("ws25.edu.plan_detail.185"))
            }
          >
            <Plus className="size-4" />
            {tx("ws25.edu.plan_detail.186")}
          </Button>
        </div>
      )}
    </>
  );
}
