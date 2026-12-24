// HR attendance: shared labels + employee self-service («حضوري»). Data comes only from hr_att_* RPCs;
// the server computes each day from raw punches and decides who may see or correct what.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { arabicError } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { fmtDate, getLang, localeOf, t, useT } from "@/i18n";
import { lab } from "@/i18n/ws17";

export type AttDay = {
  date: string;
  status: string;
  shift: string | null;
  first_in: string | null;
  last_out: string | null;
  late_min: number;
  early_min: number;
  worked_min: number;
  punches: number;
  duplicates: number;
  closed: boolean;
};
export type AttCorr = {
  id: string;
  date: string;
  kind: "punch" | "excuse";
  at: string | null;
  reason: string;
  status: string;
  decision_reason: string | null;
};
export type EmpDays = {
  employee: { employee: string; employee_no: string; school: string | null };
  days: AttDay[];
  punches: { at: string; source: string; reason: string | null }[];
  shifts: {
    shift: string;
    start_time: string;
    end_time: string;
    start_date: string;
    end_date: string | null;
  }[];
  corrections: AttCorr[];
};

export const AT_STATUS: Record<string, string> = {
  present: "حاضر",
  late: "متأخر",
  absent: "غائب",
  incomplete: "بصمة ناقصة",
  leave: "إجازة معتمدة",
  off: "يوم راحة",
  holiday: "عطلة",
  excused: "معذور",
  no_shift: "بلا وردية",
  pending: "اليوم جارٍ",
};
export const SOURCE: Record<string, string> = {
  manual: "يدوي",
  import: "استيراد",
  device: "جهاز",
  mobile: "جوال",
  correction: "تصحيح معتمد",
};
export const CORR_STATUS: Record<string, string> = {
  pending: "قيد المراجعة",
  applied: "معتمد",
  rejected: "مرفوض",
  withdrawn: "مسحوب",
};
export const tm = (s: string | null | undefined) =>
  s
    ? new Intl.DateTimeFormat(localeOf(getLang()), {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Riyadh",
      }).format(new Date(s))
    : "—";
export const dtm = (s: string) => fmtDate(s, { dateStyle: "short", timeStyle: "short" });
export const riyadhToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) =>
  new Date(new Date(d + "T00:00:00Z").getTime() + n * 864e5).toISOString().slice(0, 10);
export const mins = (n: number) =>
  n ? t("hr.att.mins", { h: Math.floor(n / 60), m: n % 60 }) : "0";

export function AttStatus({ s }: { s: string }) {
  const t = useT();
  const cls =
    s === "present"
      ? "bg-success/10 text-success"
      : s === "late" || s === "incomplete"
        ? "bg-warning/10 text-warning"
        : s === "absent"
          ? "bg-destructive/10 text-destructive"
          : "bg-muted text-muted-foreground";
  return (
    <span className={"shrink-0 rounded px-1.5 text-xs " + cls}>
      {lab(t, "hr.att.st." + s, AT_STATUS[s] ?? s)}
    </span>
  );
}

export function DayRow({ d, name }: { d: AttDay; name?: string }) {
  const t = useT();
  return (
    <div className="rounded-xl border bg-card p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-semibold">
          {name ?? <bdi dir="ltr">{d.date}</bdi>}
        </span>
        {d.closed && <span className="rounded bg-muted px-1.5 text-xs">{t("hr.att.closed")}</span>}
        <AttStatus s={d.status} />
      </div>
      <p className="text-xs text-muted-foreground">
        {d.shift ?? t("hr.att.noShift")} · {t("hr.att.in", { time: tm(d.first_in) })} ·{" "}
        {t("hr.att.out", { time: tm(d.last_out) })}
        {d.late_min ? t("hr.att.late", { n: d.late_min }) : ""}
        {d.early_min ? t("hr.att.early", { n: d.early_min }) : ""}
        {d.worked_min ? t("hr.att.worked", { dur: mins(d.worked_min) }) : ""}
        {d.duplicates ? t("hr.att.dups", { n: d.duplicates }) : ""}
      </p>
    </div>
  );
}

