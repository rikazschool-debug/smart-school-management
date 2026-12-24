import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CalendarPlus,
  DoorOpen,
  School,
  Search,
  Settings2,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { addDays, dayName, riyadhToday, weekStartOf } from "@/components/admin/shared";
import { askText } from "@/components/confirm";
import { supabase } from "@/integrations/supabase/client";
import { PeoplePicker } from "@/components/people-picker";
import {
  DAYS,
  EVENT,
  REASONS,
  SOURCE,
  STATUS,
  SlotPicker,
  CalendarSlotPicker,
  StatusPill,
  awaitingText,
  type Caps,
  type Visit,
  type VisitDetail,
} from "@/components/family-visits/shared";
import { useT, tr } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";
import { lz } from "@/i18n/lazy";

type Tab = "calendar" | "mine" | "school" | "reception" | "settings";
const TAB_ICON: Record<Tab, typeof CalendarDays> = {
  calendar: CalendarDays,
  mine: UserRound,
  school: School,
  reception: DoorOpen,
  settings: Settings2,
};
const TABS: Tab[] = ["calendar", "mine", "school", "reception", "settings"];
export const Route = createFileRoute("/_authenticated/app/family-visits")({
  head: () => ({
    meta: [
      { title: tr("ws19.family_visits.1") },
      { name: "description", content: tr("ws19.family_visits.2") },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (
    s: Record<string, unknown>,
  ): { tab?: Tab | undefined; v?: string | undefined } => ({
    tab: TABS.includes(s["tab"] as Tab) ? (s["tab"] as Tab) : undefined,
    v: typeof s["v"] === "string" && s["v"] ? (s["v"] as string) : undefined,
  }),
  component: Page,
});

const POLL = 15_000;
const sm = selectCls("", true);

// Live updates: gv_signals rows (RLS-scoped) tell us a visit changed; we refetch through the RPCs.
function useVisitsLive(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const refresh = () =>
      qc.invalidateQueries({
        predicate: (q) => String(q.queryKey[0] ?? "").startsWith("gv-"),
      });
    const ch = supabase
      .channel(`gv-live-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "gv_signals" }, refresh)
      .subscribe((st) => {
        if (st === "SUBSCRIBED") refresh();
      });
    return () => {
      supabase.removeChannel(ch);
    };
  }, [enabled, qc]);
}

function Page() {
  const tr = useT();
  const { tab = "calendar", v } = Route.useSearch();
  const nav = useNavigate({ from: "/app/family-visits" });
  const { active } = useSession();
  const school = active?.schoolId ?? null;
  const isGuardian = active?.role === "guardian";
  const caps = useQuery({
    queryKey: ["gv-caps", school],
    enabled: !!active,
    refetchInterval: 60_000,
    queryFn: () => rpc<Caps>("gv_caps", { _school: school }),
  });
  const [form, setForm] = useState<"" | "call" | "request">("");
  useVisitsLive(!!active && active.role !== "student");
  if (!active || active.role === "student") return <ForbiddenState />;
  if (caps.isLoading) return <LoadingState />;
  if (caps.error || !caps.data) return <ErrorState message={arabicError(caps.error)} />;
  const c = caps.data;
  const tabs: [Tab, string][] = [
    ["calendar", tr("ws19.family_visits.3")],
    ["mine", isGuardian ? tr("ws19.family_visits.4") : tr("ws19.family_visits.5")],
    ...(c.view ? [["school", tr("ws19.family_visits.6")] as [Tab, string]] : []),
    ...(c.reception ? [["reception", tr("ws19.family_visits.7")] as [Tab, string]] : []),
    ...(c.settings ? [["settings", tr("ws19.family_visits.8")] as [Tab, string]] : []),
  ];
  const cur = tabs.some(([k]) => k === tab) ? tab : "calendar";
  return (
    <div>
      <PageHeader
        eyebrow={
          isGuardian
            ? tr("ws19.family_visits.9")
            : tr("ws19.family_visits.10", {
                schoolName: String(active.schoolName),
              })
        }
        title={tr("ws19.family_visits.11")}
        desc={isGuardian ? tr("ws19.family_visits.12") : tr("ws19.family_visits.13")}
        action={
          <div className="flex flex-wrap gap-2">
            {c.guardian && (
              <Button size="sm" onClick={() => setForm(form === "request" ? "" : "request")}>
                <CalendarPlus className="size-4" /> {tr("ws19.family_visits.14")}
              </Button>
            )}
            {c.manage && school && (
              <Button
                size="sm"
                variant={c.guardian ? "outline" : "default"}
                onClick={() => setForm(form === "call" ? "" : "call")}
              >
                <UserPlus className="size-4" /> {tr("ws19.family_visits.15")}
              </Button>
            )}
          </div>
        }
      />
      {form === "request" && (
        <RequestForm
          onDone={(id) => {
            setForm("");
            nav({ search: { tab: "mine", v: id } });
          }}
          onClose={() => setForm("")}
        />
      )}
      {form === "call" && school && (
        <CallForm
          school={school}
          onDone={(id) => {
            setForm("");
            nav({ search: { tab: "school", v: id } });
          }}
          onClose={() => setForm("")}
        />
      )}
      {v && <Detail id={v} onClose={() => nav({ search: { tab: cur } })} />}
      <div
        className="mb-5 grid gap-1 rounded-xl border bg-card p-1 sm:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]"
        style={{ ["--n" as string]: tabs.length }}
        role="tablist"
        aria-label={tr("ws19.family_visits.16")}
      >
        {tabs.map(([k, l]) => {
          const Icon = TAB_ICON[k];
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={cur === k}
              onClick={() => nav({ search: { tab: k } })}
              className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${cur === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{l}</span>
            </button>
          );
        })}
      </div>
      {cur === "calendar" && <CalendarTab open={(id) => nav({ search: { tab: cur, v: id } })} />}
      {cur === "mine" && (
        <ListTab view="mine" school={school} open={(id) => nav({ search: { tab: cur, v: id } })} />
      )}
      {cur === "school" && school && (
        <ListTab
          view="school"
          school={school}
          open={(id) => nav({ search: { tab: cur, v: id } })}
        />
      )}
      {cur === "reception" && school && (
        <ReceptionTab school={school} open={(id) => nav({ search: { tab: cur, v: id } })} />
      )}
      {cur === "settings" && school && <SettingsTab school={school} />}
    </div>
  );
}

function useRefreshAll() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["gv-list", "gv-get", "gv-slots", "gv-caps", "notifications"])
      void qc.invalidateQueries({ queryKey: [k] });
  };
}

function Row({
  r,
  open,
  side,
}: {
  r: Visit;
  open: (id: string) => void;
  side: "guardian" | "school" | null;
}) {
  const aw = awaitingText(r, side);
  return (
    <li>
      <button
        type="button"
        onClick={() => open(r.id)}
        className="flex w-full flex-wrap items-center gap-2 p-3 text-start text-sm hover:bg-muted"
      >
        <span className="font-medium">{r.student}</span>
        <span className="text-xs text-muted-foreground">
          {r.guardian} · {r.school}
        </span>
        <span className="text-xs">
          {dayName(r.slot_date)} {r.slot_date} — {r.slot_time}
        </span>
        {r.reason_cat && (
          <span className="text-xs text-muted-foreground">{REASONS[r.reason_cat]}</span>
        )}
        <span className="ms-auto flex items-center gap-2">
          {aw && <span className="text-xs text-primary">{aw}</span>}
          <StatusPill s={r.status} />
        </span>
      </button>
    </li>
  );
}

function ListTab({
  view,
  school,
  open,
}: {
  view: "mine" | "school";
  school: string | null;
  open: (id: string) => void;
}) {
  const tr = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { active } = useSession();
  const list = useQuery({
    queryKey: ["gv-list", view, school, dq, status],
    refetchInterval: POLL,
    queryFn: async () => {
      await rpc("gv_expire_due", {
        _school: view === "mine" ? null : school,
      }).catch(() => null);
      return rpc<Visit[]>("gv_list", {
        _school: school,
        _view: view,
        _q: dq || null,
        _status: status || null,
        _from: null,
        _to: null,
      });
    },
  });
  const side = view === "school" ? "school" : active?.role === "guardian" ? "guardian" : null;
  return (
    <div>
      {view === "school" && (
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute end-2 top-2.5 size-4 text-muted-foreground" />
            <Input
              className="h-9 w-56"
              placeholder={tr("ws19.family_visits.17")}
              aria-label={tr("ws19.family_visits.18")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            aria-label={tr("ws19.family_visits.19")}
            className={sm}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{tr("ws19.family_visits.20")}</option>
            <option value="awaiting_school">{tr("ws19.family_visits.21")}</option>
            {[
              "pending",
              "proposed",
              "confirmed",
              "rejected",
              "cancelled",
              "arrived",
              "no_show",
              "completed",
              "expired",
            ].map((s) => (
              <option key={s} value={s}>
                {STATUS_TXT[s]}
              </option>
            ))}
          </select>
        </div>
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState
          title={tr("ws19.family_visits.22")}
          hint={view === "mine" ? tr("ws19.family_visits.23") : undefined}
        />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {list.data.map((r) => (
            <Row key={r.id} r={r} open={open} side={side} />
          ))}
        </ul>
      )}
    </div>
  );
}

const STATUS_TXT = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v[0]])) as Record<
  string,
  string
>;

function CalendarTab({ open }: { open: (id: string) => void }) {
  const tr = useT();
  const today = riyadhToday();
  const [anchor, setAnchor] = useState(weekStartOf(today));
  const to = addDays(anchor, 27);
  const q = useQuery({
    queryKey: ["gv-list", "calendar", anchor],
    refetchInterval: POLL,
    queryFn: () =>
      rpc<(Visit & { day: string; at: string; role: string })[]>("gv_list", {
        _school: null,
        _view: "calendar",
        _q: null,
        _status: null,
        _from: anchor,
        _to: to,
      }),
  });
  const items = q.data ?? [];
  const days = [...new Set(items.map((r) => r.day))].sort();
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setAnchor(addDays(anchor, -28))}>
          {tr("ws19.family_visits.24")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAnchor(weekStartOf(today))}>
          {tr("ws19.family_visits.25")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAnchor(addDays(anchor, 28))}>
          {tr("ws19.family_visits.26")}
        </Button>
        <span className="text-sm font-medium">
          {anchor} — {to}
        </span>
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : !items.length ? (
        <EmptyState title={tr("ws19.family_visits.27")} hint={tr("ws19.family_visits.28")} />
      ) : (
        <div className="space-y-3">
          {days.map((d) => (
            <section
              key={d}
              className={`rounded-xl border bg-card p-3 ${d === today ? "border-primary" : ""}`}
            >
              <h2 className="mb-2 font-semibold">
                {dayName(d)} {d}
                {d === today ? tr("ws19.family_visits.29") : ""}
              </h2>
              <ul className="space-y-1">
                {items
                  .filter((r) => r.day === d)
                  .map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => open(r.id)}
                        className="flex w-full flex-wrap items-center gap-2 rounded-md p-2 text-start text-sm hover:bg-muted"
                      >
                        <span className="font-mono">{r.at}</span>
                        <span className="font-medium">{r.student}</span>
                        <span className="text-xs text-muted-foreground">
                          {r.role === "guardian"
                            ? `${r.school}${r.host ? tr("ws19.family_visits.30", { host: String(r.host) }) : ""}`
                            : tr("ws19.family_visits.31", {
                                guardian: String(r.guardian),
                              })}
                        </span>
                        <span className="ms-auto flex items-center gap-2">
                          {r.status === "proposed" && (
                            <span className="text-xs text-primary">
                              {tr("ws19.family_visits.32")}
                            </span>
                          )}
                          <StatusPill s={r.status} />
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function ReceptionTab({ school, open }: { school: string; open: (id: string) => void }) {
  const tr = useT();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const refresh = useRefreshAll();
  const list = useQuery({
    queryKey: ["gv-list", "reception", school, dq],
    refetchInterval: POLL,
    queryFn: () =>
      rpc<Visit[]>("gv_list", {
        _school: school,
        _view: "reception",
        _q: dq || null,
        _status: null,
        _from: null,
        _to: null,
      }),
  });
  const act = useMutation({
    mutationFn: (p: { id: string; rev: number; a: string }) =>
      rpc("gv_act", { _id: p.id, _action: p.a, _rev: p.rev, _p: {} }),
    onSuccess: () => {
      toast.success(tr("ws19.family_visits.33"));
      refresh();
    },
    onError: (e) => {
      toast.error(arabicError(e));
      refresh();
    },
  });
  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground">
        {tr("ws19.family_visits.34", { p: String(riyadhToday()) })}
      </p>
      <div className="relative mb-3 w-64">
        <Search className="absolute end-2 top-2.5 size-4 text-muted-foreground" />
        <Input
          className="h-9"
          placeholder={tr("ws19.family_visits.35")}
          aria-label={tr("ws19.family_visits.36")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState title={tr("ws19.family_visits.37")} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {list.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="font-mono">{r.slot_time}</span>
              <button
                type="button"
                className="font-medium hover:underline"
                onClick={() => open(r.id)}
              >
                {r.guardian}
              </button>
              <span className="text-xs text-muted-foreground">
                {tr("ws19.family_visits.128", {
                  student: String(r.student),
                  p: String(r.section ? ` (${r.section})` : ""),
                  p2: String(
                    r.guardian_id_tail
                      ? tr("ws19.family_visits.39", {
                          guardian_id_tail: String(r.guardian_id_tail),
                        })
                      : "",
                  ),
                  p3: String(r.guardian_phone ? ` · ${r.guardian_phone}` : ""),
                  p4: String(r.host ? tr("ws19.family_visits.40", { host: String(r.host) }) : ""),
                })}
              </span>
              <span className="ms-auto flex flex-wrap items-center gap-2">
                <StatusPill s={r.status} />
                {r.status === "confirmed" && (
                  <Button
                    size="sm"
                    disabled={act.isPending}
                    onClick={() => act.mutate({ id: r.id, rev: r.rev, a: "arrive" })}
                  >
                    {tr("ws19.family_visits.41")}
                  </Button>
                )}
                {r.status === "confirmed" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={act.isPending}
                    onClick={() => act.mutate({ id: r.id, rev: r.rev, a: "no_show" })}
                  >
                    {tr("ws19.family_visits.42")}
                  </Button>
                )}
                {r.status === "arrived" && (
                  <Button
                    size="sm"
                    disabled={act.isPending}
                    onClick={() => act.mutate({ id: r.id, rev: r.rev, a: "depart" })}
                  >
                    {tr("ws19.family_visits.43")}
                  </Button>
                )}
                {r.arrived_at && (
                  <span className="text-xs text-muted-foreground">
                    {tr("ws19.family_visits.44", {
                      p: String(
                        new Date(r.arrived_at).toLocaleTimeString(lc("ar-SA"), {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Riyadh",
                        }),
                      ),
                    })}
                  </span>
                )}
                {r.left_at && (
                  <span className="text-xs text-muted-foreground">
                    {tr("ws19.family_visits.45", {
                      p: String(
                        new Date(r.left_at).toLocaleTimeString(lc("ar-SA"), {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Riyadh",
                        }),
                      ),
                    })}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const tr = useT();
  const refresh = useRefreshAll();
  const q = useQuery({
    queryKey: ["gv-get", id],
    refetchInterval: POLL,
    retry: false,
    queryFn: () => rpc<VisitDetail>("gv_get", { _id: id }),
  });
  const [mode, setMode] = useState<"" | "propose" | "confirm" | "host">("");
  const [slot, setSlot] = useState<{ d: string; t: string } | null>(null);
  const [host, setHost] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const act = useMutation({
    mutationFn: (p: { a: string; body?: Record<string, unknown> }) =>
      rpc<Visit>("gv_act", {
        _id: id,
        _action: p.a,
        _rev: q.data!.rev,
        _p: p.body ?? {},
      }),
    onSuccess: () => {
      toast.success(tr("ws19.family_visits.46"));
      setMode("");
      setSlot(null);
      setNote(null);
      refresh();
    },
    onError: (e) => {
      toast.error(arabicError(e));
      refresh();
    },
  });
  if (q.isLoading)
    return (
      <div className="mb-4 rounded-xl border bg-card p-4">
        <LoadingState rows={2} />
      </div>
    );
  if (q.error || !q.data)
    return (
      <div className="mb-4 rounded-xl border bg-card p-4">
        <ErrorState message={arabicError(q.error)} />
        <Button size="sm" variant="outline" className="mt-2" onClick={onClose}>
          {tr("ws19.family_visits.47")}
        </Button>
      </div>
    );
  const v = q.data;
  const side = v.side;
  const active = ["pending", "proposed", "confirmed"].includes(v.status);
  const awaitingMe = !!side && ["pending", "proposed"].includes(v.status) && v.awaiting === side;
  const today = v.slot_date === riyadhToday();
  const withReason = async (a: string, msg: string) => {
    const r = await askText(msg, { required: true });
    if (r) act.mutate({ a, body: { reason: r } });
  };
  return (
    <section
      className="mb-4 rounded-xl border-2 border-primary/40 bg-card p-4"
      aria-label={tr("ws19.family_visits.48")}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">
          {tr("ws19.family_visits.49", { student: String(v.student) })}
        </h2>
        <StatusPill s={v.status} />
        {awaitingText(v, side) && (
          <span className="text-sm text-primary">{awaitingText(v, side)}</span>
        )}
        <Button
          size="icon"
          variant="ghost"
          className="ms-auto"
          aria-label={tr("ws19.family_visits.47")}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.50")}</dt>
          <dd>{v.school}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.9")}</dt>
          <dd>
            {v.guardian}
            {v.guardian_phone ? ` · ${v.guardian_phone}` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            {v.status === "proposed" ? tr("ws19.family_visits.51") : tr("ws19.family_visits.52")}
          </dt>
          <dd className="font-medium">
            {dayName(v.slot_date)} {v.slot_date} — {v.slot_time}
          </dd>
        </div>
        {v.status === "proposed" && (
          <div>
            <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.53")}</dt>
            <dd>
              {v.conf_date
                ? `${dayName(v.conf_date)} ${v.conf_date} — ${v.conf_time}`
                : tr("ws19.family_visits.54")}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.55")}</dt>
          <dd>{v.host ?? tr("ws19.family_visits.56")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.57")}</dt>
          <dd>{SOURCE[v.source]}</dd>
        </div>
        {v.level !== "reception" && (
          <div>
            <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.58")}</dt>
            <dd>{REASONS[v.reason_cat ?? ""] ?? "—"}</dd>
          </div>
        )}
        {v.level !== "reception" && v.details && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.59")}</dt>
            <dd className="whitespace-pre-wrap">{v.details}</dd>
          </div>
        )}
        {v.decision_reason && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.60")}</dt>
            <dd>{v.decision_reason}</dd>
          </div>
        )}
      </dl>

      <div className="mt-3 flex flex-wrap gap-2">
        {awaitingMe && (
          <Button
            size="sm"
            disabled={act.isPending}
            onClick={() =>
              side === "school" && !v.host_id ? setMode("confirm") : act.mutate({ a: "confirm" })
            }
          >
            {v.status === "proposed" ? tr("ws19.family_visits.61") : tr("ws19.family_visits.62")}
          </Button>
        )}
        {side && (awaitingMe || v.status === "confirmed") && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMode(mode === "propose" ? "" : "propose")}
          >
            {side === "guardian" ? tr("ws19.family_visits.63") : tr("ws19.family_visits.64")}
          </Button>
        )}
        {awaitingMe && v.status === "proposed" && v.conf_date && (
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() => act.mutate({ a: "keep" })}
          >
            {tr("ws19.family_visits.65")}
          </Button>
        )}
        {awaitingMe && (
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() =>
              withReason(
                "decline",
                side === "guardian" ? tr("ws19.family_visits.66") : tr("ws19.family_visits.67"),
              )
            }
          >
            {side === "guardian" ? tr("ws19.family_visits.68") : tr("ws19.family_visits.69")}
          </Button>
        )}
        {side && active && !awaitingMe && (
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() => withReason("cancel", tr("ws19.family_visits.71"))}
          >
            {tr("ws19.family_visits.70")}
          </Button>
        )}
        {side === "school" && active && (
          <Button size="sm" variant="ghost" onClick={() => setMode(mode === "host" ? "" : "host")}>
            {tr("ws19.family_visits.72")}
          </Button>
        )}
        {v.reception && today && v.status === "confirmed" && (
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ a: "arrive" })}>
            {tr("ws19.family_visits.41")}
          </Button>
        )}
        {v.reception && today && v.status === "confirmed" && (
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() => act.mutate({ a: "no_show" })}
          >
            {tr("ws19.family_visits.42")}
          </Button>
        )}
        {v.reception && v.status === "arrived" && (
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ a: "depart" })}>
            {tr("ws19.family_visits.43")}
          </Button>
        )}
      </div>

      {mode === "propose" && (
        <div className="mt-3 space-y-2">
          <Label>{tr("ws19.family_visits.73")}</Label>
          <SlotPicker school={v.school_id} exclude={v.id} value={slot} onChange={setSlot} />
          <Button
            size="sm"
            disabled={!slot || act.isPending}
            onClick={() =>
              slot &&
              act.mutate({
                a: "propose",
                body: { slot_date: slot.d, slot_time: slot.t },
              })
            }
          >
            {tr("ws19.family_visits.74")}
          </Button>
        </div>
      )}
      {(mode === "confirm" || mode === "host") && (
        <div className="mt-3 space-y-2">
          <Label>{tr("ws19.family_visits.75")}</Label>
          <PeoplePicker
            purpose="visit_host"
            school={v.school_id}
            single
            compact
            value={host}
            onChange={setHost}
            label={tr("ws19.family_visits.76")}
          />
          <Button
            size="sm"
            disabled={!host[0] || act.isPending}
            onClick={() =>
              act.mutate({
                a: mode === "confirm" ? "confirm" : "host",
                body: { host_id: host[0] },
              })
            }
          >
            {mode === "confirm" ? tr("ws19.family_visits.62") : tr("ws19.family_visits.77")}
          </Button>
        </div>
      )}
      {v.can_note && (
        <div className="mt-3 space-y-1">
          <Label htmlFor="gv-note">{tr("ws19.family_visits.78")}</Label>
          <Textarea
            id="gv-note"
            rows={2}
            value={note ?? v.internal_note ?? ""}
            onChange={(e) => setNote(e.target.value)}
          />
          {note !== null && note !== (v.internal_note ?? "") && (
            <Button
              size="sm"
              variant="outline"
              disabled={act.isPending}
              onClick={() => act.mutate({ a: "note", body: { note } })}
            >
              {tr("ws19.family_visits.79")}
            </Button>
          )}
        </div>
      )}
      {v.events.length > 0 && (
        <details className="mt-3" open>
          <summary className="cursor-pointer text-sm font-semibold">
            {tr("ws19.family_visits.80")}
          </summary>
          <ol className="mt-2 space-y-1 text-xs">
            {v.events.map((e, i) => (
              <li key={i} className="flex flex-wrap gap-2 rounded-md bg-muted/50 p-2">
                <span className="text-muted-foreground">
                  {new Date(e.at).toLocaleString(lc("ar-SA"), {
                    timeZone: "Asia/Riyadh",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
                <span className="font-medium">{EVENT[e.action] ?? e.action}</span>
                <span>{e.by ?? ""}</span>
                {typeof e.details["slot_date"] === "string" && (
                  <span>
                    {tr("ws19.family_visits.81", {
                      p: String(String(e.details["slot_date"])),
                      p2: String(String(e.details["slot_time"] ?? "")),
                    })}
                  </span>
                )}
                {typeof e.details["reason"] === "string" && (
                  <span>
                    {tr("ws19.family_visits.82", {
                      p: String(String(e.details["reason"])),
                    })}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function CallForm({
  school,
  onDone,
  onClose,
}: {
  school: string;
  onDone: (id: string) => void;
  onClose: () => void;
}) {
  const tr = useT();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const [student, setStudent] = useState<{ id: string; name: string } | null>(null);
  const [guardian, setGuardian] = useState("");
  const [cat, setCat] = useState("academic");
  const [details, setDetails] = useState("");
  const [host, setHost] = useState<string[]>([]);
  const [slot, setSlot] = useState<{ d: string; t: string } | null>(null);
  const refresh = useRefreshAll();
  const students = useQuery({
    queryKey: ["gv-students", school, dq],
    enabled: !student,
    queryFn: () =>
      rpc<{ id: string; name: string; section: string | null }[]>("gv_students", {
        _school: school,
        _q: dq || null,
      }),
  });
  const guardians = useQuery({
    queryKey: ["gv-guardians", student?.id],
    enabled: !!student,
    queryFn: () =>
      rpc<
        {
          id: string;
          name: string;
          relationship: string | null;
          phone: string | null;
          has_account: boolean;
        }[]
      >("gv_guardians", { _student: student!.id }),
  });
  const save = useMutation({
    mutationFn: () =>
      rpc<string>("gv_create", {
        _p: {
          source: "school",
          student_id: student?.id,
          guardian_id: guardian,
          reason_cat: cat,
          details,
          host_id: host[0],
          slot_date: slot?.d,
          slot_time: slot?.t,
        },
      }),
    onSuccess: (id) => {
      toast.success(tr("ws19.family_visits.83"));
      refresh();
      onDone(id);
    },
    onError: (e) => {
      toast.error(arabicError(e));
      refresh();
    },
  });
  return (
    <section
      className="mb-4 space-y-3 rounded-xl border bg-card p-4"
      aria-label={tr("ws19.family_visits.15")}
    >
      <div className="flex items-center">
        <h2 className="font-semibold">{tr("ws19.family_visits.15")}</h2>
        <Button
          size="icon"
          variant="ghost"
          className="ms-auto"
          aria-label={tr("ws19.family_visits.47")}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
      <div className="space-y-1">
        <Label>{tr("ws19.family_visits.84")}</Label>
        {student ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium">{student.name}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStudent(null);
                setGuardian("");
              }}
            >
              {tr("ws19.family_visits.85")}
            </Button>
          </div>
        ) : (
          <>
            <Input
              className="h-9 w-full sm:w-72"
              placeholder={tr("ws19.family_visits.86")}
              aria-label={tr("ws19.family_visits.87")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
              {students.isLoading ? (
                <li className="p-2 text-xs text-muted-foreground">{tr("ws19.family_visits.88")}</li>
              ) : students.error ? (
                <li className="p-2 text-xs text-destructive">{arabicError(students.error)}</li>
              ) : !students.data?.length ? (
                <li className="p-2 text-xs text-muted-foreground">{tr("ws19.family_visits.89")}</li>
              ) : (
                students.data.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="flex min-h-10 w-full items-center gap-2 px-2 text-start text-sm hover:bg-muted"
                      onClick={() => setStudent(s)}
                    >
                      {s.name}
                      <span className="text-xs text-muted-foreground">{s.section ?? ""}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </>
        )}
      </div>
      {student && (
        <div className="space-y-1">
          <Label>{tr("ws19.family_visits.90")}</Label>
          {guardians.isLoading ? (
            <p className="text-xs text-muted-foreground">{tr("ws19.family_visits.88")}</p>
          ) : !guardians.data?.length ? (
            <p className="text-xs text-muted-foreground">{tr("ws19.family_visits.91")}</p>
          ) : (
            <div className="space-y-1">
              {guardians.data.map((g) => (
                <label
                  key={g.id}
                  className={`flex min-h-9 items-center gap-2 text-sm ${g.has_account ? "" : "text-muted-foreground"}`}
                >
                  <input
                    type="radio"
                    name="gv-guardian"
                    disabled={!g.has_account}
                    checked={guardian === g.id}
                    onChange={() => setGuardian(g.id)}
                  />
                  {g.name}
                  {g.relationship ? ` (${g.relationship})` : ""}
                  {!g.has_account ? tr("ws19.family_visits.92") : ""}
                </label>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="gv-cat">{tr("ws19.family_visits.93")}</Label>
          <select
            id="gv-cat"
            className={selectCls()}
            value={cat}
            onChange={(e) => setCat(e.target.value)}
          >
            {Object.entries(REASONS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="gv-det">{tr("ws19.family_visits.59")}</Label>
          <Textarea
            id="gv-det"
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label>{tr("ws19.family_visits.94")}</Label>
        <PeoplePicker
          purpose="visit_host"
          school={school}
          single
          compact
          value={host}
          onChange={setHost}
          label={tr("ws19.family_visits.76")}
        />
      </div>
      <div className="space-y-1">
        <Label>{tr("ws19.family_visits.95")}</Label>
        <SlotPicker school={school} value={slot} onChange={setSlot} />
      </div>
      <Button
        disabled={!student || !guardian || !host[0] || !slot || save.isPending}
        onClick={() => save.mutate()}
      >
        {tr("ws19.family_visits.96")}
      </Button>
    </section>
  );
}

function RequestForm({ onDone, onClose }: { onDone: (id: string) => void; onClose: () => void }) {
  const tr = useT();
  const kids = useQuery({
    queryKey: ["gv-kids"],
    queryFn: () =>
      rpc<
        {
          student_id: string;
          student: string;
          school_id: string;
          school: string;
        }[]
      >("gv_my_children", {}),
  });
  const [kid, setKid] = useState("");
  const [cat, setCat] = useState("academic");
  const [details, setDetails] = useState("");
  const [slot, setSlot] = useState<{ d: string; t: string } | null>(null);
  const [review, setReview] = useState(false);
  const refresh = useRefreshAll();
  const k = kids.data?.find((x) => x.student_id === kid);
  useEffect(() => {
    if (!kid && kids.data?.length === 1) setKid(kids.data[0]!.student_id);
  }, [kids.data, kid]);
  const save = useMutation({
    mutationFn: () =>
      rpc<string>("gv_create", {
        _p: {
          source: "guardian",
          student_id: kid,
          reason_cat: cat,
          details,
          slot_date: slot?.d,
          slot_time: slot?.t,
        },
      }),
    onSuccess: (id) => {
      toast.success(tr("ws19.family_visits.97"));
      refresh();
      onDone(id);
    },
    onError: (e) => {
      toast.error(arabicError(e));
      refresh();
    },
  });
  return (
    <section
      className="mb-4 space-y-3 rounded-xl border bg-card p-4"
      aria-label={tr("ws19.family_visits.14")}
    >
      <div className="flex items-center">
        <h2 className="font-semibold">{tr("ws19.family_visits.98")}</h2>
        <Button
          size="icon"
          variant="ghost"
          className="ms-auto"
          aria-label={tr("ws19.family_visits.47")}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
      {kids.isLoading ? (
        <LoadingState rows={1} />
      ) : !kids.data?.length ? (
        <p className="text-sm text-muted-foreground">{tr("ws19.family_visits.99")}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="gv-kid">{tr("ws19.family_visits.100")}</Label>
              <select
                id="gv-kid"
                className={selectCls()}
                value={kid}
                onChange={(e) => {
                  setKid(e.target.value);
                  setSlot(null);
                }}
              >
                <option value="">{tr("ws19.family_visits.101")}</option>
                {kids.data.map((x) => (
                  <option key={x.student_id} value={x.student_id}>
                    {x.student} — {x.school}
                  </option>
                ))}
              </select>
              {k && (
                <p className="text-xs text-muted-foreground">
                  {tr("ws19.family_visits.102", { school: String(k.school) })}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="gv-rcat">{tr("ws19.family_visits.103")}</Label>
              <select
                id="gv-rcat"
                className={selectCls()}
                value={cat}
                onChange={(e) => setCat(e.target.value)}
              >
                {Object.entries(REASONS).map(([kk, l]) => (
                  <option key={kk} value={kk}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="gv-rdet">{tr("ws19.family_visits.104")}</Label>
              <Textarea
                id="gv-rdet"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            </div>
          </div>
          {k && (
            <div className="space-y-1">
              <Label>{tr("ws19.family_visits.105")}</Label>
              <CalendarSlotPicker
                key={k.school_id}
                school={k.school_id}
                value={slot}
                onChange={setSlot}
              />
            </div>
          )}
          {!review ? (
            <Button
              disabled={!kid || details.trim().length < 3 || !slot}
              onClick={() => setReview(true)}
            >
              {tr("ws19.family_visits.106")}
            </Button>
          ) : (
            k &&
            slot && (
              <div
                className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3"
                aria-label={tr("ws19.family_visits.107")}
              >
                <h3 className="text-sm font-semibold">{tr("ws19.family_visits.108")}</h3>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {tr("ws19.family_visits.100")}
                    </dt>
                    <dd>{k.student}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.50")}</dt>
                    <dd>{k.school}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {tr("ws19.family_visits.103")}
                    </dt>
                    <dd>{REASONS[cat] ?? cat}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{tr("ws19.family_visits.52")}</dt>
                    <dd>
                      {tr("ws19.family_visits.109", {
                        p: String(dayName(slot.d)),
                        d: String(slot.d),
                        t: String(slot.t),
                      })}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      {tr("ws19.family_visits.104")}
                    </dt>
                    <dd className="whitespace-pre-wrap">{details}</dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground">{tr("ws19.family_visits.110")}</p>
                <div className="flex gap-2">
                  <Button disabled={save.isPending} onClick={() => save.mutate()}>
                    {tr("ws19.family_visits.111")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={save.isPending}
                    onClick={() => setReview(false)}
                  >
                    {tr("ws19.family_visits.112")}
                  </Button>
                </div>
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}

function SettingsTab({ school }: { school: string }) {
  const tr = useT();
  type S = {
    configured: boolean;
    enabled: boolean;
    days: number[];
    start_time: string;
    end_time: string;
    slot_minutes: number;
    closures: { id: string; on_date: string; reason: string | null }[];
  };
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["gv-settings", school],
    queryFn: () => rpc<S>("gv_settings_get", { _school: school }),
  });
  const [f, setF] = useState<S | null>(null);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  const [cd, setCd] = useState("");
  const [cr, setCr] = useState("");
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["gv-settings"] });
    void qc.invalidateQueries({ queryKey: ["gv-slots"] });
    void qc.invalidateQueries({ queryKey: ["gv-caps"] });
  };
  const save = useMutation({
    mutationFn: () => rpc("gv_settings_save", { _school: school, _p: f }),
    onSuccess: () => {
      toast.success(tr("ws19.family_visits.113"));
      done();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const add = useMutation({
    mutationFn: () => rpc("gv_closure_add", { _school: school, _date: cd, _reason: cr }),
    onSuccess: () => {
      setCd("");
      setCr("");
      done();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => rpc("gv_closure_del", { _id: id }),
    onSuccess: done,
    onError: (e) => toast.error(arabicError(e)),
  });
  if (q.isLoading || !f) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{tr("ws19.family_visits.114")}</h2>
        {!f.configured && (
          <p className="text-xs text-muted-foreground">{tr("ws19.family_visits.115")}</p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={f.enabled}
            onChange={(e) => setF({ ...f, enabled: e.target.checked })}
          />{" "}
          {tr("ws19.family_visits.116")}
        </label>
        <div>
          <Label>{tr("ws19.family_visits.117")}</Label>
          <div className="mt-1 flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label
                key={i}
                className="flex min-h-9 items-center gap-1 rounded-md border px-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={f.days.includes(i)}
                  onChange={(e) =>
                    setF({
                      ...f,
                      days: e.target.checked ? [...f.days, i] : f.days.filter((x) => x !== i),
                    })
                  }
                />
                {d}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <Label htmlFor="gv-st">{tr("ws19.family_visits.118")}</Label>
            <Input
              id="gv-st"
              type="time"
              value={f.start_time}
              onChange={(e) => setF({ ...f, start_time: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="gv-en">{tr("ws19.family_visits.119")}</Label>
            <Input
              id="gv-en"
              type="time"
              value={f.end_time}
              onChange={(e) => setF({ ...f, end_time: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="gv-sm">{tr("ws19.family_visits.120")}</Label>
            <Input
              id="gv-sm"
              type="number"
              min={10}
              max={120}
              step={5}
              value={f.slot_minutes}
              onChange={(e) => setF({ ...f, slot_minutes: Number(e.target.value) })}
            />
          </div>
        </div>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {tr("ws19.family_visits.121")}
        </Button>
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{tr("ws19.family_visits.122")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="gv-cd">{tr("ws19.family_visits.123")}</Label>
            <Input
              id="gv-cd"
              type="date"
              min={riyadhToday()}
              value={cd}
              onChange={(e) => setCd(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <Label htmlFor="gv-cr">{tr("ws19.family_visits.58")}</Label>
            <Input
              id="gv-cr"
              value={cr}
              onChange={(e) => setCr(e.target.value)}
              placeholder={tr("ws19.family_visits.124")}
            />
          </div>
          <Button disabled={!cd || add.isPending} onClick={() => add.mutate()}>
            {tr("ws19.family_visits.125")}
          </Button>
        </div>
        {!f.closures.length ? (
          <p className="text-xs text-muted-foreground">{tr("ws19.family_visits.126")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {f.closures.map((c) => (
              <li key={c.id} className="flex items-center gap-2 p-2 text-sm">
                <span>
                  {dayName(c.on_date)} {c.on_date}
                </span>
                <span className="text-muted-foreground">{c.reason ?? ""}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ms-auto"
                  aria-label={tr("ws19.family_visits.127", {
                    on_date: String(c.on_date),
                  })}
                  onClick={() => del.mutate(c.id)}
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
