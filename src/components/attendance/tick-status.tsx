// Shows the scheduled absence-review run for today (att_tick_status). The manual refresh button stays an exception tool.
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { tr, useT, localeOf } from "@/i18n";

const fmt = (v?: string | null) =>
  v
    ? new Date(v).toLocaleString(localeOf(), {
        timeZone: "Asia/Riyadh",
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : "—";

export function TickStatus({ schoolId }: { schoolId: string }) {
  useT();
  const q = useQuery({
    queryKey: ["att-tick", schoolId],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await db.rpc("att_tick_status", {
        _school: schoolId,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  const d = q.data;
  if (!d) return null;
  const today = d["today"] as Row | null;
  const cutoff = d["cutoff"] ? String(d["cutoff"]).slice(0, 5) : null;
  const tone =
    d["overdue"] || today?.["status"] === "failed"
      ? "border-destructive bg-destructive/5"
      : "bg-card";
  return (
    <div
      data-testid="tick-status"
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm ${tone}`}
    >
      {d["overdue"] || today?.["status"] === "failed" ? (
        <AlertTriangle className="size-4 text-destructive" />
      ) : today?.["status"] === "ok" ? (
        <CheckCircle2 className="size-4 text-primary" />
      ) : (
        <Clock className="size-4 text-muted-foreground" />
      )}
      <span className="font-semibold">{tr("w27.0697")}</span>
      {!d["school_day"] ? (
        <span>{tr("w27.0698")}</span>
      ) : today?.["status"] === "ok" ? (
        <span>
          {tr("w27.0699")} {fmt(today["ran_at"])} {tr("w27.0700")} {today["added"]} {tr("w27.0701")}
        </span>
      ) : today?.["status"] === "failed" ? (
        <span>
          {tr("w27.0702")}
          {fmt(today["ran_at"])}) —{" "}
          {Number(today["attempts"]) >= 12
            ? tr("w27.0703")
            : tr("w27.0704", { p0: String(today["attempts"]) })}
        </span>
      ) : (
        <span>
          {tr("w27.0705")} {cutoff ?? "—"}
        </span>
      )}
      {d["overdue"] && <span className="font-semibold text-destructive">{tr("w27.0706")}</span>}
      <span className="ms-auto text-muted-foreground">
        {tr("w27.0707")} {fmt(d["last_ok_at"] as string)}
      </span>
    </div>
  );
}
