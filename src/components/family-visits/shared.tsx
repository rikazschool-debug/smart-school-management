import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { rpc } from "@/components/hr/shared";
import { Pill, addDays, dayName, riyadhToday } from "@/components/admin/shared";
import { arabicError } from "@/lib/session";
import { useT, tr } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";
import { lz } from "@/i18n/lazy";

/** Guardian visits (gv_*): every rule lives in SQL; these are display mirrors only. */
export type Visit = {
  id: string;
  rev: number;
  school_id: string;
  school: string;
  student_id: string;
  student: string;
  section: string | null;
  guardian: string;
  host_id: string | null;
  host: string | null;
  slot_date: string;
  slot_time: string;
  status: string;
  source: "school" | "guardian";
  arrived_at: string | null;
  left_at: string | null;
  reason_cat?: string;
  details?: string | null;
  awaiting?: "guardian" | "school" | null;
  conf_date?: string | null;
  conf_time?: string | null;
  proposed_by?: string | null;
  decision_reason?: string | null;
  internal_note?: string | null;
  guardian_phone?: string | null;
  guardian_id_tail?: string;
  created_at?: string;
};
export type VisitDetail = Visit & {
  level: "full" | "family" | "reception";
  side: "guardian" | "school" | null;
  reception: boolean;
  can_note: boolean;
  events: {
    action: string;
    at: string;
    by: string | null;
    details: Record<string, unknown>;
    internal: boolean;
  }[];
};
export type Caps = {
  view: boolean;
  manage: boolean;
  settings: boolean;
  reception: boolean;
  host: boolean;
  guardian: boolean;
  configured: boolean;
};

export const STATUS: Record<string, [string, "muted" | "warn" | "ok" | "bad"]> = lz(() => ({
  pending: [tr("ws19.shared.1"), "warn"],
  proposed: [tr("ws19.shared.2"), "warn"],
  confirmed: [tr("ws19.shared.3"), "ok"],
  rejected: [tr("ws19.shared.4"), "bad"],
  cancelled: [tr("ws19.shared.5"), "bad"],
  arrived: [tr("ws19.shared.6"), "ok"],
  no_show: [tr("ws19.shared.7"), "bad"],
  completed: [tr("ws19.shared.8"), "muted"],
  expired: [tr("ws19.shared.9"), "muted"],
}));
export const REASONS: Record<string, string> = lz(() => ({
  academic: tr("ws19.shared.10"),
  behavior: tr("ws19.shared.11"),
  attendance: tr("ws19.shared.12"),
  health: tr("ws19.shared.13"),
  admin: tr("ws19.shared.14"),
  other: tr("ws19.shared.15"),
}));
export const SOURCE: Record<string, string> = lz(() => ({
  school: tr("ws19.shared.16"),
  guardian: tr("ws19.shared.17"),
}));
export const EVENT: Record<string, string> = lz(() => ({
  create: tr("ws19.shared.18"),
  confirm: tr("ws19.shared.19"),
  propose: tr("ws19.shared.20"),
  keep: tr("ws19.shared.21"),
  decline: tr("ws19.shared.22"),
  cancel: tr("ws19.shared.23"),
  arrive: tr("ws19.shared.24"),
  no_show: tr("ws19.shared.7"),
  depart: tr("ws19.shared.25"),
  note: tr("ws19.shared.26"),
  host: tr("ws19.shared.27"),
  expired: tr("ws19.shared.28"),
  proposal_expired: tr("ws19.shared.29"),
}));
export const DAYS = lz(() => [
  tr("ws19.shared.30"),
  tr("ws19.shared.31"),
  tr("ws19.shared.32"),
  tr("ws19.shared.33"),
  tr("ws19.shared.34"),
  tr("ws19.shared.35"),
  tr("ws19.shared.36"),
]);

export function StatusPill({ s }: { s: string }) {
  const [l, t] = STATUS[s] ?? [s, "muted" as const];
  return <Pill tone={t}>{l}</Pill>;
}

/** Who must act next, in words both sides understand. */
export function awaitingText(v: Visit, mySide: "guardian" | "school" | null) {
  if (!["pending", "proposed"].includes(v.status) || !v.awaiting) return null;
  if (mySide && v.awaiting === mySide) return tr("ws19.shared.37");
  return v.awaiting === "guardian" ? tr("ws19.shared.38") : tr("ws19.shared.39");
}

