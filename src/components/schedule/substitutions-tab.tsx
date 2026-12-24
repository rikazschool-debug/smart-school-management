import { askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db, useOptions, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportButtons } from "@/components/list-tools";
import { arabicError, type AppContext } from "@/lib/session";
import { todayISO, useCurrentTimetable, useSlots } from "@/lib/schedule";
import { dayNamesL, slotLabelL } from "@/i18n/ws27-labels";
import { tr, useT } from "@/i18n";

const sel = selectCls("w-full");

/** «البدلاء» tab: one day's teacher absences, affected periods, substitute suggestion/assignment/cancel.
 *  Substitutions are per date+slot rows (record_absence/assign_substitute/cancel_substitution); they never change the base timetable. */
export function SubstitutionsTab({
  ctx,
  initialTeacher,
  initialDate,
}: {
  ctx: AppContext & { schoolId: string };
  initialTeacher?: string | undefined;
  initialDate?: string | undefined;
}) {
  useT();
  const S = ctx.schoolId;
  const qc = useQueryClient();
  // opened from a dashboard absence alert: that day and teacher are pre-picked; recording still goes through record_absence
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [teacher, setTeacher] = useState(initialTeacher ?? "");
  const [note, setNote] = useState("");
  const teachers = useOptions("teachers", "full_name", S);
  const cur = useCurrentTimetable(S, date);
  const slots = useSlots(cur.data);
  const absences = useQuery({
    queryKey: ["absences", S, date],
    queryFn: async () => {
      const { data, error } = await db
        .from("teacher_absences")
        .select("id, note, teacher_id, teachers(full_name)")
        .eq("school_id", S)
        .eq("date", date);
      if (error) throw error;
      return data as Row[];
    },
  });
  const subs = useQuery({
    queryKey: ["subs-day", S, date],
    queryFn: async () => {
      const { data, error } = await db
        .from("substitutions")
        .select(
          "id, slot_id, status, reason, cancel_reason, teachers:substitute_teacher_id(full_name)",
        )
        .eq("school_id", S)
        .eq("date", date)
        .order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["absences", S, date] });
    qc.invalidateQueries({ queryKey: ["subs-day", S, date] });
    qc.invalidateQueries({ queryKey: ["affected"] });
    qc.invalidateQueries({ queryKey: ["subs-week"] });
  };
  const dow = new Date(date + "T00:00:00").getDay();
  const todays = (slots.data ?? []).filter((s) => s["day"] === dow);
  const coveredIds = new Set(
    (subs.data ?? []).filter((x) => x["status"] === "active").map((x) => x["slot_id"]),
  );
  const absentIds = new Set((absences.data ?? []).map((a) => a["teacher_id"]));
  const uncovered = todays.filter(
    (s) => absentIds.has(s["teacher_id"]) && !coveredIds.has(s["id"]),
  );

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">{tr("w27.1632")}</p>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="d">{tr("w27.0416")}</Label>
          <Input
            id="d"
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <span className="pb-2 text-sm text-muted-foreground">
          {dayNamesL()[dow]} — {todays.length} {tr("w27.1633")} {uncovered.length} {tr("w27.1634")}
        </span>
        {(subs.data?.length ?? 0) + (absences.data?.length ?? 0) > 0 && (
          <ExportButtons
            title={tr("w27.1635", { p0: String(date) })}
            school={ctx.schoolName}
            filters={[tr("w27.0365", { p0: String(date) })]}
            headers={[
              tr("w27.1636"),
              tr("w27.0046"),
              tr("w27.0048"),
              tr("w27.0049"),
              tr("w27.0051"),
              tr("w27.0195"),
              tr("w27.0558"),
            ]}
            rows={() =>
              todays
                .filter((sl) => absentIds.has(sl["teacher_id"]))
                .flatMap((sl) => {
                  const l = slotLabelL(sl);
                  const hist = (subs.data ?? []).filter((x) => x["slot_id"] === sl["id"]);
                  const base = [l.teacher, sl["periods"]?.name ?? "", l.subject, l.section];
                  return hist.length
                    ? hist.map((x) => [
                        ...base,
                        x["teachers"]?.full_name ?? "",
                        x["status"] === "active" ? tr("w27.1637") : tr("w27.1069"),
                        x["status"] === "active" ? (x["reason"] ?? "") : (x["cancel_reason"] ?? ""),
                      ])
                    : [[...base, "", tr("w27.1634"), ""]];
                })
            }
          />
        )}
      </div>
      {cur.isLoading ? (
        <LoadingState />
      ) : !cur.data ? (
        <EmptyState title={tr("w27.0145")} />
      ) : (
        <>
          <form
            className="mb-6 grid gap-2 rounded-2xl border bg-card p-4 sm:grid-cols-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!teacher) return void toast.error(tr("w27.1602"));
              const { error } = await db.rpc("record_absence", {
                _teacher: teacher,
                _date: date,
                _note: note || null,
              });
              if (error) return void toast.error(arabicError(error));
              toast.success(tr("w27.1638"));
              setTeacher("");
              setNote("");
              refresh();
            }}
          >
            <h2 className="font-bold sm:col-span-4">{tr("w27.1639")}</h2>
            <select
              className={sel}
              aria-label={tr("w27.0050")}
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">{tr("w27.1608")}</option>
              {teachers.data?.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <Input
              className="sm:col-span-2"
              placeholder={tr("w27.0377")}
              aria-label={tr("w27.1640")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button>{tr("w27.0228")}</Button>
          </form>
          {absences.isLoading ? (
            <LoadingState />
          ) : absences.error ? (
            <ErrorState message={arabicError(absences.error)} onRetry={() => absences.refetch()} />
          ) : !absences.data?.length ? (
            <EmptyState title={tr("w27.1641")} />
          ) : (
            <div className="space-y-4">
              {absences.data.map((a) => (
                <Absence key={a["id"]} a={a} date={date} subs={subs.data ?? []} onDone={refresh} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function Absence({
  a,
  date,
  subs,
  onDone,
}: {
  a: Row;
  date: string;
  subs: Row[];
  onDone: () => void;
}) {
  useT();
  const aff = useQuery({
    queryKey: ["affected", a["id"]],
    queryFn: async () => {
      const { data, error } = await db.rpc("affected_slots", {
        _absence: a["id"],
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h3 className="font-bold">
        {a["teachers"]?.full_name}{" "}
        {a["note"] && (
          <span className="text-sm font-normal text-muted-foreground">— {a["note"]}</span>
        )}
      </h3>
      {aff.isLoading ? (
        <LoadingState />
      ) : aff.error ? (
        <ErrorState message={arabicError(aff.error)} onRetry={() => aff.refetch()} />
      ) : !aff.data?.length ? (
        <p className="mt-2 text-sm text-muted-foreground">{tr("w27.1642")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {aff.data.map((s) => (
            <AffectedSlot
              key={s["slot_id"]}
              s={s}
              a={a}
              date={date}
              history={subs.filter((x) => x["slot_id"] === s["slot_id"])}
              onDone={onDone}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function AffectedSlot({
  s,
  a,
  date,
  history,
  onDone,
}: {
  s: Row;
  a: Row;
  date: string;
  history: Row[];
  onDone: () => void;
}) {
  useT();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState("");
  const [reason, setReason] = useState("");
  const avail = useQuery({
    queryKey: ["avail", s["slot_id"], date],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await db.rpc("available_substitutes", {
        _slot: s["slot_id"],
        _date: date,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const active = history.find((x) => x["status"] === "active");
  const cancelled = history.filter((x) => x["status"] === "cancelled");
  return (
    <li className="rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b>{s["period_name"]}</b> ({String(s["start_time"]).slice(0, 5)}) — {s["subject"]}{" "}
          {tr("w27.1643")} {s["section"]}
        </span>
        {active ? (
          <span className="flex items-center gap-2">
            <span className="font-semibold text-primary">
              {tr("w27.1644")} {s["substitute_name"]}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const r = await askText(tr("w27.1645"), { required: true });
                if (!r) return;
                const { error } = await db.rpc("cancel_substitution", {
                  _id: active["id"],
                  _reason: r,
                });
                if (error) toast.error(arabicError(error));
                else {
                  toast.success(tr("w27.1646"));
                  onDone();
                }
              }}
            >
              {tr("w27.1647")}
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>
            {open ? tr("w27.0227") : tr("w27.1648")}
          </Button>
        )}
      </div>
      {cancelled.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {tr("w27.1649")}{" "}
          {cancelled
            .map((c) => `${c["teachers"]?.full_name} (${c["cancel_reason"]})`)
            .join(tr("w27.0040"))}
        </p>
      )}
      {open && !active && (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pick) return void toast.error(tr("w27.1650"));
            const { error } = await db.rpc("assign_substitute", {
              _absence: a["id"],
              _slot: s["slot_id"],
              _substitute: pick,
              _reason: reason || null,
            });
            if (error) return void toast.error(arabicError(error));
            toast.success(tr("w27.1651"));
            setOpen(false);
            onDone();
          }}
        >
          {avail.isLoading ? (
            <LoadingState />
          ) : (
            <select
              className={sel + " sm:col-span-2"}
              aria-label={tr("w27.0051")}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              <option value="">
                — {avail.data?.length ?? 0} {tr("w27.1652")}
              </option>
              {avail.data?.map((t) => (
                <option key={t["teacher_id"]} value={t["teacher_id"]}>
                  {t["full_name"]}
                  {t["same_department"] ? tr("w27.1653") : ""}
                </option>
              ))}
            </select>
          )}
          <Input
            placeholder={tr("w27.1654")}
            aria-label={tr("w27.0558")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button>{tr("w27.1655")}</Button>
        </form>
      )}
    </li>
  );
}
