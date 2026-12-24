// Speaker screen (runs on the device wired to the speakers) and attendance policy settings.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Volume2 } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, LoadingState, Section } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, type AppContext } from "@/lib/session";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { riyadhToday } from "@/lib/attendance";
import { hmL } from "@/i18n/ws27-labels";
import { getLang, tl, tr, useT } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

type Ctx = AppContext & { schoolId: string };
const CALL_STATUS: Record<string, string> = lazyT(() => ({
  queued: tr("w27.0260"),
  playing: tr("w27.0261"),
  played: tr("w27.0262"),
  failed: tr("w27.0263"),
  skipped: tr("w27.0264"),
  cancelled: tr("w27.0265"),
}));

function beep(ac: AudioContext) {
  return new Promise<void>((res) => {
    const o = ac.createOscillator(),
      g = ac.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.15;
    o.connect(g);
    g.connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.35);
    o.onended = () => res();
  });
}
function speak(text: string) {
  return new Promise<void>((res, rej) => {
    if (!("speechSynthesis" in window)) return rej(new Error(tr("w27.0266")));
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getLang() === "en" ? "en-US" : "ar-SA";
    u.rate = 0.9;
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("ar"));
    if (v) u.voice = v;
    const t = setTimeout(() => rej(new Error(tr("w27.0267"))), 20000);
    u.onend = () => {
      clearTimeout(t);
      res();
    };
    u.onerror = (e) => {
      clearTimeout(t);
      rej(new Error(e.error || tr("w27.0268")));
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

export function CallsTab({ ctx }: { ctx: Ctx }) {
  useT();
  const S = ctx.schoolId;
  const qc = useQueryClient();
  const [on, setOn] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const [now, setNow] = useState<Row | null>(null);
  const [online, setOnline] = useState(true);
  const ac = useRef<AudioContext | null>(null);
  const busy = useRef(false);
  const list = useQuery({
    queryKey: ["att-calls", S],
    refetchInterval: 4000,
    queryFn: async () => {
      const { data, error } = await db
        .from("call_queue")
        .select("id, announce, status, attempts, last_error, created_at, played_at")
        .eq("school_id", S)
        .gte("created_at", riyadhToday() + "T00:00:00+03:00")
        .order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", up);
    };
  }, []);
  useEffect(() => {
    if (!on) return;
    const tick = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const { data, error } = await db.rpc("call_next", { _school: S });
        if (error) {
          setFault(tr("w27.0269") + arabicError(error) + tr("w27.0270"));
          return;
        }
        const item = (data as Row[])?.[0];
        if (!item) return;
        setNow(item);
        setFault(null);
        try {
          if (ac.current) await beep(ac.current);
          await speak(item["announce"]);
          await db.rpc("call_result", {
            _id: item["id"],
            _action: "played",
            _error: null,
          });
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          setFault(tr("w27.0271", { p0: String(m), p1: String(item["announce"]) }));
          await db.rpc("call_result", {
            _id: item["id"],
            _action: "failed",
            _error: m,
          });
        } finally {
          setNow(null);
          qc.invalidateQueries({ queryKey: ["att-calls", S] });
        }
      } finally {
        busy.current = false;
      }
    };
    const t = setInterval(tick, 3000);
    void tick();
    return () => clearInterval(t);
  }, [on, S, qc]);
  const start = async () => {
    try {
      ac.current = new AudioContext();
      await ac.current.resume();
      await beep(ac.current);
      await speak(tr("w27.0272"));
      setOn(true);
      setFault(null);
      toast.success(tr("w27.0273"));
    } catch (e) {
      setFault(tr("w27.0274", { p0: String(e instanceof Error ? e.message : e) }));
    }
  };
  const act = async (id: string, action: string) => {
    const { error } = await db.rpc("call_result", {
      _id: id,
      _action: action,
      _error: null,
    });
    if (error) toast.error(arabicError(error));
    else qc.invalidateQueries({ queryKey: ["att-calls", S] });
  };
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border bg-card p-5">
        <h2 className="mb-1 flex items-center gap-2 font-bold">
          <Volume2 className="size-5 text-primary" />
          {tr("w27.0275")}
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">{tr("w27.0276")}</p>
        <div className="flex flex-wrap items-center gap-2">
          {!on ? (
            <Button onClick={start}>{tr("w27.0277")}</Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setOn(false);
                speechSynthesis.cancel();
              }}
            >
              {tr("w27.0278")}
            </Button>
          )}
          <Badge variant={on ? "default" : "outline"}>{on ? tr("w27.0279") : tr("w27.0280")}</Badge>
          {!online && <Badge variant="destructive">{tr("w27.0281")}</Badge>}
        </div>
        {now && (
          <p className="mt-3 rounded-xl bg-primary/10 p-3 text-lg font-bold text-primary">
            {tr("w27.0282")} {now["announce"]}
          </p>
        )}
        {fault && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-destructive bg-destructive/5 p-3 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {fault}
          </p>
        )}
      </section>
      <Section title={tr("w27.0283")}>
        {list.isLoading ? (
          <LoadingState />
        ) : !list.data?.length ? (
          <EmptyState title={tr("w27.0284")} />
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {list.data.map((c) => (
              <li
                key={c["id"]}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
              >
                <span className="min-w-0">
                  {c["announce"]}{" "}
                  <span className="text-xs text-muted-foreground">
                    • {hmL(c["created_at"])} {tr("w27.0285")} {c["attempts"]}
                    {c["last_error"] ? ` • ${c["last_error"]}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Badge variant={c["status"] === "failed" ? "destructive" : "secondary"}>
                    {CALL_STATUS[c["status"]]}
                  </Badge>
                  {["played", "failed", "skipped"].includes(c["status"]) && (
                    <Button size="sm" variant="ghost" onClick={() => act(c["id"], "repeat")}>
                      {tr("w27.0286")}
                    </Button>
                  )}
                  {["queued", "failed"].includes(c["status"]) && (
                    <Button size="sm" variant="ghost" onClick={() => act(c["id"], "skip")}>
                      {tr("w27.0287")}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

/* ================= Settings ================= */
const DAYS = lazyT(() => [
  tr("w27.0288"),
  tr("w27.0289"),
  tr("w27.0290"),
  tr("w27.0291"),
  tr("w27.0292"),
  tr("w27.0293"),
  tr("w27.0294"),
]);
const KEYS: [string, string][] = lazyT(() => [
  ["holidays", tr("w27.0295")],
  ["extra_days", tr("w27.0296")],
  ["arrival_open", tr("w27.0297")],
  ["day_start", tr("w27.0298")],
  ["day_end", tr("w27.0299")],
  ["grace_minutes", tr("w27.0300")],
  ["absence_review_at", tr("w27.0301")],
  ["notify_arrival", tr("w27.0302")],
  ["call_point", tr("w27.0303")],
  ["study_days", tr("w27.0304")],
  ["late_from", tr("w27.0305")],
  ["approver_roles", tr("w27.0306")],
  ["guardian_cancel_until", tr("w27.0307")],
]);
const APPROVERS: Role[] = ["vice_principal", "student_affairs", "principal"];

export function SettingsTab({ ctx }: { ctx: Ctx }) {
  useT();
  const S = ctx.schoolId;
  const owner = ctx.role === "org_owner";
  const [scope, setScope] = useState<"school" | "org">("school");
  const q = useQuery({
    queryKey: ["att-policies", ctx.orgId, S],
    queryFn: async () => {
      const { data, error } = await db
        .from("attendance_policies")
        .select("*")
        .eq("org_id", ctx.orgId)
        .or(`school_id.eq.${S},school_id.is.null`)
        .order("effective_from", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const today = riyadhToday();
  const current = (q.data ?? [])
    .filter((p) => p["effective_from"] <= today)
    .sort((a, b) => Number(!!b["school_id"]) - Number(!!a["school_id"]))[0];
  const orgPol = (q.data ?? []).find((p) => !p["school_id"] && p["effective_from"] <= today);
  const editable: string[] = orgPol?.["principal_editable"] ?? KEYS.slice(0, 9).map(([k]) => k);
  const [f, setF] = useState<Row | null>(null);
  const [eff, setEff] = useState(today);
  useEffect(() => {
    if (q.data && !f) {
      const c = current ?? {};
      setF({
        study_days: c["study_days"] ?? [0, 1, 2, 3, 4],
        holidays: (c["holidays"] ?? []).join(tr("w27.0040")),
        extra_days: (c["extra_days"] ?? []).join(tr("w27.0040")),
        arrival_open: (c["arrival_open"] ?? "06:30").slice(0, 5),
        day_start: (c["day_start"] ?? "07:00").slice(0, 5),
        day_end: (c["day_end"] ?? "13:00").slice(0, 5),
        grace_minutes: c["grace_minutes"] ?? 10,
        late_from: c["late_from"] ?? "day_start",
        absence_review_at: (c["absence_review_at"] ?? "09:00").slice(0, 5),
        approver_roles: c["approver_roles"] ?? ["vice_principal", "student_affairs"],
        guardian_cancel_until: c["guardian_cancel_until"] ?? "arrived",
        notify_arrival: c["notify_arrival"] ?? true,
        call_point: c["call_point"] ?? tr("w27.0308"),
        principal_editable: editable,
      });
    }
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isLoading || !f) return <LoadingState />;
  const can = (k: string) => owner || editable.includes(k);
  const dates = (s: string) =>
    s
      .split(/[،,\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  const save = async () => {
    const all: Row = {
      ...f,
      holidays: dates(f["holidays"]),
      extra_days: dates(f["extra_days"]),
    };
    const v: Row = {};
    for (const [k] of KEYS) if (can(k)) v[k] = all[k];
    if (owner && scope === "org") v["principal_editable"] = f["principal_editable"];
    const { error } = await db.rpc("save_attendance_policy", {
      _org: ctx.orgId,
      _school: scope === "org" ? null : S,
      _effective_from: eff,
      _v: v,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.0309"));
    q.refetch();
  };
  const field = (k: string, label: string, el: React.ReactNode) => (
    <label className="block space-y-1">
      <span className={`text-sm font-medium ${can(k) ? "" : "text-muted-foreground"}`}>
        {label}
        {!can(k) && tr("w27.0310")}
      </span>
      {el}
    </label>
  );
  const fieldset = (k: string, label: string, el: React.ReactNode) => (
    <fieldset className="space-y-1">
      <legend className={`text-sm font-medium ${can(k) ? "" : "text-muted-foreground"}`}>
        {label}
        {!can(k) && tr("w27.0310")}
      </legend>
      {el}
    </fieldset>
  );
  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-end gap-3">
          {owner && (
            <div className="space-y-1">
              <Label htmlFor="sc">{tr("w27.0311")}</Label>
              <select
                id="sc"
                className={selectCls("w-auto")}
                value={scope}
                onChange={(e) => setScope(e.target.value as "school" | "org")}
              >
                <option value="school">
                  {tr("w27.0312")}
                  {ctx.schoolName})
                </option>
                <option value="org">{tr("w27.0313")}</option>
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="ef">{tr("w27.0096")}</Label>
            <Input
              id="ef"
              type="date"
              min={today}
              value={eff}
              onChange={(e) => setEff(e.target.value)}
            />
          </div>
          <p className="pb-2 text-xs text-muted-foreground">{tr("w27.0314")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {field(
            "arrival_open",
            tr("w27.0315"),
            <Input
              type="time"
              disabled={!can("arrival_open")}
              value={f["arrival_open"]}
              onChange={(e) => setF({ ...f, arrival_open: e.target.value })}
            />,
          )}
          {field(
            "day_start",
            tr("w27.0298"),
            <Input
              type="time"
              disabled={!can("day_start")}
              value={f["day_start"]}
              onChange={(e) => setF({ ...f, day_start: e.target.value })}
            />,
          )}
          {field(
            "day_end",
            tr("w27.0299"),
            <Input
              type="time"
              disabled={!can("day_end")}
              value={f["day_end"]}
              onChange={(e) => setF({ ...f, day_end: e.target.value })}
            />,
          )}
          {field(
            "grace_minutes",
            tr("w27.0316"),
            <Input
              type="number"
              min={0}
              max={120}
              disabled={!can("grace_minutes")}
              value={f["grace_minutes"]}
              onChange={(e) => setF({ ...f, grace_minutes: Number(e.target.value) })}
            />,
          )}
          {field(
            "late_from",
            tr("w27.0317"),
            <select
              className={selectCls("w-full")}
              disabled={!can("late_from")}
              value={f["late_from"]}
              onChange={(e) => setF({ ...f, late_from: e.target.value })}
            >
              <option value="day_start">{tr("w27.0298")}</option>
              <option value="grace_end">{tr("w27.0318")}</option>
            </select>,
          )}
          {field(
            "absence_review_at",
            tr("w27.0319"),
            <Input
              type="time"
              disabled={!can("absence_review_at")}
              value={f["absence_review_at"]}
              onChange={(e) => setF({ ...f, absence_review_at: e.target.value })}
            />,
          )}
          {field(
            "call_point",
            tr("w27.0320"),
            <Input
              disabled={!can("call_point")}
              value={f["call_point"]}
              onChange={(e) => setF({ ...f, call_point: e.target.value })}
            />,
          )}
          {field(
            "guardian_cancel_until",
            tr("w27.0321"),
            <select
              className={selectCls("w-full")}
              disabled={!can("guardian_cancel_until")}
              value={f["guardian_cancel_until"]}
              onChange={(e) => setF({ ...f, guardian_cancel_until: e.target.value })}
            >
              <option value="approved">{tr("w27.0322")}</option>
              <option value="arrived">{tr("w27.0323")}</option>
              <option value="preparing">{tr("w27.0324")}</option>
            </select>,
          )}
          {field(
            "notify_arrival",
            tr("w27.0325"),
            <select
              className={selectCls("w-full")}
              disabled={!can("notify_arrival")}
              value={String(f["notify_arrival"])}
              onChange={(e) => setF({ ...f, notify_arrival: e.target.value === "true" })}
            >
              <option value="true">{tr("w27.0055")}</option>
              <option value="false">{tr("w27.0326")}</option>
            </select>,
          )}
        </div>
        <p className="text-sm">
          {tr("w27.0327")} {f["day_start"]} + {f["grace_minutes"]} {tr("w27.0328")}{" "}
          {f["late_from"] === "grace_end" ? tr("w27.0329") : tr("w27.0298")}.
        </p>
        {fieldset(
          "study_days",
          tr("w27.0304"),
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  disabled={!can("study_days")}
                  checked={f["study_days"].includes(i)}
                  onChange={(e) =>
                    setF({
                      ...f,
                      study_days: e.target.checked
                        ? [...f["study_days"], i].sort()
                        : f["study_days"].filter((x: number) => x !== i),
                    })
                  }
                />
                {d}
              </label>
            ))}
          </div>,
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {field(
            "holidays",
            tr("w27.0330"),
            <Input
              dir="ltr"
              disabled={!can("holidays")}
              value={f["holidays"]}
              onChange={(e) => setF({ ...f, holidays: e.target.value })}
            />,
          )}
          {field(
            "extra_days",
            tr("w27.0331"),
            <Input
              dir="ltr"
              disabled={!can("extra_days")}
              value={f["extra_days"]}
              onChange={(e) => setF({ ...f, extra_days: e.target.value })}
            />,
          )}
        </div>
        {fieldset(
          "approver_roles",
          tr("w27.0332"),
          <div className="flex flex-wrap gap-3">
            {APPROVERS.map((r) => (
              <label key={r} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  disabled={!can("approver_roles")}
                  checked={f["approver_roles"].includes(r)}
                  onChange={(e) =>
                    setF({
                      ...f,
                      approver_roles: e.target.checked
                        ? [...f["approver_roles"], r]
                        : f["approver_roles"].filter((x: string) => x !== r),
                    })
                  }
                />
                {ROLE_LABELS[r]}
              </label>
            ))}
          </div>,
        )}
        <p className="text-sm text-muted-foreground">
          {tl(
            "إدراج وكيل المدرسة في السياسة لا يمنحه اعتماد المواظبة تلقائيًا؛ يحتاج تفويضًا مستقلًا من مدير النظام. إشعارات الاعتماد تصل للمخولين فعليًا في المدرسة فقط، والمنع الصريح مقدّم على المنح.",
          )}
        </p>
        {owner && scope === "org" && (
          <div className="space-y-1">
            <Label>{tr("w27.0333")}</Label>
            <div className="flex flex-wrap gap-3">
              {KEYS.map(([k, l]) => (
                <label key={k} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={f["principal_editable"].includes(k)}
                    onChange={(e) =>
                      setF({
                        ...f,
                        principal_editable: e.target.checked
                          ? [...f["principal_editable"], k]
                          : f["principal_editable"].filter((x: string) => x !== k),
                      })
                    }
                  />
                  {l}
                </label>
              ))}
            </div>
          </div>
        )}
        <Button onClick={save}>{tr("w27.0334")}</Button>
      </section>
      <Section title={tr("w27.0335")}>
        {!q.data?.length ? (
          <EmptyState title={tr("w27.0336")} hint={tr("w27.0337")} />
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {q.data.map((p) => (
              <li key={p["id"]} className="px-4 py-2">
                {p["school_id"] ? tr("w27.0178") : tr("w27.0338")} {tr("w27.0339")} {p["version"]}{" "}
                {tr("w27.0340")} {p["effective_from"]} {tr("w27.0341")}{" "}
                {String(p["day_start"]).slice(0, 5)} {tr("w27.0342")} {p["grace_minutes"]}{" "}
                {tr("w27.0343")}
                {p["id"] === current?.["id"] && <Badge className="ms-2">{tr("w27.0344")}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
