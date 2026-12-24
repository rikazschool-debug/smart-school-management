import { PeoplePicker } from "@/components/people-picker";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { ExportButtons } from "@/components/list-tools";
import { ask, askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { useSchoolPerms } from "@/lib/school-perms";
import {
  ADM_PAGE,
  AdminFiles,
  DAY_NAMES,
  DUTY_KIND,
  DUTY_STATUS,
  EXEC_STATUS,
  PagerBar,
  Pill,
  STAFF_ROLES,
  Timeline,
  addDays,
  dayName,
  fetchAllRows,
  fmt,
  hm,
  isLead,
  riyadhToday,
  useStaff,
  weekStartOf,
} from "@/components/admin/shared";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/admin/duties")({
  head: () => ({
    meta: [
      { title: "المناوبات والإشراف اليومي | ركاز" },
      {
        name: "description",
        content: "جداول المناوبة الأسبوعية والتغطية ومناوباتي",
      },
    ],
  }),
  component: () => <RequireSchool nav="duties">{(ctx) => <Duties ctx={ctx} />}</RequireSchool>,
});

type Ctx = AppContext & { schoolId: string };

function Duties({ ctx }: { ctx: Ctx }) {
  const t = useT();
  const p = useSchoolPerms(ctx.schoolId);
  const lead = p ? !!(p["duty_rosters.view"] || p["duty_rosters.edit"]) : isLead(ctx.role);
  const manage = !!p?.["duty_rosters.edit"];
  const setupView = !!(p?.["duty_setup.view"] || p?.["duty_setup.edit"]);
  const setupEdit = !!p?.["duty_setup.edit"];
  const tabs = [
    ["mine", t("w28.1672")],
    ...(lead
      ? [
          ["week", t("w28.1673")],
          ["list", t("w28.1674")],
          ["changes", t("w28.1675")],
        ]
      : []),
    ...(setupView ? [["setup", t("w28.1676")]] : []),
  ] as const;
  const [picked, setTab] = useState<string | null>(null);
  const tab = picked && tabs.some(([k]) => k === picked) ? picked : lead ? "week" : "mine";
  return (
    <div>
      <PageHeader
        eyebrow={ctx.schoolName}
        title={t("w28.1677")}
        desc={lead ? t("w28.1678") : t("w28.1679")}
      />
      <div role="tablist" className="mb-4 flex flex-wrap gap-2 border-b pb-2">
        {tabs.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "mine" && <MyDuties ctx={ctx} />}
      {(tab === "week" || tab === "changes" || tab === "setup") &&
        ((tab === "setup" && !setupEdit) || (tab !== "setup" && !manage)) && (
          <p className="mb-3 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            {t("w28.1680")}
          </p>
        )}
      {tab === "week" && lead && <Week ctx={ctx} manage={manage} />}
      {tab === "list" && lead && <DutyList ctx={ctx} />}
      {tab === "changes" && lead && <Changes ctx={ctx} manage={manage} />}
      {tab === "setup" && setupView && (
        <fieldset disabled={!setupEdit} className="min-w-0">
          <Setup ctx={ctx} />
        </fieldset>
      )}
    </div>
  );
}

function useRun() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    const { data, error } = await db.rpc(fn as never, args as never);
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      qc.invalidateQueries({ queryKey: ["duty"] });
      return null;
    }
    toast.success(ok);
    qc.invalidateQueries({ queryKey: ["duty"] });
    qc.invalidateQueries({ queryKey: ["adm-events"] });
    return (data ?? true) as unknown;
  }
  return { run, busy };
}

