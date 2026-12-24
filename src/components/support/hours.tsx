import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/components/crud-page";
import { tr } from "@/i18n";
import { arw } from "@/i18n/ws24";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any; // RPC jsonb rows
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";

// Branch/department working-hour exceptions and holidays for support targets. All rules (who may edit,
// validation, which hours a ticket uses, skipping holidays) live in support_hours_* / support_holiday_* RPCs.
const days = () => [
  tr("ws24.hours.950"),
  tr("ws24.hours.951"),
  tr("ws24.hours.952"),
  tr("ws24.hours.953"),
  tr("ws24.hours.954"),
  tr("ws24.hours.955"),
  tr("ws24.hours.956"),
];
const t5 = (v: unknown) => String(v ?? "").slice(0, 5);

export function SupportHoursPanel({ orgId }: { orgId: string }) {
  const list = useQuery({
    queryKey: ["support-hours", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("support_hours_list", {
        _org: orgId,
      });
      if (error) throw error;
      return data as { hours: Row[]; holidays: Row[] };
    },
  });
  const branches = useQuery({
    queryKey: ["support-branches", orgId],
    queryFn: async () =>
      ((
        await db
          .from("schools")
          .select("id, name")
          .eq("org_id", orgId)
          .eq("is_active", true)
          .order("name")
      ).data ?? []) as Row[],
  });
  const [h, setH] = useState({
    school: "",
    dept: "",
    days: [0, 1, 2, 3, 4] as number[],
    start: "07:00",
    end: "14:00",
  });
  const [hol, setHol] = useState({ school: "", from: "", to: "", name: "" });
  const depts = useQuery({
    enabled: !!h.school,
    queryKey: ["support-hours-depts", h.school],
    queryFn: async () =>
      ((
        await db.rpc("support_route_departments", {
          _school: h.school,
          _ticket: null,
        })
      ).data ?? []) as Row[],
  });
  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await db.rpc(fn, args);
    if (error) {
      toast.error(arabicError(error));
      return false;
    }
    toast.success(ok);
    list.refetch();
    return true;
  };
  if (list.isLoading) return <LoadingState />;
  const d = list.data ?? { hours: [], holidays: [] };
  const toggle = (i: number) =>
    setH({
      ...h,
      days: h.days.includes(i) ? h.days.filter((x) => x !== i) : [...h.days, i].sort(),
    });
  return (
    <div className="grid gap-4 lg:col-span-2 lg:grid-cols-2">
      <section
        className="space-y-3 rounded-xl border bg-card p-4"
        aria-label={tr("ws24.hours.957")}
      >
        <p className="font-semibold">{tr("ws24.hours.957")}</p>
        <p className="text-xs text-muted-foreground">{tr("ws24.hours.968")}</p>
        {d.hours.length ? (
          <ul className="space-y-1 text-sm">
            {d.hours.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1"
                data-testid="hours-row"
              >
                <span>
                  <b>{r.school}</b>
                  {r.department ? ` — ${r.department}` : tr("ws24.hours.958")}:{" "}
                  {(r.work_days as number[]).map((i) => days()[i]).join(tr("ws24.panels.201"))} ·{" "}
                  {t5(r.work_start)}–{t5(r.work_end)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={tr("ws24.hours.959")}
                  onClick={async () => {
                    if (await ask(tr("ws24.hours.960")))
                      call("support_hours_delete", { _id: r.id }, tr("ws24.hours.961"));
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{tr("ws24.hours.969")}</p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            aria-label={tr("ws24.calls.666")}
            className={selectCls()}
            value={h.school}
            onChange={(e) => setH({ ...h, school: e.target.value, dept: "" })}
          >
            <option value="">{tr("ws24.handling.922")}</option>
            {(branches.data ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label={tr("ws24.resources.288")}
            className={selectCls()}
            value={h.dept}
            disabled={!h.school}
            onChange={(e) => setH({ ...h, dept: e.target.value })}
          >
            <option value="">{tr("ws24.hours.970")}</option>
            {(depts.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {days().map((n, i) => (
            <label key={n} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
              <input type="checkbox" checked={h.days.includes(i)} onChange={() => toggle(i)} /> {n}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="sh-s">{tr("ws24.hours.971")}</Label>
            <Input
              id="sh-s"
              type="time"
              value={h.start}
              onChange={(e) => setH({ ...h, start: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sh-e">{tr("ws24.hours.972")}</Label>
            <Input
              id="sh-e"
              type="time"
              value={h.end}
              onChange={(e) => setH({ ...h, end: e.target.value })}
            />
          </div>
        </div>
        <Button
          variant="outline"
          disabled={!h.school}
          onClick={() =>
            call(
              "support_hours_save",
              {
                _org: orgId,
                _school: h.school,
                _dept: h.dept || null,
                _days: h.days,
                _start: h.start,
                _end: h.end,
              },
              tr("ws24.hours.962"),
            )
          }
        >
          <Plus className="size-4" /> {tr("ws24.hours.973")}
        </Button>
      </section>

      <section
        className="space-y-3 rounded-xl border bg-card p-4"
        aria-label={tr("ws24.ownerportal.388")}
      >
        <p className="font-semibold">{tr("ws24.ownerportal.388")}</p>
        <p className="text-xs text-muted-foreground">{tr("ws24.hours.974")}</p>
        {d.holidays.length ? (
          <ul className="space-y-1 text-sm">
            {d.holidays.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1"
                data-testid="holiday-row"
              >
                <span>
                  <b>{r.name}</b> · {r.date_from}
                  {r.date_to !== r.date_from ? ` ${arw()} ${r.date_to}` : ""} ·{" "}
                  {r.school ?? tr("ws24.calls.754")}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={tr("ws24.hours.959")}
                  onClick={async () => {
                    if (await ask(tr("ws24.hours.963", { name: r.name })))
                      call("support_holiday_delete", { _id: r.id }, tr("ws24.hours.961"));
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{tr("ws24.hours.975")}</p>
        )}
        <Input
          aria-label={tr("ws24.hours.964")}
          placeholder={tr("ws24.hours.965")}
          value={hol.name}
          onChange={(e) => setHol({ ...hol, name: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="hl-f">{tr("ws24.calls.716")}</Label>
            <Input
              id="hl-f"
              type="date"
              value={hol.from}
              onChange={(e) =>
                setHol({
                  ...hol,
                  from: e.target.value,
                  to: hol.to || e.target.value,
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="hl-t">{tr("ws24.platformnoti.585")}</Label>
            <Input
              id="hl-t"
              type="date"
              value={hol.to}
              onChange={(e) => setHol({ ...hol, to: e.target.value })}
            />
          </div>
        </div>
        <select
          aria-label={tr("ws24.hours.966")}
          className={selectCls()}
          value={hol.school}
          onChange={(e) => setHol({ ...hol, school: e.target.value })}
        >
          <option value="">{tr("ws24.calls.754")}</option>
          {(branches.data ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          disabled={!hol.from || hol.name.trim().length < 2}
          onClick={async () => {
            if (
              await call(
                "support_holiday_save",
                {
                  _org: orgId,
                  _school: hol.school || null,
                  _from: hol.from,
                  _to: hol.to || hol.from,
                  _name: hol.name,
                },
                tr("ws24.hours.967"),
              )
            )
              setHol({ school: "", from: "", to: "", name: "" });
          }}
        >
          <Plus className="size-4" /> {tr("ws24.hours.976")}
        </Button>
      </section>
    </div>
  );
}
