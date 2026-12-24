// Staff attendance screens. Every action is an RPC that re-checks the caller's role (att_gate / att_approver / counselor).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { CheckCircle2, Printer, ScanLine, Volume2, XCircle } from "lucide-react";
import { announceText, enqueueCall, isQueued, onQueueSize } from "@/lib/announcer";
import { db, type Row } from "@/components/crud-page";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { ListTools, applyListTools, useListTools, ExportButtons } from "@/components/list-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, type AppContext } from "@/lib/session";
import { DAY_STATUS, DAY_TONE, riyadhToday, sectionOf } from "@/lib/attendance";
import {
  dayStatusL,
  hmL,
  moveKindL,
  pickupKindL,
  pickupStatusL,
  recordHeadersL,
  recordRowL,
} from "@/i18n/ws27-labels";
import { canScanWith } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { isRtlLang, tr, useT } from "@/i18n";
import { arrow } from "@/i18n/ws27";
import { useWorkspaceYear } from "@/lib/workspace-year";

type Ctx = AppContext & { schoolId: string };
const rpc = async (fn: string, args: Record<string, unknown>, ok?: string) => {
  const { data, error } = await db.rpc(fn, args);
  if (error) {
    toast.error(arabicError(error));
    return { ok: false as const, data: null };
  }
  if (ok) toast.success(ok);
  return { ok: true as const, data };
};
const useRefresh = () => {
  const qc = useQueryClient();
  return () =>
    qc.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("att-"),
    });
};
const Pill = ({ s }: { s: string }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${DAY_TONE[s] ?? "bg-muted"}`}>
    {dayStatusL(s)}
  </span>
);

function useStudents(S: string) {
  const year = useWorkspaceYear(S)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  return useQuery({
    queryKey: ["att-students", S, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("students")
        .select(
          "id, full_name, status, enrollments!inner(status, year_id, sections(name, grades(name)))",
        )
        .eq("school_id", S)
        .eq("enrollments.year_id", year)
        .eq("enrollments.status", "active")
        .order("full_name");
      if (error) throw error;
      return data as Row[];
    },
  });
}

/* ================= Today board ================= */
export function TodayTab({
  ctx,
  canApprove,
  canRecord = false,
}: {
  ctx: Ctx;
  canApprove: boolean;
  canRecord?: boolean;
}) {
  useT();
  const S = ctx.schoolId;
  const scope = useWorkspaceYear(S);
  const year = scope?.year;
  const current = !scope || year?.is_current === true;
  const [date, setDate] = useState(
    year && !year.is_current
      ? year.end_date < riyadhToday()
        ? year.end_date
        : year.start_date
      : riyadhToday(),
  );
  const refresh = useRefresh();
  const board = useQuery({
    queryKey: ["att-board", S, date],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db.rpc("attendance_board", {
        _school: S,
        _date: date,
      });
      if (error) throw error;
      return data as Row | null;
    },
  });
  const review = useQuery({
    queryKey: ["att-review", S, date],
    queryFn: async () => {
      const { data, error } = await db.rpc("att_day_rows", {
        _school: S,
        _from: date,
        _to: date,
        _status: "pending_review",
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const corr = useQuery({
    queryKey: ["att-corr", S],
    enabled: canApprove,
    queryFn: async () => {
      const { data, error } = await db
        .from("attendance_corrections")
        .select(
          "id, old_status, new_status, new_late, reason, requested_at, attendance_days(date, students(full_name))",
        )
        .eq("school_id", S)
        .eq("status", "pending")
        .order("requested_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  const b = board.data;
  const pol = b?.["policy"] as Row | null | undefined;
  const tiles: [string, number | undefined, string][] = [
    [tr("w27.0506"), b?.["expected"], ""],
    [tr("w27.0507"), b?.["not_yet"], ""],
    [tr("w27.0384"), b?.["present"], "text-primary"],
    [tr("w27.0386"), b?.["late"], "text-warning"],
    [tr("w27.0508"), b?.["pending_review"], ""],
    [tr("w27.0509"), b?.["escalated"], "text-warning"],
    [tr("w27.0510"), b?.["absent"], "text-destructive"],
    [tr("w27.0387"), b?.["excused"], ""],
    [tr("w27.0408"), b?.["in_school_absent"], "text-destructive"],
    [tr("w27.0511"), b?.["inside"], "text-primary"],
    [tr("w27.0512"), b?.["early_out"], ""],
    [tr("w27.0513"), b?.["open_requests"], ""],
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="ad">{tr("w27.0416")}</Label>
          <Input
            id="ad"
            type="date"
            value={date}
            max={riyadhToday()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        {pol ? (
          <p className="pb-2 text-sm text-muted-foreground">
            {tr("w27.0514")} {String(pol["day_start"]).slice(0, 5)} {tr("w27.0342")}{" "}
            {pol["grace_minutes"]} {tr("w27.0515")}{" "}
            {pol["late_from"] === "grace_end" ? tr("w27.0329") : tr("w27.0298")} {tr("w27.0516")}{" "}
            {String(pol["absence_review_at"]).slice(0, 5)}
          </p>
        ) : (
          board.isSuccess && <p className="pb-2 text-sm text-destructive">{tr("w27.0517")}</p>
        )}
        {canApprove && (
          <Button
            variant="outline"
            className="ms-auto"
            onClick={async () => {
              const r = await rpc("build_absence_review", {
                _school: S,
                _date: date,
              });
              if (r.ok) {
                toast.success(r.data ? tr("w27.0518", { p0: String(r.data) }) : tr("w27.0519"));
                refresh();
              }
            }}
          >
            {tr("w27.0520")}
          </Button>
        )}
      </div>
      {canRecord && <ManualEntry S={S} />}
      {board.isLoading ? (
        <LoadingState />
      ) : board.error ? (
        <ErrorState message={arabicError(board.error)} onRetry={() => board.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {tiles.map(([l, v, c]) => (
            <div key={l} className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{l}</p>
              <p className={`text-2xl font-bold ${c}`}>{v ?? 0}</p>
            </div>
          ))}
        </div>
      )}
      <Section title={tr("w27.0508")} desc={tr("w27.0521")}>
        {review.isLoading ? (
          <LoadingState />
        ) : !review.data?.length ? (
          <EmptyState title={tr("w27.0522")} />
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {review.data.map((d) => (
              <li
                key={d["id"]}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
              >
                <span>
                  <b>{d["student_name"]}</b>{" "}
                  <span className="text-muted-foreground">— {d["section"]}</span>
                  {d["escalated_at"] && (
                    <Badge
                      variant="outline"
                      className="ms-2 border-warning text-warning"
                      title={d["escalation_note"] ?? ""}
                    >
                      {tr("w27.0509")}
                    </Badge>
                  )}
                </span>
                {canApprove && (
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (await ask(tr("w27.0523"))) {
                          const r = await rpc(
                            "resolve_absence",
                            { _day: d["id"], _status: "absent", _reason: null },
                            tr("w27.0524"),
                          );
                          if (r.ok) refresh();
                        }
                      }}
                    >
                      {tr("w27.0525")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const t = await askText(tr("w27.0526"), {
                          required: true,
                        });
                        if (t) {
                          const r = await rpc(
                            "resolve_absence",
                            { _day: d["id"], _status: "excused", _reason: t },
                            tr("w27.0527"),
                          );
                          if (r.ok) refresh();
                        }
                      }}
                    >
                      {tr("w27.0387")}
                    </Button>
                    {!d["escalated_at"] && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const t = await askText(tr("w27.0528"), {
                            required: true,
                          });
                          if (t) {
                            const r = await rpc(
                              "escalate_absence",
                              { _day: d["id"], _reason: t },
                              tr("w27.0529"),
                            );
                            if (r.ok) refresh();
                          }
                        }}
                      >
                        {tr("w27.0530")}
                      </Button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {canApprove && (
        <Section title={tr("w27.0155")} desc={tr("w27.0531")}>
          {!corr.data?.length ? (
            <EmptyState title={tr("w27.0532")} />
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {corr.data.map((c) => (
                <li
                  key={c["id"]}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
                >
                  <span>
                    <b>{c["attendance_days"]?.students?.full_name}</b> —{" "}
                    {c["attendance_days"]?.date}: {dayStatusL(c["old_status"])} {arrow()}{" "}
                    {dayStatusL(c["new_status"])}
                    {c["new_status"] === "late"
                      ? tr("w27.0533", { p0: String(c["new_late"]) })
                      : ""}{" "}
                    {tr("w27.0534")} {c["reason"]}
                  </span>
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      onClick={async () => {
                        const r = await rpc(
                          "decide_attendance_correction",
                          { _id: c["id"], _approve: true, _note: null },
                          tr("w27.0535"),
                        );
                        if (r.ok) refresh();
                      }}
                    >
                      {tr("w27.0389")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const t = await askText(tr("w27.0536"), {
                          required: true,
                        });
                        if (t) {
                          const r = await rpc(
                            "decide_attendance_correction",
                            { _id: c["id"], _approve: false, _note: t },
                            tr("w27.0537"),
                          );
                          if (r.ok) refresh();
                        }
                      }}
                    >
                      {tr("w27.0538")}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {current && <PresentNow S={S} />}
    </div>
  );
}

function PresentNow({ S, withReturn }: { S: string; withReturn?: boolean }) {
  useT();
  const refresh = useRefresh();
  const q = useQuery({
    queryKey: ["att-present", S],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db.rpc("present_now", { _school: S });
      if (error) throw error;
      return data as Row[];
    },
  });
  const t = useListTools([
    {
      key: "k",
      label: tr("w27.0195"),
      options: [
        { value: "inside", label: tr("w27.0539") },
        { value: "out", label: tr("w27.0454") },
      ],
    },
  ]);
  const rows = applyListTools(
    t,
    q.data ?? [],
    (r) => `${r["student_name"]} ${r["section"]}`,
    (r) => (r["last_kind"] === "out" ? "out" : "inside"),
  );
  return (
    <Section title={tr("w27.0540")} desc={tr("w27.0541")}>
      {q.isLoading ? (
        <LoadingState />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.0542")} />
      ) : (
        <>
          <ListTools
            s={t}
            placeholder={tr("w27.0543")}
            count={rows.length}
            exp={{
              title: tr("w27.0544"),
              headers: [tr("w27.0172"), tr("w27.0049"), tr("w27.0545"), tr("w27.0047")],
              rows: () =>
                rows.map((r) => [
                  r["student_name"],
                  r["section"],
                  moveKindL(r["last_kind"]),
                  hmL(r["last_at"]),
                ]),
            }}
          />
          <ul className="divide-y rounded-xl border bg-card">
            {rows.map((r) => (
              <li
                key={r["student_id"]}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
              >
                <span>
                  <b>{r["student_name"]}</b>{" "}
                  <span className="text-muted-foreground">— {r["section"]}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge variant={r["last_kind"] === "out" ? "outline" : "secondary"}>
                    {moveKindL(r["last_kind"])} {hmL(r["last_at"])}
                  </Badge>
                  {withReturn && r["last_kind"] === "out" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const n = await askText(tr("w27.0546"));
                        if (n === null) return;
                        const x = await rpc(
                          "record_return",
                          { _student: r["student_id"], _note: n || null },
                          tr("w27.0547"),
                        );
                        if (x.ok) refresh();
                      }}
                    >
                      {tr("w27.0548")}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

/* ================= Gate: barcode scan, manual entry, returns ================= */
export function GateTab({ ctx, canApprove }: { ctx: Ctx; canApprove: boolean }) {
  useT();
  const canScan = canScanWith(ctx.role, useSchoolPerms(ctx.schoolId));
  const S = ctx.schoolId;
  const refresh = useRefresh();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Row | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const submit = async () => {
    const token = code.trim();
    if (!token || busy) return;
    setBusy(true);
    setCode("");
    const { data, error } = await db.rpc("scan_attendance", {
      _school: S,
      _token: token,
    });
    setBusy(false);
    input.current?.focus();
    if (error) {
      setLast({ result: "error", message: arabicError(error) });
      return;
    }
    setLast(data as Row);
    refresh();
  };
  const tone =
    last?.["result"] === "present"
      ? "border-primary bg-primary/5"
      : last?.["result"] === "late"
        ? "border-warning bg-warning/10"
        : last?.["result"] === "duplicate"
          ? "border-muted-foreground/30 bg-muted"
          : "border-destructive bg-destructive/5";
  return (
    <div className="space-y-6">
      {/* card scanning is the gate account's job only (att_scanner); others keep manual entry, returns and the present list */}
      {canScan && (
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            <ScanLine className="size-5 text-primary" />
            {tr("w27.0549")}{" "}
            <Link
              to="/app/attendance-station"
              className="ms-auto text-sm font-medium text-primary hover:underline"
            >
              {tr("w27.0550")}
            </Link>
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">{tr("w27.0551")}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="flex gap-2"
          >
            <Input
              ref={input}
              dir="ltr"
              autoComplete="off"
              aria-label={tr("w27.0491")}
              placeholder={tr("w27.0491")}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-12 text-lg"
            />
            <Button className="h-12" disabled={busy}>
              {tr("w27.0228")}
            </Button>
          </form>
          {last && (
            <div
              role="status"
              aria-live="assertive"
              className={`mt-4 flex items-center gap-4 rounded-2xl border-2 p-4 ${tone}`}
            >
              <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-background text-2xl font-bold">
                {String(last["name"] ?? tr("w27.0483")).slice(0, 1)}
              </div>
              <div className="min-w-0">
                {last["name"] && <p className="text-xl font-bold">{last["name"]}</p>}
                {last["section"] && (
                  <p className="text-sm text-muted-foreground">{last["section"]}</p>
                )}
                <p className="mt-1 flex items-center gap-1 font-semibold">
                  {["present", "late"].includes(last["result"]) ? (
                    <CheckCircle2 className="size-5" />
                  ) : (
                    <XCircle className="size-5" />
                  )}
                  {last["message"]}
                </p>
              </div>
            </div>
          )}
        </section>
      )}
      {canApprove && <ManualEntry S={S} />}
      <PresentNow S={S} withReturn />
    </div>
  );
}

function ManualEntry({ S }: { S: string }) {
  useT();
  // students expected today, through the server (approvers and attendance.record holders only)
  const st = useQuery({
    queryKey: ["att-roster", S],
    queryFn: async () => {
      const { data, error } = await db.rpc("att_roster" as never, { _school: S } as never);
      if (error) throw error;
      return data as unknown as {
        id: string;
        full_name: string;
        section: string | null;
      }[];
    },
  });
  const refresh = useRefresh();
  const [sid, setSid] = useState("");
  const [kind, setKind] = useState("arrived");
  const [reason, setReason] = useState("");
  return (
    <form
      className="grid gap-2 rounded-2xl border bg-card p-4 sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!sid) return void toast.error(tr("w27.0247"));
        if (!reason.trim()) return void toast.error(tr("w27.0552"));
        const r = await rpc(
          "manual_attendance",
          { _student: sid, _status: kind, _reason: reason },
          tr("w27.0553"),
        );
        if (r.ok) {
          setSid("");
          setReason("");
          refresh();
        }
      }}
    >
      <h2 className="font-bold sm:col-span-4">{tr("w27.0554")}</h2>
      <select
        className={selectCls("w-full")}
        aria-label={tr("w27.0172")}
        value={sid}
        onChange={(e) => setSid(e.target.value)}
      >
        <option value="">{tr("w27.0555")}</option>
        {st.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.full_name}
            {s.section ? ` — ${s.section}` : ""}
          </option>
        ))}
      </select>
      <select
        className={selectCls("w-full")}
        aria-label={tr("w27.0208")}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
      >
        <option value="arrived">{tr("w27.0556")}</option>
        <option value="excused">{tr("w27.0557")}</option>
      </select>
      <Input
        aria-label={tr("w27.0558")}
        placeholder={tr("w27.0559")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button>{tr("w27.0228")}</Button>
    </form>
  );
}

/* ================= Pickups: approvals (approver), gate actions, teacher preparation ================= */
export function PickupsTab({
  ctx,
  canApprove,
  gate,
}: {
  ctx: Ctx;
  canApprove: boolean;
  gate: boolean;
}) {
  useT();
  const S = ctx.schoolId;
  const refresh = useRefresh();
  const pending = useQuery({
    queryKey: ["att-pk-pending", S],
    enabled: canApprove,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db
        .from("pickup_requests")
        .select(
          "id, kind, reason, pickup_name, planned_at, created_at, students(full_name, enrollments(status, sections(name, grades(name)))), guardians(full_name)",
        )
        .eq("school_id", S)
        .in("status", ["submitted", "under_review"])
        .order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  const queue = useQuery({
    queryKey: ["att-pk-queue", S],
    refetchInterval: 8000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pickup_queue", { _school: S });
      if (error) throw error;
      return data as Row[];
    },
  });
  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const r = await rpc(fn, args, ok);
    if (r.ok) refresh();
  };
  return (
    <div className="space-y-6">
      {canApprove && (
        <Section title={tr("w27.0560")} desc={tr("w27.0561")}>
          {pending.isLoading ? (
            <LoadingState />
          ) : !pending.data?.length ? (
            <EmptyState title={tr("w27.0562")} />
          ) : (
            <ul className="space-y-2">
              {pending.data.map((r) => (
                <li key={r["id"]} className="rounded-xl border bg-card p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <b>{r["students"]?.full_name}</b> — {sectionOf(r["students"] ?? {})}{" "}
                      {tr("w27.0563")} {r["guardians"]?.full_name} {tr("w27.0564")}{" "}
                      {r["pickup_name"]}
                    </span>
                    <span className="flex gap-1">
                      <Button
                        size="sm"
                        onClick={() =>
                          act(
                            "decide_pickup",
                            { _id: r["id"], _approve: true, _note: null },
                            tr("w27.0565"),
                          )
                        }
                      >
                        {tr("w27.0389")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const t = await askText(tr("w27.0536"), {
                            required: true,
                          });
                          if (t)
                            await act(
                              "decide_pickup",
                              { _id: r["id"], _approve: false, _note: t },
                              tr("w27.0566"),
                            );
                        }}
                      >
                        {tr("w27.0538")}
                      </Button>
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {tr("w27.0460")} {r["reason"] ?? "—"}
                    {r["planned_at"] ? tr("w27.0567", { p0: String(hmL(r["planned_at"])) }) : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {canApprove && <DelegateReviews S={S} />}
      <Section
        title={gate ? tr("w27.0568") : tr("w27.0569")}
        desc={gate ? tr("w27.0570") : tr("w27.0571")}
      >
        {queue.isLoading ? (
          <LoadingState />
        ) : queue.error ? (
          <ErrorState message={arabicError(queue.error)} onRetry={() => queue.refetch()} />
        ) : !queue.data?.length ? (
          <EmptyState title={tr("w27.0572")} />
        ) : (
          <>
            {gate && (
              <div className="mb-2">
                <CallQueueBadge />
              </div>
            )}
            <ul className="space-y-2">
              {queue.data.map((r) => (
                <li
                  key={r["id"]}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm"
                >
                  <span className="min-w-0">
                    <b>{r["student_name"]}</b>
                    {gate && (
                      <CallButton
                        name={r["student_name"]}
                        section={r["section"]}
                        school={S!}
                        pickup={r["id"]}
                      />
                    )}{" "}
                    — {r["section"]}{" "}
                    <Badge variant="outline" className="ms-1">
                      {pickupKindL(r["kind"])}
                    </Badge>{" "}
                    <Badge className="ms-1">{pickupStatusL(r["status"])}</Badge>
                    <span className="block text-muted-foreground">
                      {tr("w27.0573")} {r["pickup_name"]}
                      {r["relationship"] ? ` (${r["relationship"]})` : ""} •{" "}
                      {r["delegate_mode"] === "one_time"
                        ? tr("w27.0574", {
                            p0: String(
                              r["phone_hint"]
                                ? tr("w27.0575", {
                                    p0: String(r["phone_hint"]),
                                  })
                                : "",
                            ),
                          })
                        : r["delegate_mode"] === "authorized"
                          ? tr("w27.0576", {
                              p0: String(
                                r["pickup_national_id"]
                                  ? tr("w27.0577", {
                                      p0: String(r["pickup_national_id"]),
                                    })
                                  : "",
                              ),
                            })
                          : tr("w27.0578")}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {gate &&
                      r["status"] === "approved" &&
                      (r["delegate_mode"] === "one_time" && r["delegate_status"] !== "approved" ? (
                        <Badge variant="outline" className="border-warning text-warning">
                          {r["delegate_status"] === "rejected" ? tr("w27.0579") : tr("w27.0580")}
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          onClick={async () => {
                            const who = tr("w27.0581", {
                              p0: String(r["pickup_name"]),
                              p1: String(
                                r["relationship"]
                                  ? tr("w27.0582", {
                                      p0: String(r["relationship"]),
                                    })
                                  : "",
                              ),
                            });
                            if (
                              !(await ask(tr("w27.0583", { p0: String(who) }), {
                                ok: tr("w27.0584"),
                              }))
                            )
                              return;
                            if (r["delegate_mode"] === "one_time") {
                              const l4 = await askText(
                                tr("w27.0585", {
                                  p0: String(r["pickup_name"]),
                                }),
                                { required: true },
                              );
                              if (!l4) return;
                              const { data, error } = await db.rpc("pickup_arrived", {
                                _id: r["id"],
                                _id_last4: l4,
                                _confirmed: true,
                              });
                              if (error) return void toast.error(arabicError(error));
                              const d = data as Row;
                              if (!d?.["ok"]) {
                                toast.error(
                                  tr("w27.0586", {
                                    p0: String(d?.["message"] ?? tr("w27.0587")),
                                    p1: String(
                                      d?.["attempts_left"] != null
                                        ? tr("w27.0588", {
                                            p0: String(d["attempts_left"]),
                                          })
                                        : "",
                                    ),
                                  }),
                                );
                                refresh();
                                return;
                              }
                              toast.success(tr("w27.0589"));
                              refresh();
                              return;
                            }
                            await act(
                              "pickup_arrived",
                              { _id: r["id"], _confirmed: true },
                              tr("w27.0590"),
                            );
                          }}
                        >
                          {tr("w27.0591")}
                        </Button>
                      ))}
                    {r["status"] === "arrived" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          act("pickup_progress", { _id: r["id"], _to: "preparing" }, tr("w27.0592"))
                        }
                      >
                        {tr("w27.0324")}
                      </Button>
                    )}
                    {["arrived", "preparing"].includes(r["status"]) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          act("pickup_progress", { _id: r["id"], _to: "ready" }, tr("w27.0593"))
                        }
                      >
                        {tr("w27.0593")}
                      </Button>
                    )}
                    {gate && r["status"] === "ready" && (
                      <Button
                        size="sm"
                        onClick={async () => {
                          if (
                            await ask(
                              tr("w27.0594", {
                                p0: String(r["student_name"]),
                                p1: String(r["pickup_name"]),
                              }),
                            )
                          )
                            await act("handover_pickup", { _id: r["id"] }, tr("w27.0595"));
                        }}
                      >
                        {tr("w27.0596")}
                      </Button>
                    )}
                    {gate && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const t = await askText(tr("w27.0597"), {
                            required: true,
                          });
                          if (t)
                            await act(
                              "cancel_pickup",
                              { _id: r["id"], _reason: t },
                              tr("w27.0598"),
                            );
                        }}
                      >
                        {tr("w27.0246")}
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}

function DelegateReviews({ S }: { S: string }) {
  useT();
  const refresh = useRefresh();
  const q = useQuery({
    queryKey: ["att-deleg", S],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db.rpc("delegate_reviews", { _school: S });
      if (error) throw error;
      return data as Row[];
    },
  });
  const act = async (id: string, approve: boolean) => {
    const note = approve ? null : await askText(tr("w27.0599"), { required: true });
    if (!approve && !note) return;
    const r = await rpc(
      "decide_delegate",
      { _id: id, _approve: approve, _note: note },
      approve ? tr("w27.0600") : tr("w27.0601"),
    );
    if (r.ok) refresh();
  };
  return (
    <Section title={tr("w27.0602")} desc={tr("w27.0603")}>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.0604")} />
      ) : (
        <ul className="space-y-2">
          {q.data.map((r) => (
            <li
              key={r["id"]}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm"
            >
              <span>
                <b>{r["student_name"]}</b> — {r["section"]}{" "}
                <Badge variant="outline" className="ms-1">
                  {pickupKindL(r["kind"])}
                </Badge>{" "}
                <Badge className="ms-1">{pickupStatusL(r["status"])}</Badge>
                <span className="block text-muted-foreground">
                  {tr("w27.0605")} {r["guardian_name"]} {tr("w27.0606")} {r["pickup_name"]} (
                  {r["relationship"]}
                  {tr("w27.0607")} <span dir="ltr">{r["phone"]}</span> {tr("w27.0608")}{" "}
                  {r["id_last4"]} {tr("w27.0609")} {hmL(r["valid_until"])}
                </span>
              </span>
              <span className="flex gap-1">
                <Button size="sm" onClick={() => act(r["id"], true)}>
                  {tr("w27.0610")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => act(r["id"], false)}>
                  {tr("w27.0538")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ================= Branch comparison (org owner) ================= */
export function CompareTab({ ctx }: { ctx: Ctx }) {
  useT();
  const [from, setFrom] = useState(riyadhToday());
  const [to, setTo] = useState(riyadhToday());
  const q = useQuery({
    queryKey: ["att-compare", ctx.orgId, from, to],
    enabled: !!ctx.orgId,
    queryFn: async () => {
      const { data, error } = await db.rpc("attendance_compare", {
        _org: ctx.orgId,
        _from: from,
        _to: to,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const cols = [
    ["school_name", tr("w27.0611")],
    ["expected", tr("w27.0612")],
    ["resolved", tr("w27.0613")],
    ["unresolved", tr("w27.0614")],
    ["completion_rate", tr("w27.0615")],
    ["records", tr("w27.0616")],
    ["present", tr("w27.0384")],
    ["late", tr("w27.0386")],
    ["absent", tr("w27.0385")],
    ["excused", tr("w27.0387")],
    ["pending", tr("w27.0409")],
    ["early_out", tr("w27.0512")],
    ["attendance_rate", tr("w27.0617")],
  ] as const;
  return (
    <Section title={tr("w27.0013")} desc={tr("w27.0618")}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="cf">{tr("w27.0619")}</Label>
          <Input
            id="cf"
            type="date"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ct">{tr("w27.0620")}</Label>
          <Input
            id="ct"
            type="date"
            value={to}
            min={from}
            max={riyadhToday()}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </div>
        {q.data && (
          <ExportButtons
            title={tr("w27.0013")}
            school={ctx.orgName}
            filters={[tr("w27.0053", { p0: String(from), p1: String(to) })]}
            headers={cols.map(([, l]) => l)}
            rows={() => (q.data ?? []).map((r) => cols.map(([k]) => r[k] ?? ""))}
          />
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.0222")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {cols.map(([k, l]) => (
                  <th key={k} className="px-3 py-2 text-start font-semibold">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r["school_id"]} className="border-t">
                  {cols.map(([k]) => (
                    <td key={k} className="px-3 py-2">
                      {r[k] ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ================= Cards & authorized pickup persons ================= */
export function CardsTab({ ctx }: { ctx: Ctx }) {
  useT();
  const S = ctx.schoolId;
  const st = useStudents(S);
  const refresh = useRefresh();
  const cards = useQuery({
    queryKey: ["att-cards", S],
    queryFn: async () => {
      const { data, error } = await db
        .from("student_cards")
        .select("id, student_id, token, status, issued_at")
        .eq("school_id", S)
        .eq("status", "active");
      if (error) throw error;
      return data as Row[];
    },
  });
  const [persons, setPersons] = useState<Row | null>(null);
  const t = useListTools([
    {
      key: "c",
      label: tr("w27.0621"),
      options: [
        { value: "yes", label: tr("w27.0622") },
        { value: "no", label: tr("w27.0623") },
      ],
    },
  ]);
  const byStudent = new Map((cards.data ?? []).map((c) => [c["student_id"], c]));
  const rows = applyListTools(
    t,
    st.data ?? [],
    (s) => `${s["full_name"]} ${sectionOf(s)}`,
    (s) => (byStudent.has(s["id"]) ? "yes" : "no"),
  );
  const print = async (list: Row[]) => {
    const { default: JsBarcode } = await import("jsbarcode");
    const html = list
      .map((s) => {
        const c = byStudent.get(s["id"]);
        if (!c) return "";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        JsBarcode(svg, c["token"], {
          format: "CODE128",
          width: 3,
          height: 70,
          displayValue: true,
          fontSize: 14,
          margin: 6,
        });
        const h = (x: unknown) =>
          String(x ?? "").replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
        return tr("w27.0624", {
          p0: String(h(s["full_name"])),
          p1: String(h(ctx.schoolName)),
          p2: String(h(sectionOf(s))),
          p3: String(h(String(s["id"]).slice(0, 8))),
          p4: String(svg.outerHTML),
        });
      })
      .join("");
    if (!html) return void toast.error(tr("w27.0625"));
    const w = window.open("", "_blank");
    if (!w) return void toast.error(tr("w27.0626"));
    w.document.write(
      `<html dir="${isRtlLang() ? "rtl" : "ltr"}"><head><title>${tr("w27.0629")}</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet"><style>body{font-family:Cairo,sans-serif;display:flex;flex-wrap:wrap;gap:8px}.card{width:85mm;height:54mm;border:1px solid #999;border-radius:8px;padding:8px;box-sizing:border-box;display:flex;flex-direction:column;gap:2px}.n{font-weight:700;font-size:15px}.m{font-size:11px;color:#444}svg{max-width:100%;height:auto;margin-top:auto;align-self:center}.f{font-size:9px;color:#666}@media print{.card{break-inside:avoid}}</style></head><body>${html}<script>setTimeout(()=>print(),600)</script></body></html>`,
    );
    w.document.close();
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("w27.0627")}</p>
      <ListTools
        s={t}
        placeholder={tr("w27.0628")}
        count={rows.length}
        exp={{
          title: tr("w27.0629"),
          school: ctx.schoolName,
          headers: [tr("w27.0172"), tr("w27.0049"), tr("w27.0621"), tr("w27.0630")],
          rows: () =>
            rows.map((s) => [
              s["full_name"],
              sectionOf(s),
              byStudent.has(s["id"]) ? tr("w27.0631") : tr("w27.0632"),
              byStudent.get(s["id"])?.["issued_at"]?.slice(0, 10) ?? "",
            ]),
        }}
      />
      <Button size="sm" variant="outline" onClick={() => print(rows)}>
        <Printer className="size-4" />
        {tr("w27.0633")}
      </Button>
      {st.isLoading ? (
        <LoadingState />
      ) : !rows.length ? (
        <EmptyState title={tr("w27.0634")} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((s) => {
            const c = byStudent.get(s["id"]);
            return (
              <li
                key={s["id"]}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
              >
                <span>
                  <b>{s["full_name"]}</b>{" "}
                  <span className="text-muted-foreground">— {sectionOf(s)}</span>{" "}
                  {c ? (
                    <Badge variant="secondary">{tr("w27.0635")}</Badge>
                  ) : (
                    <Badge variant="outline">{tr("w27.0623")}</Badge>
                  )}
                </span>
                <span className="flex flex-wrap gap-1">
                  {!c ? (
                    <Button
                      size="sm"
                      onClick={async () => {
                        const r = await rpc(
                          "issue_student_card",
                          { _student: s["id"], _reason: null },
                          tr("w27.0636"),
                        );
                        if (r.ok) refresh();
                      }}
                    >
                      {tr("w27.0637")}
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="outline" onClick={() => print([s])}>
                        {tr("w27.0138")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const t2 = await askText(tr("w27.0638"), {
                            required: true,
                          });
                          if (t2) {
                            const r = await rpc(
                              "issue_student_card",
                              { _student: s["id"], _reason: t2 },
                              tr("w27.0639"),
                            );
                            if (r.ok) refresh();
                          }
                        }}
                      >
                        {tr("w27.0640")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const t2 = await askText(tr("w27.0597"), {
                            required: true,
                          });
                          if (t2) {
                            const r = await rpc(
                              "revoke_student_card",
                              { _card: c["id"], _reason: t2 },
                              tr("w27.0641"),
                            );
                            if (r.ok) refresh();
                          }
                        }}
                      >
                        {tr("w27.0246")}
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setPersons(s)}>
                    {tr("w27.0642")}
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!persons} onOpenChange={(o) => !o && setPersons(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tr("w27.0643")} {persons?.["full_name"]}
            </DialogTitle>
          </DialogHeader>
          {persons && <Persons student={persons} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Persons({ student }: { student: Row }) {
  useT();
  const q = useQuery({
    queryKey: ["att-persons", student["id"]],
    queryFn: async () => {
      const { data, error } = await db
        .from("authorized_pickups")
        .select("*")
        .eq("student_id", student["id"])
        .order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  const [f, setF] = useState({ name: "", nid: "", rel: "", phone: "" });
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">{tr("w27.0644")}</p>
      <ul className="space-y-1">
        {(q.data ?? []).map((p) => (
          <li
            key={p["id"]}
            className="flex items-center justify-between rounded border px-3 py-1.5"
          >
            <span>
              {p["full_name"]} — {p["relationship"] ?? ""} — {p["national_id"] ?? ""}
              {!p["active"] && tr("w27.0645")}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const r = await rpc("set_authorized_pickup_active", {
                  _id: p["id"],
                  _active: !p["active"],
                });
                if (r.ok) q.refetch();
              }}
            >
              {p["active"] ? tr("w27.0646") : tr("w27.0647")}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-2 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await rpc(
            "add_authorized_pickup",
            {
              _student: student["id"],
              _name: f.name,
              _national_id: f.nid || null,
              _relationship: f.rel || null,
              _phone: f.phone || null,
            },
            tr("w27.0648"),
          );
          if (r.ok) {
            setF({ name: "", nid: "", rel: "", phone: "" });
            q.refetch();
          }
        }}
      >
        <Input
          placeholder={tr("w27.0649")}
          aria-label={tr("w27.0650")}
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <Input
          placeholder={tr("w27.0651")}
          aria-label={tr("w27.0651")}
          value={f.nid}
          onChange={(e) => setF({ ...f, nid: e.target.value })}
        />
        <Input
          placeholder={tr("w27.0652")}
          aria-label={tr("w27.0652")}
          value={f.rel}
          onChange={(e) => setF({ ...f, rel: e.target.value })}
        />
        <Input
          placeholder={tr("w27.0653")}
          aria-label={tr("w27.0653")}
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
        <Button className="sm:col-span-2">{tr("w27.0654")}</Button>
      </form>
    </div>
  );
}

/* ================= Records (search/filters/export) + timeline + corrections ================= */
export function RecordsTab({ ctx, canCorrect }: { ctx: Ctx; canCorrect: boolean }) {
  useT();
  const S = ctx.schoolId;
  const year = useWorkspaceYear(S)?.year;
  const [from, setFrom] = useState(year?.start_date ?? riyadhToday());
  const [to, setTo] = useState(
    year ? (year.end_date < riyadhToday() ? year.end_date : riyadhToday()) : riyadhToday(),
  );
  const [timeline, setTimeline] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ["att-records", S, from, to, year?.id],
    queryFn: async () => {
      const start = year && from < year.start_date ? year.start_date : from;
      const end = year && to > year.end_date ? year.end_date : to;
      if (start > end) return [];
      const { data, error } = await db.rpc("att_day_rows", {
        _school: S,
        _from: start,
        _to: end,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const sections = [...new Set((q.data ?? []).map((d) => d["section"]))].sort();
  const t = useListTools([
    {
      key: "status",
      label: tr("w27.0195"),
      options: Object.keys(DAY_STATUS).map((value) => ({
        value,
        label: dayStatusL(value),
      })),
    },
    {
      key: "section",
      label: tr("w27.0049"),
      options: sections.map((s) => ({ value: s, label: s })),
    },
  ]);
  const rows = applyListTools(
    t,
    q.data ?? [],
    (d) => d["student_name"] ?? "",
    (d, k) => (k === "status" ? d["status"] : d["section"]),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="rf">{tr("w27.0619")}</Label>
          <Input
            id="rf"
            type="date"
            value={from}
            min={year?.start_date}
            max={year?.end_date}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rt">{tr("w27.0620")}</Label>
          <Input
            id="rt"
            type="date"
            value={to}
            min={year?.start_date}
            max={year?.end_date}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </div>
      </div>
      <ListTools
        s={t}
        placeholder={tr("w27.0655")}
        count={rows.length}
        exp={{
          title: tr("w27.0656", { p0: String(from), p1: String(to) }),
          school: ctx.schoolName,
          headers: recordHeadersL(),
          rows: () => rows.map((d) => recordRowL(d)),
        }}
      />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={q.data?.length ? tr("w27.0657") : tr("w27.0658")} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.slice(0, 300).map((d) => (
            <li
              key={d["id"]}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
            >
              <span>
                <span className="text-muted-foreground">{d["date"]}</span> •{" "}
                <button
                  className="font-semibold hover:text-primary"
                  onClick={() =>
                    setTimeline({
                      id: d["student_id"],
                      name: d["student_name"],
                    })
                  }
                >
                  {d["student_name"]}
                </button>{" "}
                <span className="text-muted-foreground">— {d["section"]}</span>
                {d["escalated_at"] && (
                  <Badge
                    variant="outline"
                    className="ms-2 border-warning text-warning"
                    title={d["escalation_note"] ?? ""}
                  >
                    {tr("w27.0509")}
                  </Badge>
                )}
              </span>
              <span className="flex items-center gap-2">
                <Pill s={d["status"]} />
                {d["status"] === "late" && (
                  <span className="text-xs">
                    {d["late_minutes"]} {tr("w27.0343")}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">{hmL(d["first_in_at"])}</span>
                {canCorrect && d["status"] !== "pending_review" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const ns = await askText(tr("w27.0659"), {
                        required: true,
                      });
                      if (!ns) return;
                      const map: Record<string, string> = {
                        حاضر: "present",
                        متأخر: "late",
                        غائب: "absent",
                        بعذر: "excused",
                        present: "present",
                        late: "late",
                        absent: "absent",
                        excused: "excused",
                      };
                      const st = map[ns.trim().toLowerCase()];
                      if (!st) return void toast.error(tr("w27.0660"));
                      let late = 0;
                      if (st === "late") {
                        const m = await askText(tr("w27.0661"), {
                          required: true,
                        });
                        if (!m) return;
                        late = Number(m) || 1;
                      }
                      const why = await askText(tr("w27.0662"), {
                        required: true,
                      });
                      if (!why) return;
                      await rpc(
                        "request_attendance_correction",
                        {
                          _day: d["id"],
                          _new_status: st,
                          _new_late: late,
                          _reason: why,
                        },
                        tr("w27.0663"),
                      );
                    }}
                  >
                    {tr("w27.0664")}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 300 && (
        <p className="text-xs text-muted-foreground">
          {tr("w27.0665")}
          {rows.length}).
        </p>
      )}
      <Dialog open={!!timeline} onOpenChange={(o) => !o && setTimeline(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {tr("w27.0666")} {timeline?.["name"]}
            </DialogTitle>
          </DialogHeader>
          {timeline && <StudentTimeline studentId={timeline["id"]} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Chronological record (days + gate movements + requests). Shared by staff, guardian and student views; RLS scopes the rows. */
export function StudentTimeline({ studentId, days = 30 }: { studentId: string; days?: number }) {
  useT();
  const from = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ["att-timeline", studentId, from],
    queryFn: async () => {
      const [d, m, r] = await Promise.all([
        db
          .from("attendance_days")
          .select("date, status, late_minutes, first_in_at, note")
          .eq("student_id", studentId)
          .gte("date", from),
        db
          .from("gate_movements")
          .select("date, kind, at, note")
          .eq("student_id", studentId)
          .gte("date", from),
        db
          .from("pickup_requests")
          .select("req_date, kind, status, created_at, handed_at, pickup_name")
          .eq("student_id", studentId)
          .gte("req_date", from),
      ]);
      const err = d.error ?? m.error;
      if (err) throw err;
      type E = { at: string; date: string; text: string; tone?: string };
      const ev: E[] = [
        ...((d.data ?? []) as Row[]).map((x) => ({
          at: x["first_in_at"] ?? x["date"] + "T00:00:00Z",
          date: x["date"],
          text: tr("w27.0667", {
            p0: String(dayStatusL(x["status"])),
            p1: String(
              x["status"] === "late" ? tr("w27.0668", { p0: String(x["late_minutes"]) }) : "",
            ),
            p2: String(x["note"] ? ` — ${x["note"]}` : ""),
          }),
          tone: x["status"],
        })),
        ...((m.data ?? []) as Row[])
          .filter((x) => x["kind"] !== "in")
          .map((x) => ({
            at: x["at"],
            date: x["date"],
            text: `${moveKindL(x["kind"])} ${hmL(x["at"])}${x["note"] ? ` — ${x["note"]}` : ""}`,
          })),
        ...((r.data ?? []) as Row[]).map((x) => ({
          at: x["created_at"],
          date: x["req_date"],
          text: tr("w27.0669", {
            p0: String(pickupKindL(x["kind"])),
            p1: String(pickupStatusL(x["status"])),
            p2: String(x["pickup_name"]),
          }),
        })),
      ];
      return ev.sort((a, b) => b.at.localeCompare(a.at));
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <EmptyState title={tr("w27.0670", { p0: String(days) })} />;
  return (
    <ol className="max-h-[60vh] space-y-1 overflow-auto text-sm">
      {q.data.map((e, i) => (
        <li key={i} className="flex gap-3 rounded border px-3 py-1.5">
          <span className="w-24 shrink-0 text-muted-foreground">{e.date}</span>
          <span>
            {e.tone ? <Pill s={e.tone} /> : null}{" "}
            {e.tone ? e.text.replace(dayStatusL(e.tone), "") : e.text}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ================= Counselor follow-up (no automatic penalties) ================= */
export function FollowupTab({ ctx }: { ctx: Ctx }) {
  useT();
  const S = ctx.schoolId;
  const [days, setDays] = useState(30);
  const [min, setMin] = useState(3);
  const [tl, setTl] = useState<Row | null>(null);
  const from = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ["att-alerts", S, from, min],
    queryFn: async () => {
      const { data, error } = await db.rpc("attendance_alerts", {
        _school: S,
        _from: from,
        _to: riyadhToday(),
        _min: min,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("w27.0671")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="fd">{tr("w27.0672")}</Label>
          <Input
            id="fd"
            type="number"
            min={1}
            max={180}
            value={days}
            onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 30))}
            className="w-28"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="fm">{tr("w27.0673")}</Label>
          <Input
            id="fm"
            type="number"
            min={1}
            value={min}
            onChange={(e) => setMin(Math.max(1, Number(e.target.value) || 1))}
            className="w-28"
          />
        </div>
        {!!q.data?.length && (
          <ExportButtons
            title={tr("w27.0674")}
            school={ctx.schoolName}
            filters={[tr("w27.0675", { p0: String(days) }), tr("w27.0676", { p0: String(min) })]}
            headers={[
              tr("w27.0172"),
              tr("w27.0049"),
              tr("w27.0677"),
              tr("w27.0678"),
              tr("w27.0512"),
            ]}
            rows={() =>
              (q.data ?? []).map((r) => [
                r["student_name"],
                r["section"],
                r["late"],
                r["absent"],
                r["early_out"],
              ])
            }
          />
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.0679")} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {q.data.map((r) => (
            <li
              key={r["student_id"]}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
            >
              <button
                className="font-semibold hover:text-primary"
                onClick={() => setTl({ id: r["student_id"], name: r["student_name"] })}
              >
                {r["student_name"]}
              </button>
              <span className="text-muted-foreground">
                {r["section"]} {tr("w27.0680")} {r["late"]} {tr("w27.0681")} {r["absent"]}{" "}
                {tr("w27.0682")} {r["early_out"]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!tl} onOpenChange={(o) => !o && setTl(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {tr("w27.0666")} {tl?.["name"]}
            </DialogTitle>
          </DialogHeader>
          {tl && <StudentTimeline studentId={tl["id"]} days={days} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CallButton({
  name,
  section,
  school,
  pickup,
}: {
  name: string;
  section?: string | null;
  school: string;
  pickup: string;
}) {
  useT();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="ms-2 h-7 gap-1 px-2"
      disabled={busy}
      title={tr("w27.0683")}
      onClick={async () => {
        const text = announceText(name, section);
        if (isQueued(text)) return void toast.info(tr("w27.0684"));
        setBusy(true);
        toast.success(tr("w27.0685", { p0: String(name) }));
        try {
          await enqueueCall(text, school, pickup);
        } catch (e) {
          toast.error(tr("w27.0686", { p0: String(e instanceof Error ? e.message : e) }));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Volume2 className="size-3.5" />
      {busy ? tr("w27.0687") : tr("w27.0688")}
    </Button>
  );
}

export function CallQueueBadge() {
  useT();
  const [n, setN] = useState(0);
  useEffect(() => onQueueSize(setN), []);
  return n ? (
    <Badge variant="outline" className="gap-1">
      <Volume2 className="size-3" />
      {tr("w27.0689")} {n}
    </Badge>
  ) : null;
}