/** One fresh high-accuracy reading, taken only at the moment of punching. */
function readPosition(): Promise<GeolocationPosition> {
  return new Promise((res, rej) => {
    if (!("geolocation" in navigator)) {
      rej(new Error(t("hr.att.geoUnsupported")));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      res,
      (e) =>
        rej(
          new Error(
            e.code === 1
              ? t("hr.att.geoDenied")
              : e.code === 3
                ? t("hr.att.geoTimeout")
                : t("hr.att.geoFailed"),
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

/** Employee self-service: own days, shifts, raw punches, correction requests. */
export function MyAttendance({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const today = riyadhToday();
  const [from, setFrom] = useState(addDays(today, -13));
  const q = useQuery({
    queryKey: ["hr-att-mine", org, from, today],
    queryFn: () =>
      rpc<
        EmpDays & {
          employee: false | EmpDays["employee"];
          allow_self_punch: boolean;
          punch_schools: { id: string; name: string; configured: boolean }[];
        }
      >("hr_att_my", { _org: org, _from: from, _to: today }),
  });
  const [f, setF] = useState({ date: "", kind: "punch", time: "", reason: "" });
  const inv = () => qc.invalidateQueries({ queryKey: ["hr-att-mine"] });
  const req = useMutation({
    mutationFn: () =>
      rpc("hr_att_corr_request", {
        _org: org,
        _date: f.date,
        _kind: f.kind,
        _at: f.kind === "punch" ? `${f.date}T${f.time}:00+03:00` : null,
        _reason: f.reason,
      }),
    onSuccess: () => {
      toast.success(t("hr.att.corrSent"));
      setF({ date: "", kind: "punch", time: "", reason: "" });
      inv();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => rpc("hr_att_corr_withdraw", { _id: id }),
    onSuccess: () => {
      toast.success(t("hr.att.withdrawn"));
      inv();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const [pkey] = useState(() => crypto.randomUUID());
  const [school, setSchool] = useState("");
  const [locErr, setLocErr] = useState<string | null>(null);
  const punch = useMutation({
    mutationFn: async (sid: string) => {
      setLocErr(null);
      const pos = await readPosition();
      return rpc<{ duplicate: boolean; distance_m: number }>("hr_att_self_punch", {
        _org: org,
        _key: pkey + ":" + Math.floor(Date.now() / 60000),
        _school: sid,
        _lat: pos.coords.latitude,
        _lng: pos.coords.longitude,
        _accuracy: pos.coords.accuracy,
        _read_at: new Date(pos.timestamp).toISOString(),
      });
    },
    onSuccess: (r) => {
      toast.success(r.duplicate ? t("hr.att.punchDup") : t("hr.att.punchOk", { d: r.distance_m }));
      inv();
    },
    onError: (e) => {
      const m = arabicError(e);
      setLocErr(m);
      toast.error(m);
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.employee) return <EmptyState title={t("hr.att.noFile")} hint={t("hr.att.contactHr")} />;
  const live = d.shifts.find((s) => s.start_date <= today && (!s.end_date || s.end_date >= today));
  return (
    <div className="space-y-4">
      <Section
        title={t("hr.att.myShift")}
        desc={
          live
            ? t("hr.att.shiftRange", {
                shift: live.shift,
                from: live.start_time,
                to: live.end_time,
              })
            : t("hr.att.noLiveShift")
        }
        action={
          d.allow_self_punch && d.punch_schools.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {d.punch_schools.length > 1 && (
                <select
                  aria-label={t("hr.att.punchSchool")}
                  className={selectCls("w-44")}
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                >
                  <option value="">{t("hr.att.pickSchool")}</option>
                  {d.punch_schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <Button
                size="sm"
                disabled={punch.isPending}
                onClick={() => {
                  const sid = d.punch_schools.length === 1 ? d.punch_schools[0]!.id : school;
                  if (!sid) {
                    toast.error(t("hr.att.needSchool"));
                    return;
                  }
                  punch.mutate(sid);
                }}
              >
                {punch.isPending ? t("hr.att.locating") : t("hr.att.punchNow")}
              </Button>
            </div>
          ) : undefined
        }
      >
        {d.allow_self_punch && (
          <p className="mb-2 text-xs text-muted-foreground">{t("hr.att.geoNote")}</p>
        )}
        {locErr && (
          <div
            role="alert"
            className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 p-2 text-sm text-destructive"
          >
            <span className="flex-1">{locErr}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={punch.isPending}
              onClick={() => {
                const sid = d.punch_schools.length === 1 ? d.punch_schools[0]!.id : school;
                if (sid) punch.mutate(sid);
              }}
            >
              {t("common.retry")}
            </Button>
          </div>
        )}
        <label className="text-xs text-muted-foreground">
          {t("hr.att.showFrom")}
          <Input
            type="date"
            dir="ltr"
            className="w-full sm:w-44"
            max={today}
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </label>
      </Section>
      <Section title={t("hr.att.myDays")}>
        {d.days.length === 0 ? (
          <EmptyState title={t("hr.att.noDays")} />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {d.days.map((x) => (
              <li key={x.date}>
                <DayRow d={x} />
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t("hr.att.corrTitle")} desc={t("hr.att.corrDesc")}>
        <form
          className="grid gap-2 sm:flex sm:flex-wrap sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!f.date || !f.reason.trim() || (f.kind === "punch" && !f.time)) {
              toast.error(t("hr.att.completeFields"));
              return;
            }
            if (!req.isPending) req.mutate();
          }}
        >
          <div>
            <Label htmlFor="c-d">{t("hr.att.day")}</Label>
            <Input
              id="c-d"
              type="date"
              dir="ltr"
              max={today}
              className="mt-1 w-full sm:w-44"
              value={f.date}
              onChange={(e) => setF({ ...f, date: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="c-k">{t("hr.c.type")}</Label>
            <select
              id="c-k"
              className={selectCls("mt-1 w-full sm:w-36")}
              value={f.kind}
              onChange={(e) => setF({ ...f, kind: e.target.value })}
            >
              <option value="punch">{t("hr.att.kindPunch")}</option>
              <option value="excuse">{t("hr.att.kindExcuse")}</option>
            </select>
          </div>
          {f.kind === "punch" && (
            <div>
              <Label htmlFor="c-t">{t("hr.att.time")}</Label>
              <Input
                id="c-t"
                type="time"
                dir="ltr"
                className="mt-1 w-full sm:w-32"
                value={f.time}
                onChange={(e) => setF({ ...f, time: e.target.value })}
              />
            </div>
          )}
          <div className="sm:flex-1">
            <Label htmlFor="c-r">{t("hr.c.reason")}</Label>
            <Input
              id="c-r"
              className="mt-1 w-full"
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
          </div>
          <Button size="sm" type="submit" disabled={req.isPending}>
            {t("hr.c.send")}
          </Button>
        </form>
        {d.corrections.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {d.corrections.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/40 p-2"
              >
                <bdi dir="ltr">{c.date}</bdi>
                <span>
                  {c.kind === "punch"
                    ? t("hr.att.punchAt", { time: tm(c.at) })
                    : t("hr.att.excuse")}
                </span>
                <span className="flex-1 text-muted-foreground">
                  {c.reason}
                  {c.decision_reason ? ` — ${c.decision_reason}` : ""}
                </span>
                <span className="rounded bg-muted px-1.5 text-xs">
                  {lab(t, "hr.att.corr." + c.status, CORR_STATUS[c.status] ?? c.status)}
                </span>
                {c.status === "pending" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={withdraw.isPending}
                    onClick={() => withdraw.mutate(c.id)}
                  >
                    {t("hr.att.withdraw")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {d.punches.length > 0 && (
        <Section title={t("hr.att.rawPunches")}>
          <ul className="flex flex-wrap gap-2 text-xs">
            {d.punches.map((p, i) => (
              <li key={i} className="rounded border bg-card px-2 py-1">
                {dtm(p.at)} · {lab(t, "hr.att.src." + p.source, SOURCE[p.source] ?? p.source)}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

type TeamRow = {
  employee: string;
  status: string;
  first_in: string | null;
  last_out: string | null;
  late_min: number;
  early_min: number;
};
/** Direct manager: minimal day summary for the team. */
export function TeamAttendance({ org }: { org: string }) {
  const t = useT();
  const today = riyadhToday();
  const [date, setDate] = useState(today);
  const q = useQuery({
    queryKey: ["hr-att-team", org, date],
    queryFn: () => rpc<TeamRow[]>("hr_att_team", { _org: org, _date: date }),
  });
  return (
    <Section
      title={t("hr.att.teamTitle")}
      desc={t("hr.att.teamDesc")}
      action={
        <Input
          aria-label={t("hr.att.day")}
          type="date"
          dir="ltr"
          className="w-40"
          max={today}
          min={addDays(today, -31)}
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
      }
    >
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : (q.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("hr.att.teamEmpty")}</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {q.data!.map((r, i) => (
            <li key={i} className="rounded-xl border bg-card p-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate font-semibold">{r.employee}</span>
                <AttStatus s={r.status} />
              </div>
              <p className="text-xs text-muted-foreground">
                {t("hr.att.in", { time: tm(r.first_in) })} ·{" "}
                {t("hr.att.out", { time: tm(r.last_out) })}
                {r.late_min ? t("hr.att.late", { n: r.late_min }) : ""}
                {r.early_min ? t("hr.att.early", { n: r.early_min }) : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