// ---------------- my duties ----------------
function MyDuties({ ctx }: { ctx: Ctx }) {
  const t = useT();
  const { user } = useSession();
  const today = riyadhToday();
  const [range, setRange] = useState("week");
  const from =
    range === "past" ? addDays(today, -30) : range === "week" ? weekStartOf(today) : today;
  const to =
    range === "past"
      ? today
      : range === "week"
        ? addDays(weekStartOf(today), 6)
        : addDays(today, 60);
  const q = useQuery({
    queryKey: ["duty", "mine", ctx.schoolId, range],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "adm_duty_list" as never,
        {
          _school: ctx.schoolId,
          _scope: "mine",
          _q: null,
          _from: from,
          _to: to,
          _status: null,
          _post: null,
          _limit: 100,
          _offset: 0,
        } as never,
      );
      if (error) throw error;
      return data as Row[];
    },
  });
  const { run, busy } = useRun();
  const [files, setFiles] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t("w28.1681")}
          className={selectCls("", true)}
          value={range}
          onChange={(e) => setRange(e.target.value)}
        >
          <option value="week">{t("w28.662")}</option>
          <option value="upcoming">{t("w28.1682")}</option>
          <option value="past">{t("w28.1683")}</option>
        </select>
        <span className="text-xs text-muted-foreground">{t("w28.1684")}</span>
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={t("w28.1685")} hint={t("w28.1686")} />
      ) : (
        <ul className="space-y-2">
          {q.data.map((d) => {
            const live = d.status === "assigned";
            return (
              <li key={d.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{d.post}</span>
                  <span className="text-sm text-muted-foreground">
                    {dayName(d.date)} {d.date} · {hm(d.start_time)}–{hm(d.end_time)}
                  </span>
                  <Pill tone={live ? "ok" : "muted"}>{DUTY_STATUS[d.status]}</Pill>
                  {d.substitute && <Pill tone="warn">{t("w28.1687")}</Pill>}
                  {live && (
                    <Pill
                      tone={
                        d.exec_status === "done"
                          ? "ok"
                          : d.exec_status === "not_done"
                            ? "bad"
                            : "muted"
                      }
                    >
                      {EXEC_STATUS[d.exec_status]}
                    </Pill>
                  )}
                  {live && (
                    <Pill tone={d.ack_at ? "ok" : "warn"}>
                      {d.ack_at ? t("w28.1688") : t("w28.1689")}
                    </Pill>
                  )}
                  {d.open_change && (
                    <Pill tone="warn">
                      {d.open_change === "excuse" ? t("w28.1690") : t("w28.1691")}
                    </Pill>
                  )}
                </div>
                {d.cancel_reason && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("w28.1692")} {d.cancel_reason}
                  </p>
                )}
                {d.exec_note && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("w28.1693")} {d.exec_note}
                  </p>
                )}
                {live && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!d.ack_at && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => run("adm_duty_ack", { _id: d.id }, t("w28.1694"))}
                      >
                        {t("w28.1695")}
                      </Button>
                    )}
                    {d.date <= today && d.exec_status === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          const n = await askText(t("w28.1696"));
                          if (n !== null)
                            run(
                              "adm_duty_exec",
                              {
                                _id: d.id,
                                _status: "done",
                                _note: n,
                                _rev: d.rev,
                              },
                              t("w28.1697"),
                            );
                        }}
                      >
                        {t("w28.258")}
                      </Button>
                    )}
                    {d.date <= today && d.exec_status === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          const n = await askText(t("w28.1698"), {
                            required: true,
                          });
                          if (n)
                            run(
                              "adm_duty_exec",
                              {
                                _id: d.id,
                                _status: "not_done",
                                _note: n,
                                _rev: d.rev,
                              },
                              t("w28.1699"),
                            );
                        }}
                      >
                        {t("w28.259")}
                      </Button>
                    )}
                    {!d.open_change && d.date >= today && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          const n = await askText(t("w28.1700"), {
                            required: true,
                          });
                          if (n)
                            run(
                              "adm_duty_request_change",
                              { _id: d.id, _kind: "excuse", _reason: n },
                              t("w28.1701"),
                            );
                        }}
                      >
                        {t("w28.195")}
                      </Button>
                    )}
                    {!d.open_change && d.date >= today && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          const n = await askText(t("w28.1702"), {
                            required: true,
                          });
                          if (n)
                            run(
                              "adm_duty_request_change",
                              { _id: d.id, _kind: "change", _reason: n },
                              t("w28.1703"),
                            );
                        }}
                      >
                        {t("w28.261")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setFiles(files === d.id ? null : d.id)}
                    >
                      {files === d.id ? t("w28.1704") : t("w28.275")}
                    </Button>
                  </div>
                )}
                {files === d.id && (
                  <div className="mt-3">
                    <AdminFiles
                      entity="duty"
                      id={d.id}
                      userId={user.id}
                      canAdd={live && d.exec_status === "pending"}
                      title={t("w28.1705")}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------- week roster (lead) ----------------
function Week({ ctx, manage }: { ctx: Ctx; manage: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [week, setWeek] = useState(() => weekStartOf(riyadhToday()));
  const [day, setDay] = useState("");
  const { run, busy } = useRun();
  const roster = useQuery({
    queryKey: ["duty", "roster", ctx.schoolId, week],
    queryFn: async () => {
      const { data, error } = await db
        .from("adm_duty_rosters" as never)
        .select("*")
        .eq("school_id", ctx.schoolId)
        .eq("week_start", week)
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  const R = roster.data;
  const cov = useQuery({
    enabled: !!R,
    queryKey: ["duty", "coverage", R?.id, R?.rev],
    queryFn: async () =>
      ((await db.rpc("adm_duty_coverage" as never, { _roster: R!.id } as never)).data ??
        []) as Row[],
  });
  const asg = useQuery({
    enabled: !!R,
    queryKey: ["duty", "asg", R?.id, R?.rev],
    queryFn: async () =>
      fetchAllRows((o) =>
        db.rpc(
          "adm_duty_list" as never,
          {
            _school: ctx.schoolId,
            _scope: "all",
            _q: null,
            _from: week,
            _to: addDays(week, 6),
            _status: null,
            _post: null,
            _limit: 100,
            _offset: o,
          } as never,
        ),
      ),
  });
  const [preview, setPreview] = useState<Row | null>(null);
  const [adding, setAdding] = useState<{
    post_id: string;
    date: string;
  } | null>(null);
  const [subFor, setSubFor] = useState<Row | null>(null);
  const [pick, setPick] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["duty"] });
    setPreview(null);
  };

  async function open() {
    const r = await run(
      "adm_duty_roster_open",
      { _school: ctx.schoolId, _week: week },
      t("w28.1706"),
    );
    if (r) refresh();
  }
  async function suggest() {
    if (asg.data?.some((a) => a.status === "assigned") && !(await ask(t("w28.1707")))) return;
    const r = await run("adm_duty_suggest", { _roster: R!.id, _rev: R!.rev }, t("w28.1708"));
    if (r) refresh();
  }
  async function showPreview() {
    const { data, error } = await db.rpc("adm_duty_preview" as never, { _roster: R!.id } as never);
    if (error) return void toast.error(arabicError(error));
    setPreview(data as Row);
  }
  async function publish() {
    const r = await run("adm_duty_publish", { _roster: R!.id, _rev: R!.rev }, t("w28.1709"));
    if (r) refresh();
  }
  async function add() {
    if (!adding || !picks.length) return;
    let ok = 0;
    for (const u of picks) {
      const r = await run(
        "adm_duty_assign",
        {
          _roster: R!.id,
          _post: adding.post_id,
          _date: adding.date,
          _user: u,
          _client: crypto.randomUUID(),
        },
        picks.length > 1 ? t("w28.1710", { p0: ok + 1, length: picks.length }) : t("w28.1711"),
      );
      if (r) ok++;
    }
    if (ok === picks.length) {
      setAdding(null);
      setPicks([]);
    }
  }
  async function remove(a: Row) {
    if (R!.status === "draft") {
      if (await ask(t("w28.1712", { user_name: a.user_name })))
        run("adm_duty_remove", { _id: a.id, _reason: null }, t("w28.1713"));
      return;
    }
    const r = await askText(t("w28.1714"), { required: true });
    if (r) run("adm_duty_remove", { _id: a.id, _reason: r }, t("w28.1715"));
  }
  async function substitute() {
    if (!subFor || !pick) return;
    const r = await askText(t("w28.1716"), { required: true });
    if (!r) return;
    const ok = await run(
      "adm_duty_substitute",
      { _id: subFor.id, _user: pick, _reason: r, _client: crypto.randomUUID() },
      t("w28.1717"),
    );
    if (ok) {
      setSubFor(null);
      setPick("");
    }
  }

  const rows = (cov.data ?? []).filter((c) => !day || c.date === day);
  const byKey = (c: Row) =>
    (asg.data ?? []).filter(
      (a) => a.date === c.date && a.post === c.post && a.status === "assigned",
    );
  const conflicts = (asg.data ?? []).filter((a) => a.conflict);
  const gapsTotal = (cov.data ?? []).reduce((s, c) => s + Math.max(c.required - c.assigned, 0), 0);
  const report = R?.report as Row | undefined;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Button size="sm" variant="outline" onClick={() => setWeek(addDays(week, -7))}>
          {t("w28.660")}
        </Button>
        <div>
          <Label htmlFor="wk">{t("w28.1718")}</Label>
          <Input
            id="wk"
            type="date"
            value={week}
            onChange={(e) => e.target.value && setWeek(weekStartOf(e.target.value))}
            className="h-9 w-44"
          />
        </div>
        <Button size="sm" variant="outline" onClick={() => setWeek(addDays(week, 7))}>
          {t("w28.661")}
        </Button>
        <select
          aria-label={t("w28.1719")}
          className={selectCls("", true)}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        >
          <option value="">{t("w28.1720")}</option>
          {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => (
            <option key={d} value={d}>
              {DAY_NAMES[i(d)]} {d}
            </option>
          ))}
        </select>
      </div>
      <fieldset disabled={!manage} className="min-w-0 space-y-4">
        {roster.isLoading ? (
          <LoadingState />
        ) : roster.error ? (
          <ErrorState message={arabicError(roster.error)} />
        ) : !R ? (
          <EmptyState
            title={t("w28.1721")}
            {...(manage
              ? {
                  hint: t("w28.1722"),
                  action: (
                    <Button onClick={open} disabled={busy}>
                      {t("w28.1723")}
                    </Button>
                  ),
                }
              : {})}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-4">
              <Pill tone={R.status === "published" ? "ok" : "warn"}>
                {R.status === "published" ? t("w28.1724", { version: R.version }) : t("w28.1725")}
              </Pill>
              {R.effective_from && (
                <span className="text-xs text-muted-foreground">
                  {t("w28.1726")} {R.effective_from} {t("w28.1727")} {fmt(R.published_at)}
                </span>
              )}
              <span className="text-sm">
                {t("w28.1728")} <b>{gapsTotal}</b>
              </span>
              {conflicts.length > 0 && (
                <Pill tone="bad">
                  {conflicts.length} {t("w28.817")}
                </Pill>
              )}
              <div className="ms-auto flex flex-wrap gap-2">
                {R.status === "draft" && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={suggest}>
                    {t("w28.252")}
                  </Button>
                )}
                {R.status === "draft" && (
                  <Button size="sm" disabled={busy} onClick={showPreview}>
                    {t("w28.1729")}
                  </Button>
                )}
                <ExportButtons
                  title={t("w28.1730", { week })}
                  school={ctx.schoolName}
                  headers={[
                    t("w28.810"),
                    t("w28.21"),
                    t("w28.343"),
                    t("w28.77"),
                    t("w28.1731"),
                    t("w28.1732"),
                    t("w28.1733"),
                    t("w28.1734"),
                  ]}
                  filters={[
                    R.status === "published" ? t("w28.1724", { version: R.version }) : t("w28.202"),
                    day ? t("w28.1735", { day }) : t("w28.1736"),
                  ]}
                  rows={() =>
                    rows.map((c) => [
                      dayName(c.date),
                      c.date,
                      c.post,
                      `${hm(c.start_time)}–${hm(c.end_time)}`,
                      c.required,
                      c.assigned,
                      c.names ?? "",
                      Math.max(c.required - c.assigned, 0),
                    ])
                  }
                />
              </div>
            </div>
            {preview && (
              <div className="space-y-2 rounded-xl border-2 border-primary bg-card p-4">
                <p className="font-semibold">{t("w28.1737")}</p>
                <p className="text-sm">
                  {t("w28.1738")} {preview.recipients.length} {t("w28.1739")}
                </p>
                <ul className="flex flex-wrap gap-2 text-xs">
                  {preview.recipients.map((r: Row) => (
                    <li key={r.user_id} className="rounded-md border px-2 py-1">
                      {r.name} — {r.count}
                    </li>
                  ))}
                </ul>
                <p className="text-sm">
                  {t("w28.1728")} {preview.gaps}
                </p>
                {preview.conflicts.length > 0 ? (
                  <div className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">
                    <p className="font-medium">{t("w28.1740")}</p>
                    <ul>
                      {preview.conflicts.map((c: Row) => (
                        <li key={c.id}>
                          {c.name} — {c.post} {c.date}: {c.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-primary">{t("w28.1741")}</p>
                )}
                <div className="flex gap-2">
                  <Button disabled={busy || preview.conflicts.length > 0} onClick={publish}>
                    {t("w28.1742")}
                  </Button>
                  <Button variant="outline" onClick={() => setPreview(null)}>
                    {t("w28.86")}
                  </Button>
                </div>
              </div>
            )}
            {report?.method && (
              <details className="rounded-xl border bg-card p-4 text-sm">
                <summary className="cursor-pointer font-semibold">
                  {t("w28.1743")}
                  {report.gaps?.length ?? 0})
                </summary>
                <p className="mt-2 text-muted-foreground">{report.method}</p>
                {report.gaps?.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {report.gaps.map((g: Row, k: number) => (
                      <li key={k} className="rounded-md bg-accent p-2">
                        {dayName(g.date)} {g.date} — {g.post} {hm(g.start)}
                        {t("w28.1744")} {g.missing} {t("w28.1745")}
                        {g.eligible}
                        {t("w28.1746")}{" "}
                        {Object.entries(g.reasons ?? {})
                          .map(([r, n]) => `${r} (${n})`)
                          .join(t("w28.443")) || "—"}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            )}
            {conflicts.length > 0 && (
              <div className="rounded-xl border border-destructive bg-destructive/5 p-4 text-sm">
                <p className="font-semibold text-destructive">{t("w28.1747")}</p>
                <ul className="mt-1">
                  {conflicts.map((a) => (
                    <li key={a.id}>
                      {a.user_name} — {a.post} {a.date}: {a.conflict}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {cov.isLoading || asg.isLoading ? (
              <LoadingState />
            ) : !rows.length ? (
              <EmptyState title={t("w28.1748")} hint={t("w28.1749")} />
            ) : (
              <div className="space-y-2">
                {rows.map((c) => {
                  const people = byKey(c);
                  const short = c.required - c.assigned;
                  return (
                    <div key={c.date + c.post_id} className="rounded-xl border bg-card p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          {dayName(c.date)} {c.date}
                        </span>
                        <span>{c.post}</span>
                        <span className="text-xs text-muted-foreground">
                          {DUTY_KIND[c.kind]} · {hm(c.start_time)}–{hm(c.end_time)}
                        </span>
                        <Pill tone={short > 0 ? "bad" : "ok"}>
                          {c.assigned}/{c.required}
                        </Pill>
                        <Button
                          size="sm"
                          variant="outline"
                          className="ms-auto"
                          onClick={() => {
                            setAdding({ post_id: c.post_id, date: c.date });
                            setPicks([]);
                          }}
                        >
                          {t("w28.414")}
                        </Button>
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {people.map((a) => (
                          <li
                            key={a.id}
                            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${a.conflict ? "border-destructive" : ""}`}
                          >
                            <span>{a.user_name}</span>
                            {a.substitute && <Pill tone="warn">{t("w28.1687")}</Pill>}
                            {R.status === "published" && (
                              <span className="text-muted-foreground">
                                · {a.ack_at ? t("w28.1750") : t("w28.1751")} ·{" "}
                                {EXEC_STATUS[a.exec_status]}
                              </span>
                            )}
                            {a.open_change && (
                              <Pill tone="warn">
                                {a.open_change === "excuse" ? t("w28.195") : t("w28.261")}
                              </Pill>
                            )}
                            {R.status === "published" && c.date >= riyadhToday() && (
                              <button
                                className="text-primary underline"
                                onClick={() => {
                                  setSubFor(a);
                                  setPick("");
                                }}
                              >
                                {t("w28.1687")}
                              </button>
                            )}
                            <button
                              className="text-destructive underline"
                              onClick={() => remove(a)}
                            >
                              {R.status === "draft" ? t("w28.955") : t("w28.57")}
                            </button>
                          </li>
                        ))}
                      </ul>
                      {adding && adding.post_id === c.post_id && adding.date === c.date && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <div className="w-full">
                            <PeoplePicker
                              purpose="duty"
                              school={ctx.schoolId}
                              post={c.post_id}
                              label={t("w28.1752")}
                              compact
                              exclude={people.map((p) => p.user_id)}
                              value={picks}
                              onChange={setPicks}
                            />
                          </div>
                          <Button size="sm" disabled={busy || !picks.length} onClick={add}>
                            {t("w28.414")}
                            {picks.length > 1 ? ` (${picks.length})` : ""}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setAdding(null)}>
                            {t("w28.57")}
                          </Button>
                          <span className="text-xs text-muted-foreground">{t("w28.1753")}</span>
                        </div>
                      )}
                      {subFor && people.some((p) => p.id === subFor.id) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-accent p-2">
                          <span className="text-sm">
                            {t("w28.1754")} {subFor.user_name} {t("w28.1755")} {c.date}{" "}
                            {t("w28.1756")}
                          </span>
                          <div className="w-full">
                            <PeoplePicker
                              purpose="duty"
                              school={ctx.schoolId}
                              post={c.post_id}
                              label={t("w28.1757")}
                              single
                              compact
                              exclude={[subFor.user_id]}
                              value={pick ? [pick] : []}
                              onChange={(v) => setPick(v[0] ?? "")}
                            />
                          </div>
                          <Button size="sm" disabled={busy || !pick} onClick={substitute}>
                            {t("w28.1758")}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setSubFor(null)}>
                            {t("w28.57")}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <section>
              <h2 className="mb-2 font-semibold">{t("w28.1759")}</h2>
              <Timeline entity="duty" id={R.id} />
            </section>
          </>
        )}
      </fieldset>
    </div>
  );
}
const i = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();

// ---------------- list + reports (lead) ----------------
function DutyList({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const t = useT();
  const today = riyadhToday();
  const [from, setFrom] = useState(weekStartOf(today));
  const [to, setTo] = useState(addDays(weekStartOf(today), 6));
  const [status, setStatus] = useState("");
  const [post, setPost] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const posts = useQuery({
    queryKey: ["duty", "posts", ctx.schoolId],
    queryFn: async () =>
      ((
        await db
          .from("adm_duty_posts" as never)
          .select("id, name")
          .eq("school_id", ctx.schoolId)
          .order("name")
      ).data ?? []) as Row[],
  });
  const args = (limit: number, offset: number) => ({
    _school: ctx.schoolId,
    _scope: "all",
    _q: q.trim() || null,
    _from: from || null,
    _to: to || null,
    _status: status || null,
    _post: post || null,
    _limit: limit,
    _offset: offset,
  });
  const list = useQuery({
    queryKey: ["duty", "list", ctx.schoolId, from, to, status, post, q, page],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "adm_duty_list" as never,
        args(ADM_PAGE, page * ADM_PAGE) as never,
      );
      if (error) throw error;
      return data as Row[];
    },
  });
  const load = useQuery({
    enabled: !!from && !!to,
    queryKey: ["duty", "load", ctx.schoolId, from, to],
    queryFn: async () =>
      ((
        await db.rpc(
          "adm_duty_load" as never,
          { _school: ctx.schoolId, _from: from, _to: to } as never,
        )
      ).data ?? []) as Row[],
  });
  const total = Number(list.data?.[0]?.total ?? 0);
  const sel = selectCls("", true);
  const filt = [
    t("w28.82", { p0: from || "—", p1: to || "—" }),
    status
      ? t("w28.81", {
          p0: DUTY_STATUS[status] ?? EXEC_STATUS[status] ?? tt("w28.1751"),
        })
      : t("w28.64"),
    ...(post ? [t("w28.1760", { name: posts.data?.find((p) => p.id === post)?.name })] : []),
    ...(q.trim() ? [t("w28.83", { p0: q.trim() })] : []),
  ];
  const reset = () => {
    setPage(0);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          aria-label={t("w28.1761")}
          placeholder={t("w28.1762")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            reset();
          }}
          className="h-9 w-48"
        />
        <div>
          <Label htmlFor="df">{t("w28.73")}</Label>
          <Input
            id="df"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              reset();
            }}
            className="h-9"
          />
        </div>
        <div>
          <Label htmlFor="dt">{t("w28.74")}</Label>
          <Input
            id="dt"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              reset();
            }}
            className="h-9"
          />
        </div>
        <select
          aria-label={t("w28.63")}
          className={sel}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            reset();
          }}
        >
          <option value="">{t("w28.64")}</option>
          {Object.entries(DUTY_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
          {Object.entries(EXEC_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
          <option value="unacknowledged">{t("w28.1751")}</option>
        </select>
        <select
          aria-label={t("w28.343")}
          className={sel}
          value={post}
          onChange={(e) => {
            setPost(e.target.value);
            reset();
          }}
        >
          <option value="">{t("w28.1763")}</option>
          {posts.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setQ("");
            setStatus("");
            setPost("");
            setFrom(weekStartOf(today));
            setTo(addDays(weekStartOf(today), 6));
            reset();
          }}
        >
          {t("w28.75")}
        </Button>
        <div className="ms-auto">
          <ExportButtons
            title={t("w28.1764")}
            school={ctx.schoolName}
            headers={[
              t("w28.21"),
              t("w28.810"),
              t("w28.343"),
              t("w28.77"),
              t("w28.1765"),
              t("w28.63"),
              t("w28.1766"),
              t("w28.1767"),
              t("w28.1768"),
              t("w28.700"),
            ]}
            filters={filt}
            rows={async () =>
              (
                await fetchAllRows((o) => db.rpc("adm_duty_list" as never, args(100, o) as never))
              ).map((d) => [
                d.date,
                dayName(d.date),
                d.post,
                `${hm(d.start_time)}–${hm(d.end_time)}`,
                d.user_name + (d.substitute ? t("w28.1769") : ""),
                DUTY_STATUS[d.status],
                d.ack_at ? t("w28.344") : t("w28.345"),
                EXEC_STATUS[d.exec_status],
                d.exec_note ?? d.cancel_reason ?? "",
                d.roster_status === "published" ? t("w28.523") : t("w28.202"),
              ])
            }
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {total} {t("w28.88")}
      </p>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState title={t("w28.1770")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-start">
              <tr>
                {[
                  t("w28.21"),
                  t("w28.343"),
                  t("w28.77"),
                  t("w28.1765"),
                  t("w28.63"),
                  t("w28.1766"),
                  t("w28.1767"),
                ].map((h) => (
                  <th key={h} className="p-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.data.map((d) => (
                <tr key={d.id} className="border-t">
                  <td className="p-2">
                    {dayName(d.date)} {d.date}
                  </td>
                  <td className="p-2">{d.post}</td>
                  <td className="p-2">
                    {hm(d.start_time)}–{hm(d.end_time)}
                  </td>
                  <td className="p-2">
                    {d.user_name}
                    {d.substitute ? t("w28.1769") : ""}
                    {d.conflict ? (
                      <span className="block text-xs text-destructive">{d.conflict}</span>
                    ) : null}
                  </td>
                  <td className="p-2">
                    {DUTY_STATUS[d.status]}
                    {d.roster_status === "draft" ? t("w28.1771") : ""}
                  </td>
                  <td className="p-2">{d.ack_at ? t("w28.344") : t("w28.345")}</td>
                  <td className="p-2">{EXEC_STATUS[d.exec_status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <PagerBar page={page} total={total} setPage={setPage} />
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">{t("w28.1772")}</h2>
          <div className="ms-auto">
            <ExportButtons
              title={t("w28.1773")}
              school={ctx.schoolName}
              headers={[
                t("w28.1765"),
                t("w28.1774"),
                t("w28.1775"),
                t("w28.258"),
                t("w28.1776"),
                t("w28.1777"),
                t("w28.1778"),
              ]}
              filters={[t("w28.1779", { from, to }), t("w28.1780")]}
              rows={() =>
                (load.data ?? []).map((l) => [
                  l.user_name,
                  l.duties,
                  l.minutes,
                  l.done,
                  l.not_done,
                  l.pending,
                  l.changes,
                ])
              }
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("w28.1781")}</p>
        {!load.data?.length ? (
          <p className="text-sm text-muted-foreground">{t("w28.1782")}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-start">
                <tr>
                  {[
                    t("w28.1765"),
                    t("w28.1764"),
                    t("w28.1775"),
                    t("w28.258"),
                    t("w28.1776"),
                    t("w28.1777"),
                  ].map((h) => (
                    <th key={h} className="p-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {load.data.map((l) => (
                  <tr key={l.user_id} className="border-t">
                    <td className="p-2">{l.user_name}</td>
                    <td className="p-2">{l.duties}</td>
                    <td className="p-2">{l.minutes}</td>
                    <td className="p-2">{l.done}</td>
                    <td className="p-2">{l.not_done}</td>
                    <td className="p-2">{l.pending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ---------------- excuse/change requests (lead) ----------------
function Changes({ ctx, manage }: { ctx: Ctx; manage: boolean }) {
  const t = useT();
  const [status, setStatus] = useState("open");
  const q = useQuery({
    queryKey: ["duty", "changes", ctx.schoolId, status],
    queryFn: async () =>
      ((
        await db.rpc(
          "adm_duty_change_list" as never,
          { _school: ctx.schoolId, _status: status || null } as never,
        )
      ).data ?? []) as Row[],
  });
  const { run, busy } = useRun();
  return (
    <div className="space-y-3">
      <select
        aria-label={t("w28.63")}
        className={selectCls("", true)}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="open">{t("w28.1783")}</option>
        <option value="accepted">{t("w28.316")}</option>
        <option value="declined">{t("w28.1784")}</option>
        <option value="">{t("w28.355")}</option>
      </select>
      <p className="text-xs text-muted-foreground">{t("w28.1785")}</p>
      {!q.data?.length ? (
        <EmptyState title={t("w28.1786")} />
      ) : (
        <ul className="space-y-2">
          {q.data.map((c) => (
            <li key={c.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{c.user_name}</span>
                <span className="text-sm">
                  {c.post} — {dayName(c.date)} {c.date}
                </span>
                <Pill tone="warn">{c.kind === "excuse" ? t("w28.195") : t("w28.261")}</Pill>
                <Pill
                  tone={c.status === "accepted" ? "ok" : c.status === "declined" ? "bad" : "muted"}
                >
                  {c.status === "open"
                    ? t("w28.1783")
                    : c.status === "accepted"
                      ? t("w28.488")
                      : t("w28.206")}
                </Pill>
              </div>
              <p className="mt-1 text-sm">{c.reason}</p>
              {c.decision_note && (
                <p className="text-xs text-muted-foreground">
                  {t("w28.1787")} {c.decision_note}
                </p>
              )}
              {c.status === "open" && manage && (
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      const n = await askText(t("w28.1788"));
                      if (n !== null)
                        run(
                          "adm_duty_decide_change",
                          { _id: c.id, _accept: true, _note: n },
                          t("w28.262"),
                        );
                    }}
                  >
                    {t("w28.409")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      const n = await askText(t("w28.760"), { required: true });
                      if (n)
                        run(
                          "adm_duty_decide_change",
                          { _id: c.id, _accept: false, _note: n },
                          t("w28.263"),
                        );
                    }}
                  >
                    {t("w28.194")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------- setup (principal) ----------------
function Setup({ ctx }: { ctx: Ctx }) {
  const t = useT();
  const qc = useQueryClient();
  const staff = useStaff(ctx.schoolId);
  const { run, busy } = useRun();
  const settings = useQuery({
    queryKey: ["duty", "settings", ctx.schoolId],
    queryFn: async () =>
      ((
        await db
          .from("adm_duty_settings" as never)
          .select("*")
          .eq("school_id", ctx.schoolId)
          .maybeSingle()
      ).data ?? { max_per_week: 3, load_weeks: 4 }) as Row,
  });
  const posts = useQuery({
    queryKey: ["duty", "posts-all", ctx.schoolId],
    queryFn: async () =>
      ((
        await db
          .from("adm_duty_posts" as never)
          .select("*")
          .eq("school_id", ctx.schoolId)
          .order("start_time")
      ).data ?? []) as Row[],
  });
  const ex = useQuery({
    queryKey: ["duty", "exempt", ctx.schoolId],
    queryFn: async () =>
      ((
        await db
          .from("adm_duty_exempt" as never)
          .select("*")
          .eq("school_id", ctx.schoolId)
      ).data ?? []) as Row[],
  });
  const [cap, setCap] = useState<number | "">("");
  const [lw, setLw] = useState<number | "">("");
  const blank = {
    name: "",
    kind: "break",
    days: [0, 1, 2, 3, 4],
    start_time: "",
    end_time: "",
    required: 1,
    eligible_roles: ["teacher"],
    active: true,
  };
  const [edit, setEdit] = useState<Row | null>(null);
  const [exU, setExU] = useState("");
  const [exR, setExR] = useState("");
  const [exD, setExD] = useState("");
  const nm = (u: string) => staff.data?.find((s) => s.user_id === u)?.full_name ?? "—";
  async function savePost() {
    const r = await run(
      "adm_duty_save_post",
      { _id: edit!.id ?? null, _school: ctx.schoolId, _d: edit },
      t("w28.1789"),
    );
    if (r) {
      setEdit(null);
      qc.invalidateQueries({ queryKey: ["duty"] });
    }
  }
  const s = settings.data ?? {};
  return (
    <div className="space-y-6">
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t("w28.1790")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="cap">{t("w28.1791")}</Label>
            <Input
              id="cap"
              type="number"
              min={1}
              max={30}
              value={cap === "" ? (s.max_per_week ?? 3) : cap}
              onChange={(e) => setCap(Number(e.target.value))}
              className="h-9 w-32"
            />
          </div>
          <div>
            <Label htmlFor="lw">{t("w28.1792")}</Label>
            <Input
              id="lw"
              type="number"
              min={0}
              max={26}
              value={lw === "" ? (s.load_weeks ?? 4) : lw}
              onChange={(e) => setLw(Number(e.target.value))}
              className="h-9 w-32"
            />
          </div>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              run(
                "adm_duty_save_settings",
                {
                  _school: ctx.schoolId,
                  _max: cap === "" ? (s.max_per_week ?? 3) : cap,
                  _weeks: lw === "" ? (s.load_weeks ?? 4) : lw,
                },
                t("w28.1793"),
              )
            }
          >
            {t("w28.985")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("w28.1794")}</p>
      </section>
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">{t("w28.1795")}</h2>
          <Button size="sm" className="ms-auto" onClick={() => setEdit({ ...blank })}>
            {t("w28.1796")}
          </Button>
        </div>
        {edit && (
          <div className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-3">
            <div>
              <Label htmlFor="pn">{t("w28.1797")}</Label>
              <Input
                id="pn"
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pk">{t("w28.70")}</Label>
              <select
                id="pk"
                className={selectCls("w-full")}
                value={edit.kind}
                onChange={(e) => setEdit({ ...edit, kind: e.target.value })}
              >
                {Object.entries(DUTY_KIND).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="pr">{t("w28.1798")}</Label>
              <Input
                id="pr"
                type="number"
                min={1}
                max={20}
                value={edit.required}
                onChange={(e) => setEdit({ ...edit, required: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="ps">{t("w28.73")}</Label>
              <Input
                id="ps"
                type="time"
                value={hm(edit.start_time)}
                onChange={(e) => setEdit({ ...edit, start_time: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pe">{t("w28.74")}</Label>
              <Input
                id="pe"
                type="time"
                value={hm(edit.end_time)}
                onChange={(e) => setEdit({ ...edit, end_time: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 self-end text-sm">
              <input
                type="checkbox"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />
              {t("w28.1799")}
            </label>
            <div className="md:col-span-3">
              <Label>{t("w28.1800")}</Label>
              <div className="mt-1 flex flex-wrap gap-2">
                {DAY_NAMES.map((d, k) => (
                  <label
                    key={k}
                    className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={edit.days.includes(k)}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          days: e.target.checked
                            ? [...edit.days, k]
                            : edit.days.filter((x: number) => x !== k),
                        })
                      }
                    />
                    {d}
                  </label>
                ))}
              </div>
            </div>
            <div className="md:col-span-3">
              <Label>{t("w28.1801")}</Label>
              <div className="mt-1 flex flex-wrap gap-2">
                {Object.entries(STAFF_ROLES).map(([k, v]) => (
                  <label
                    key={k}
                    className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={edit.eligible_roles.includes(k)}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          eligible_roles: e.target.checked
                            ? [...edit.eligible_roles, k]
                            : edit.eligible_roles.filter((x: string) => x !== k),
                        })
                      }
                    />
                    {v}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2 md:col-span-3">
              <Button disabled={busy} onClick={savePost}>
                {t("w28.1802")}
              </Button>
              <Button variant="outline" onClick={() => setEdit(null)}>
                {t("w28.57")}
              </Button>
            </div>
          </div>
        )}
        {!posts.data?.length ? (
          <EmptyState title={t("w28.1803")} hint={t("w28.1804")} />
        ) : (
          <ul className="space-y-2">
            {posts.data.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm"
              >
                <span className="font-semibold">{p.name}</span>
                <span>{DUTY_KIND[p.kind]}</span>
                <span>
                  {hm(p.start_time)}–{hm(p.end_time)}
                </span>
                <span>
                  {t("w28.1731")} {p.required}
                </span>
                <span className="text-xs text-muted-foreground">
                  {(p.days as number[]).map((d) => DAY_NAMES[d]).join(t("w28.443"))} ·{" "}
                  {(p.eligible_roles as string[])
                    .map((r) => STAFF_ROLES[r] ?? r)
                    .join(t("w28.443"))}
                </span>
                {!p.active && <Pill>{t("w28.1805")}</Pill>}
                <Button
                  size="sm"
                  variant="outline"
                  className="ms-auto"
                  onClick={() => setEdit({ ...p })}
                >
                  {t("w28.249")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t("w28.1806")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full">
            <PeoplePicker
              purpose="duty"
              school={ctx.schoolId}
              label={t("w28.1807")}
              single
              compact
              value={exU ? [exU] : []}
              onChange={(v) => setExU(v[0] ?? "")}
            />
          </div>
          <Input
            aria-label={t("w28.829")}
            placeholder={t("w28.829")}
            value={exR}
            onChange={(e) => setExR(e.target.value)}
            className="h-9 w-56"
          />
          <div>
            <Label htmlFor="exd">{t("w28.1808")}</Label>
            <Input
              id="exd"
              type="date"
              value={exD}
              onChange={(e) => setExD(e.target.value)}
              className="h-9"
            />
          </div>
          <Button
            size="sm"
            disabled={busy || !exU}
            onClick={async () => {
              const r = await run(
                "adm_duty_set_exempt",
                {
                  _school: ctx.schoolId,
                  _user: exU,
                  _reason: exR,
                  _until: exD || null,
                  _remove: false,
                },
                t("w28.1809"),
              );
              if (r) {
                setExU("");
                setExR("");
                setExD("");
              }
            }}
          >
            {t("w28.1053")}
          </Button>
        </div>
        <ul className="space-y-1 text-sm">
          {ex.data?.map((x) => (
            <li key={x.user_id} className="flex items-center gap-2">
              {nm(x.user_id)} — {x.reason}
              {x.until ? t("w28.1810", { until: x.until }) : ""}
              <button
                className="text-destructive underline"
                onClick={() =>
                  run(
                    "adm_duty_set_exempt",
                    {
                      _school: ctx.schoolId,
                      _user: x.user_id,
                      _reason: null,
                      _until: null,
                      _remove: true,
                    },
                    t("w28.1811"),
                  )
                }
              >
                {t("w28.170")}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
