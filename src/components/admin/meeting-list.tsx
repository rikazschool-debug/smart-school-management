import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { db } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ExportButtons } from "@/components/list-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { MeetingForm } from "@/components/admin/meeting-form";
import {
  ADM_PAGE,
  MEETING_STATUS,
  PagerBar,
  Pill,
  RSVP,
  fetchAllRows,
  riyadhDate,
  riyadhTime,
} from "@/components/admin/shared";
import { useT, t } from "@/i18n";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
type Ctx = AppContext;
const ORGANIZERS = ["principal", "org_owner"]; // mirrors _adm_can_organize

export function MeetingList({ ctx }: { ctx: Ctx }) {
  const t = useT();
  const { user } = useSession();
  const nav = useNavigate();
  const canOrganize = ORGANIZERS.includes(ctx.role);
  const [scope, setScope] = useState("mine");
  const [status, setStatus] = useState("upcoming");
  const [mode, setMode] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const args = (limit: number, offset: number) => ({
    _school: ctx.schoolId,
    _org: ctx.schoolId ? null : ctx.orgId,
    _scope: scope,
    _q: q.trim() || null,
    _status: status || null,
    _mode: mode || null,
    _from: from || null,
    _to: to || null,
    _limit: limit,
    _offset: offset,
  });
  const list = useQuery({
    queryKey: ["adm-meetings", ctx.schoolId, ctx.orgId, scope, status, mode, q, from, to, page],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "adm_meeting_list" as never,
        args(ADM_PAGE, page * ADM_PAGE) as never,
      );
      if (error) throw error;
      return data as Row[];
    },
  });
  const total = Number(list.data?.[0]?.total ?? 0);
  const sel = selectCls("", true);
  const reset = () => setPage(0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          aria-label={t("w28.58")}
          placeholder={t("w28.59")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            reset();
          }}
          className="h-9 w-64"
        />
        <select
          aria-label={t("w28.60")}
          className={sel}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            reset();
          }}
        >
          <option value="mine">{t("w28.61")}</option>
          <option value="all">{t("w28.62")}</option>
        </select>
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
          <option value="upcoming">{t("w28.65")}</option>
          <option value="invites">{t("w28.66")}</option>
          <option value="ended">{t("w28.67")}</option>
          <option value="cancelled">{t("w28.68")}</option>
          <option value="draft">{t("w28.69")}</option>
        </select>
        <select
          aria-label={t("w28.70")}
          className={sel}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            reset();
          }}
        >
          <option value="">{t("w28.71")}</option>
          <option value="in_person">{t("w28.13")}</option>
          <option value="virtual">{t("w28.72")}</option>
        </select>
        <div>
          <Label htmlFor="mf">{t("w28.73")}</Label>
          <Input
            id="mf"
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
          <Label htmlFor="mt">{t("w28.74")}</Label>
          <Input
            id="mt"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              reset();
            }}
            className="h-9"
          />
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setQ("");
            setStatus("");
            setMode("");
            setFrom("");
            setTo("");
            reset();
          }}
        >
          {t("w28.75")}
        </Button>
        <div className="ms-auto flex gap-2">
          <ExportButtons
            title={t("w28.76")}
            school={ctx.schoolName || ctx.orgName}
            headers={[
              t("w28.9"),
              t("w28.70"),
              t("w28.19"),
              t("w28.21"),
              t("w28.77"),
              t("w28.78"),
              t("w28.79"),
              t("w28.80"),
              t("w28.33"),
              t("w28.63"),
            ]}
            filters={[
              scope === "mine" ? t("w28.61") : t("w28.62"),
              status
                ? t("w28.81", {
                    p0: STATUS_FILTER[status] ?? MEETING_STATUS[status] ?? status,
                  })
                : t("w28.64"),
              ...(mode ? [mode === "virtual" ? t("w28.72") : t("w28.13")] : []),
              ...(from || to ? [t("w28.82", { p0: from || "—", p1: to || "—" })] : []),
              ...(q.trim() ? [t("w28.83", { p0: q.trim() })] : []),
              t("w28.84"),
            ]}
            rows={async () =>
              (
                await fetchAllRows((o) =>
                  db.rpc("adm_meeting_list" as never, args(100, o) as never),
                )
              ).map((m) => [
                m.title,
                m.mode === "virtual" ? t("w28.72") : t("w28.13"),
                m.school_name ?? "",
                riyadhDate(m.starts_at),
                riyadhTime(m.starts_at),
                t("w28.85", { duration_min: m.duration_min }),
                m.location ?? "",
                m.organizer_name,
                m.members,
                liveLabel(m),
              ])
            }
          />
          {canOrganize && (
            <Button size="sm" onClick={() => setCreating((v) => !v)}>
              {creating ? t("w28.86") : t("w28.87")}
            </Button>
          )}
        </div>
      </div>
      {creating && (
        <MeetingForm
          school={ctx.schoolId}
          ctx={ctx}
          me={user.id}
          onCancel={() => setCreating(false)}
          onDone={(id) => nav({ to: "/app/admin/meetings/$id", params: { id } })}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {total} {t("w28.88")}
      </p>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState title={t("w28.89")} hint={canOrganize ? t("w28.90") : t("w28.91")} />
      ) : (
        <ul className="space-y-2">
          {list.data.map((m) => (
            <li key={m.id}>
              <Link
                to="/app/admin/meetings/$id"
                params={{ id: m.id }}
                className="block rounded-xl border bg-card p-4 hover:border-primary"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{m.title}</span>
                  <Pill
                    tone={m.status === "cancelled" ? "muted" : m.status === "held" ? "ok" : "warn"}
                  >
                    {liveLabel(m)}
                  </Pill>
                  <Pill>{m.mode === "virtual" ? t("w28.92") : t("w28.13")}</Pill>
                  {m.scope === "org" && <Pill>{t("w28.93")}</Pill>}
                  {m.privacy === "restricted" && <Pill tone="bad">{t("w28.94")}</Pill>}
                  {m.my_rsvp && <Pill>{RSVP[m.my_rsvp]}</Pill>}
                  {m.am_organizer && <Pill tone="ok">{t("w28.95")}</Pill>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {riyadhDate(m.starts_at)} {riyadhTime(m.starts_at)} · {m.duration_min}{" "}
                  {t("w28.96")}
                  {m.school_name ? ` · ${m.school_name}` : ""}
                  {m.location ? ` · ${m.location}` : ""} {t("w28.97")} {m.organizer_name} ·{" "}
                  {m.members} {t("w28.98")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PagerBar page={page} total={total} setPage={setPage} />
    </div>
  );
}

const STATUS_FILTER: Record<string, string> = {
  get upcoming() {
    return t("w28.65");
  },
  get invites() {
    return t("w28.66");
  },
  get ended() {
    return t("w28.67");
  },
};
export function liveLabel(m: Row) {
  if (m.live_status === "live") return t("w28.99");
  if (m.status === "scheduled" && m.live_status === "ended") return t("w28.100");
  return MEETING_STATUS[m.status];
}