/** Free slots from the server (school settings, closures, past times and taken slots already applied). */
export function SlotPicker({
  school,
  exclude,
  value,
  onChange,
}: {
  school: string;
  exclude?: string | undefined;
  value: { d: string; t: string } | null;
  onChange: (v: { d: string; t: string }) => void;
}) {
  const tr = useT();
  const from = riyadhToday();
  const to = addDays(from, 20);
  const q = useQuery({
    queryKey: ["gv-slots", school, from, exclude ?? null],
    refetchInterval: 20_000,
    queryFn: () =>
      rpc<{ day: string; at: string; free: boolean }[]>("gv_slots", {
        _school: school,
        _from: from,
        _to: to,
        _exclude: exclude ?? null,
      }),
  });
  if (q.isLoading) return <p className="text-xs text-muted-foreground">{tr("ws19.shared.40")}</p>;
  if (q.error) return <p className="text-xs text-destructive">{arabicError(q.error)}</p>;
  const rows = q.data ?? [];
  if (!rows.length)
    return (
      <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        {tr("ws19.shared.41")}
      </p>
    );
  const days = [...new Set(rows.map((r) => r.day))];
  return (
    <div
      className="max-h-72 space-y-2 overflow-y-auto rounded-lg border p-2"
      role="group"
      aria-label={tr("ws19.shared.42")}
    >
      {days.map((d) => (
        <div key={d}>
          <p className="mb-1 text-xs font-semibold">
            {dayName(d)} {d}
          </p>
          <div className="flex flex-wrap gap-1">
            {rows
              .filter((r) => r.day === d)
              .map((r) => {
                const on = value?.d === d && value?.t === r.at;
                return (
                  <button
                    key={r.at}
                    type="button"
                    disabled={!r.free}
                    aria-pressed={on}
                    onClick={() => onChange({ d, t: r.at })}
                    className={`min-h-9 rounded-md border px-2 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : r.free ? "hover:bg-muted" : "cursor-not-allowed bg-muted text-muted-foreground line-through"}`}
                  >
                    {r.at}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Month calendar: days with free slots are selectable, then the times of the chosen day. Same gv_slots source. */
export function CalendarSlotPicker({
  school,
  value,
  onChange,
}: {
  school: string;
  value: { d: string; t: string } | null;
  onChange: (v: { d: string; t: string }) => void;
}) {
  const tr = useT();
  const from = riyadhToday();
  const to = addDays(from, 41);
  const q = useQuery({
    queryKey: ["gv-slots", school, from, "cal"],
    refetchInterval: 20_000,
    queryFn: () =>
      rpc<{ day: string; at: string; free: boolean }[]>("gv_slots", {
        _school: school,
        _from: from,
        _to: to,
        _exclude: null,
      }),
  });
  const [month, setMonth] = useState(from.slice(0, 7));
  const [day, setDay] = useState<string | null>(value?.d ?? null);
  if (q.isLoading) return <p className="text-xs text-muted-foreground">{tr("ws19.shared.40")}</p>;
  if (q.error) return <p className="text-xs text-destructive">{arabicError(q.error)}</p>;
  const rows = q.data ?? [];
  if (!rows.length)
    return (
      <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        {tr("ws19.shared.43")}
      </p>
    );
  const free = new Map<string, number>();
  for (const r of rows) if (r.free) free.set(r.day, (free.get(r.day) ?? 0) + 1);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = first.getUTCDay(); // Sunday-first grid
  const cells: (string | null)[] = [
    ...Array(lead).fill(null),
    ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const minM = from.slice(0, 7),
    maxM = to.slice(0, 7);
  const title = first.toLocaleDateString(lc("ar-SA-u-ca-gregory"), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div role="group" aria-label={tr("ws19.shared.44")}>
        <div className="mb-2 flex items-center justify-between">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={month <= minM}
            onClick={() => shift(-1)}
          >
            {tr("ws19.shared.45")}
          </Button>
          <span className="text-sm font-semibold">{title}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={month >= maxM}
            onClick={() => shift(1)}
          >
            {tr("ws19.shared.46")}
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
          {DAYS.map((d) => (
            <span key={d}>{d.slice(0, 3)}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const n = free.get(d) ?? 0;
            const on = day === d;
            return (
              <button
                key={d}
                type="button"
                disabled={!n}
                aria-pressed={on}
                aria-label={`${dayName(d)} ${d}${n ? tr("ws19.shared.47", { n: String(n) }) : tr("ws19.shared.48")}`}
                onClick={() => setDay(d)}
                className={`flex aspect-square min-h-9 flex-col items-center justify-center rounded-md border text-xs ${on ? "border-primary bg-primary text-primary-foreground" : n ? "border-primary/40 bg-primary/5 hover:bg-primary/15" : "cursor-not-allowed border-transparent text-muted-foreground/50"}`}
              >
                <span className="font-semibold">{Number(d.slice(8))}</span>
                {n > 0 && <span className="text-[10px] opacity-80">{n}</span>}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">{tr("ws19.shared.49")}</p>
      </div>
      <div>
        {!day ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            {tr("ws19.shared.50")}
          </p>
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold">
              {dayName(day)} {day}
            </p>
            <div className="flex flex-wrap gap-1" role="group" aria-label={tr("ws19.shared.51")}>
              {rows
                .filter((r) => r.day === day)
                .map((r) => {
                  const on = value?.d === day && value?.t === r.at;
                  return (
                    <button
                      key={r.at}
                      type="button"
                      disabled={!r.free}
                      aria-pressed={on}
                      onClick={() => onChange({ d: day, t: r.at })}
                      className={`min-h-9 rounded-md border px-3 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : r.free ? "hover:bg-muted" : "cursor-not-allowed bg-muted text-muted-foreground line-through"}`}
                    >
                      {r.at}
                    </button>
                  );
                })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
