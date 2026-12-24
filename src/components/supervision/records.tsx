import { useUnsaved } from "./use-unsaved";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FilePlus2,
  Info,
  Link2,
  MessageSquare,
  Printer,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { Filler } from "./filler";
import { formPrintHtml } from "./form-print";
import { PrintPreview, StepFiller } from "./form-ui";
import { recordNo } from "./forms-model";
import {
  ACTION_LABEL,
  canCreate,
  missingFields,
  REC_STATUS,
  riyadhText,
  type Named,
  type SvAssignment,
  type SvForm,
  type SvMe,
  type SvRecord,
  type SvRecordFull,
} from "./model";
import { REMEDIAL_STATUS } from "./work-model";
import { ACHIEVEMENT_KEYS } from "./achievement-model";
import { useT, tr, tl } from "@/i18n";

const tone: Record<string, string> = {
  draft: "bg-muted text-foreground",
  submitted: "bg-primary/10 text-primary",
  needs_info: "bg-destructive/10 text-destructive",
  approved: "bg-success/15 text-success",
};
export const StatusPill = ({ s }: { s: keyof typeof REC_STATUS }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone[s] ?? ""}`}>
    {REC_STATUS[s]}
  </span>
);

export function Records({
  org,
  me,
  openId,
  use,
  onSel,
}: {
  org: string;
  me: SvMe;
  openId?: string | undefined;
  use?: string | undefined;
  onSel: (id?: string) => void;
}) {
  const tr = useT();
  const q = useQuery({
    queryKey: ["sv-recs", org],
    queryFn: async () => {
      const r = await db.rpc("sv_rec_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvRecord[];
    },
  });
  const [f, setF] = useState<"all" | "mine" | "review" | "teacher" | "handover">("all");
  const [creating, setCreating] = useState(!!use);
  if (openId) return <RecordView id={openId} org={org} onBack={() => onSel()} />;
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const all = q.data ?? [];
  const rows = all.filter(
    (r) =>
      f === "all" ||
      (f === "mine" && r.can_work) ||
      (f === "review" && r.can_approve) ||
      (f === "teacher" && r.is_teacher) ||
      (f === "handover" && r.needs_handover),
  );
  const creatable = me.schools.some((s) => s.supervisor || s.principal || s.teacher || s.dept_head);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", tr("ws19.records.1")],
            ["mine", tr("ws19.records.2")],
            ["review", tr("ws19.records.3")],
            ["teacher", tr("ws19.records.4")],
            ["handover", tr("ws19.records.5")],
          ] as const
        ).map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={f === k ? "default" : "outline"}
            onClick={() => setF(k)}
          >
            {l}{" "}
            <span className="text-xs opacity-70">
              (
              {
                all.filter(
                  (r) =>
                    k === "all" ||
                    (k === "mine" && r.can_work) ||
                    (k === "review" && r.can_approve) ||
                    (k === "teacher" && r.is_teacher) ||
                    (k === "handover" && r.needs_handover),
                ).length
              }
              )
            </span>
          </Button>
        ))}
        {creatable && (
          <Button size="sm" className="ms-auto" onClick={() => setCreating(true)}>
            <FilePlus2 className="size-4" />
            {tr("ws19.records.6")}
          </Button>
        )}
      </div>
      {creating && (
        <NewRecord
          org={org}
          me={me}
          preset={use}
          onDone={(id) => {
            setCreating(false);
            if (id) {
              q.refetch();
              onSel(id);
            }
          }}
        />
      )}
      {!rows.length ? (
        <EmptyState
          title={all.length ? tr("ws19.records.7") : tr("ws19.records.8")}
          hint={
            creatable
              ? tr("ws19.records.9")
              : me.owner
                ? tr("ws19.records.10")
                : tr("ws19.records.11")
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSel(r.id)}
                className="w-full rounded-2xl border bg-card p-4 text-start transition hover:border-primary hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold">{r.title}</span>
                  <StatusPill s={r.status} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tr("ws19.records.12", {
                    school: String(r.school),
                    p: String(r.teacher ? ` — ${r.teacher}` : ""),
                    form_version: String(r.form_version),
                  })}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tr("ws19.records.100", {
                    author: String(r.author),
                    p: String(
                      r.handler ? tr("ws19.records.14", { handler: String(r.handler) }) : "",
                    ),
                    p2: String(riyadhText(r.updated_at)),
                  })}
                </p>
                <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                  {r.can_work && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">
                      {tr("ws19.records.15")}
                    </span>
                  )}
                  {r.can_approve && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">
                      {tr("ws19.records.16")}
                    </span>
                  )}
                  {r.needs_handover && (
                    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-destructive">
                      {tr("ws19.records.17")}
                    </span>
                  )}
                  {r.teacher_id &&
                    (r.teacher_ack_at ? (
                      <span className="rounded bg-muted px-1.5 py-0.5">
                        {tr("ws19.records.18")}
                      </span>
                    ) : (
                      r.status !== "draft" && (
                        <span className="rounded bg-muted px-1.5 py-0.5">
                          {tr("ws19.records.19")}
                        </span>
                      )
                    ))}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewRecord({
  org,
  me,
  preset,
  onDone,
}: {
  org: string;
  me: SvMe;
  preset?: string | undefined;
  onDone: (id?: string) => void;
}) {
  const tr = useT();
  const forms = useQuery({
    queryKey: ["sv-forms", org],
    queryFn: async () => {
      const r = await db.rpc("sv_form_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvForm[];
    },
  });
  const schools = me.schools.filter((s) => s.supervisor || s.principal || s.teacher || s.dept_head);
  const [school, setSchool] = useState(schools[0]?.id ?? "");
  const [key, setKey] = useState(preset ?? "");
  const [teacher, setTeacher] = useState("");
  const [busy, setBusy] = useState(false);
  const sc = me.schools.find((s) => s.id === school);
  const options = useMemo(() => {
    const pub = (forms.data ?? []).filter(
      (f) =>
        f.status === "published" &&
        f.org_id &&
        (!f.school_id || f.school_id === school) &&
        (!f.access_school_ids || f.access_school_ids.includes(school)),
    );
    const best = new Map<string, SvForm>();
    for (const f of pub) {
      const b = best.get(f.key);
      const rank = (x: SvForm) => (x.school_id ? 2 : x.org_id ? 1 : 0) * 1000 + x.version;
      if (!b || rank(f) > rank(b)) best.set(f.key, f);
    }
    return [...best.values()].filter((f) => canCreate(f.spec, sc));
  }, [forms.data, school, sc]);
  const form = options.find((f) => f.key === key);
  const teachers = useQuery({
    queryKey: ["sv-rt", school],
    enabled: !!school && !!form?.spec.teacher,
    queryFn: async () => {
      const r = await db.rpc("sv_rec_teachers", { _school: school });
      if (r.error) throw r.error;
      return r.data as Named[];
    },
  });
  async function create() {
    setBusy(true);
    try {
      const r = await db.rpc("sv_rec_save", {
        _id: null,
        _rev: null,
        _p: {
          school_id: school,
          form_key: key,
          teacher_id: teacher || null,
          data: {},
        },
      });
      if (r.error) throw r.error;
      toast.success(tr("ws19.records.20"));
      onDone(r.data as string);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-2xl border bg-card p-4">
      <h3 className="mb-3 font-bold">{tr("ws19.records.6")}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm">
          {tr("ws19.records.21")}
          <select
            aria-label={tr("ws19.records.21")}
            className={selectCls("mt-1 w-full")}
            value={school}
            onChange={(e) => {
              setSchool(e.target.value);
              setKey("");
              setTeacher("");
            }}
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.records.22")}
          <select
            aria-label={tr("ws19.records.22")}
            className={selectCls("mt-1 w-full")}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setTeacher("");
            }}
          >
            <option value="">{tr("ws19.records.23")}</option>
            {options.map((f) => (
              <option key={f.key} value={f.key}>
                {f.title}
              </option>
            ))}
          </select>
        </label>
        {form?.spec.teacher && (
          <label className="text-sm">
            {tr("ws19.records.24")}
            <select
              aria-label={tr("ws19.records.24")}
              className={selectCls("mt-1 w-full")}
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">{tr("ws19.records.23")}</option>
              {(teachers.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {teachers.data && !teachers.data.length && (
              <span className="mt-1 block text-xs text-muted-foreground">
                {tr("ws19.records.25")}
              </span>
            )}
          </label>
        )}
      </div>
      {preset && !forms.isLoading && !options.some((f) => f.key === preset) && (
        <p className="mt-2 text-sm text-destructive">{tr("ws19.records.26")}</p>
      )}
      {!options.length && !forms.isLoading && (
        <p className="mt-2 text-sm text-muted-foreground">{tr("ws19.records.27")}</p>
      )}
      {form && (
        <p className="mt-2 text-xs text-muted-foreground">
          {tr("ws19.records.28", {
            purpose: String(form.purpose),
            version: String(form.version),
          })}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button disabled={busy || !form || (!!form.spec.teacher && !teacher)} onClick={create}>
          <FilePlus2 className="size-4" />
          {tr("ws19.records.29")}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {tr("ws19.records.30")}
        </Button>
      </div>
    </div>
  );
}

type SvLinks = {
  linked: boolean;
  kind: string | null;
  target: string | null;
  note: string;
  title: string | null;
  status: string | null;
  at: string | null;
  by: string | null;
  can_link: boolean;
  kinds: string[];
  trips: { id: string; title: string }[];
  plans: { id: string; title: string }[];
};

/** A trip report points at the trip it was written for; a remedial card at the plan it is followed up in. */
function RecordLink({ id, rev, onDone }: { id: string; rev: number; onDone: () => void }) {
  const q = useQuery({
    queryKey: ["sv-rec-links", id],
    queryFn: async () => {
      const r = await db.rpc("sv_record_links", { _record: id });
      if (r.error) throw r.error;
      return r.data as SvLinks;
    },
  });
  const [pick, setPick] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return null;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const l = q.data;
  const kind = l.kinds[0] ?? "";
  if (!kind) return null;
  const opts = kind === "trip" ? l.trips : l.plans;
  const to = pick || l.target || "";
  async function save() {
    setBusy(true);
    try {
      const x = await db.rpc("sv_record_link", {
        _record: id,
        _rev: rev,
        _kind: kind,
        _target: to,
        _note: note,
      });
      if (x.error) throw x.error;
      toast.success(tl("رُبط السجل"));
      setPick("");
      setNote("");
      await q.refetch();
      onDone();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h3 className="mb-1 flex items-center gap-2 font-bold">
        <Link2 className="size-4" />
        {kind === "trip" ? tl("ربط بسجل الرحلة") : tl("ربط بالخطة العلاجية")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {kind === "trip"
          ? tl(
              "اختر الرحلة التي كُتب هذا التقرير عنها؛ لا يظهر إلا ما تملك عرضه من رحلات هذه المدرسة.",
            )
          : tl(
              "اختر خطة المتابعة العلاجية التي تُنفَّذ في هذه المدرسة؛ لا يظهر إلا ما تملك عرضه من خطط العلاج.",
            )}
      </p>
      {l.linked && (
        <div className="mt-2 rounded-lg bg-muted/40 p-2 text-sm">
          <p>
            {tl("مرتبط بـ:")} {l.title ?? tl("غير متاحة لك")}
          </p>
          {l.note && (
            <p className="mt-1 text-xs">
              {tl("ملاحظة الربط:")} {l.note}
            </p>
          )}
          {l.status && (
            <p className="mt-1 text-xs">
              {tl("حالة الخطة:")} {REMEDIAL_STATUS[l.status] ?? l.status}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {l.by} · {l.at ? riyadhText(l.at) : ""}
          </p>
          <Link
            to={kind === "trip" ? "/app/events" : "/app/remedial-plans"}
            className="mt-1 inline-block text-xs text-primary underline"
          >
            {kind === "trip" ? tl("فتح قسم الفعاليات والرحلات") : tl("فتح قسم الخطط العلاجية")}
          </Link>
        </div>
      )}
      {l.can_link && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <select
            aria-label={kind === "trip" ? tl("الرحلة") : tl("الخطة العلاجية")}
            className={selectCls("w-full")}
            value={to}
            onChange={(e) => setPick(e.target.value)}
            disabled={busy}
          >
            <option value="">
              {kind === "trip" ? tl("اختر الرحلة") : tl("اختر الخطة العلاجية")}
            </option>
            {opts.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
          <Input
            aria-label={tl("ملاحظة الربط")}
            placeholder={tl("ملاحظة الربط")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {!opts.length && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              {kind === "trip"
                ? tl("لا توجد رحلات في هذه المدرسة")
                : tl("لا توجد خطط علاجية في هذه المدرسة")}
            </p>
          )}
          <Button disabled={!to || busy} onClick={save}>
            {tl("حفظ الربط")}
          </Button>
        </div>
      )}
    </section>
  );
}

function RecordView({ id, org, onBack }: { id: string; org: string; onBack: () => void }) {
  const tr = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["sv-rec", id],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv_rec_get", { _id: id });
      if (r.error) throw r.error;
      return r.data as SvRecordFull;
    },
  });
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [mode, setMode] = useState<"fill" | "preview" | "print">("fill");
  const [copy, setCopy] = useState<"full" | "teacher">("full");
  const editRev = useRef<number | null>(null);
  const dirty =
    (data !== null && JSON.stringify(data) !== JSON.stringify(q.data?.data ?? {})) || !!comment;
  const guard = useUnsaved(dirty);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data;
  const cur = data ?? r.data;
  const spec = r.form_snapshot.spec;
  const miss = missingFields(spec, cur);
  const refresh = async () => {
    editRev.current = null;
    setData(null);
    await q.refetch();
    qc.invalidateQueries({ queryKey: ["sv-recs", org] });
  };
  async function save(): Promise<boolean> {
    setBusy(true);
    try {
      const x = await db.rpc("sv_rec_save", {
        _id: r.id,
        _rev: editRev.current ?? r.rev,
        _p: { data: cur },
      });
      if (x.error) throw x.error;
      toast.success(tr("ws19.records.31"));
      await refresh();
      return true;
    } catch (e) {
      toast.error(arabicError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function act(action: string, text: string | null = null, rev = r.rev) {
    setBusy(true);
    try {
      const x = await db.rpc("sv_rec_act", {
        _id: r.id,
        _rev: rev,
        _action: action,
        _text: text,
      });
      if (x.error) throw x.error;
      toast.success(
        ACTION_LABEL[action]
          ? tr("ws19.records.32", { p: String(ACTION_LABEL[action]) })
          : tr("ws19.records.33"),
      );
      setComment("");
      await refresh();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (miss.length) {
      toast.error(tr("ws19.records.34", { p: String(miss.join(tr("ws19.records.101"))) }));
      return;
    }
    if (dirty) {
      setBusy(true);
      const x = await db.rpc("sv_rec_save", {
        _id: r.id,
        _rev: editRev.current ?? r.rev,
        _p: { data: cur },
      });
      setBusy(false);
      if (x.error) {
        toast.error(arabicError(x.error));
        return;
      }
      await act("submit", null, (editRev.current ?? r.rev) + 1);
      return;
    }
    await act("submit");
  }
  async function back() {
    await guard.leave(onBack);
  }
  const editing = r.can_work;
  const teacherOnly = !!r.private_hidden || (r.is_teacher && !r.can_work && !r.can_approve);
  const acts = [...r.events]
    .reverse()
    .filter((e) =>
      ["submit", "request_info", "approve", "reopen", "ack", "handover"].includes(e.action),
    )
    .map((e) => ({
      label: ACTION_LABEL[e.action] ?? e.action,
      who: e.actor,
      at: riyadhText(e.at),
    }));
  const html =
    mode === "print"
      ? formPrintHtml(spec, cur, {
          title: r.title,
          version: r.form_version,
          branch: r.school,
          recordId: r.id,
          teacher: r.teacher,
          author: r.author,
          status: REC_STATUS[r.status],
          source:
            r.form_snapshot.source.type === "official"
              ? tr("ws19.records.35", {
                  title: String(r.form_snapshot.source.title),
                  issuer: String(r.form_snapshot.source.issuer),
                })
              : r.form_snapshot.source.refs?.length
                ? tr("ws19.records.36", {
                    p: String(
                      r.form_snapshot.source.refs.map((x) => x.title).join(tr("ws19.records.102")),
                    ),
                  })
                : tr("ws19.records.37"),
          actions: acts,
          teacherCopy: teacherOnly || copy === "teacher",
        })
      : "";
  const stages: [string, boolean][] = [
    [tr("ws19.records.38"), true],
    [tr("ws19.records.39"), !!r.submitted_at],
    ...(r.form_snapshot.spec.approve === "none"
      ? []
      : [
          [
            r.status === "needs_info" ? tr("ws19.records.40") : tr("ws19.records.41"),
            r.status === "approved",
          ] as [string, boolean],
        ]),
    ...(r.teacher_id ? [[tr("ws19.records.42"), !!r.teacher_ack_at] as [string, boolean]] : []),
  ];
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={back}>
        <ArrowRight className="size-4" />
        {tr("ws19.records.43")}
      </Button>
      {(ACHIEVEMENT_KEYS as readonly string[]).includes(r.form_key) && (
        <Button variant="outline" size="sm" asChild>
          <Link to="/app/supervision" search={{ tab: "outcomes", lo: "documents" }}>
            <Link2 className="size-4" />
            {tl("سجلات التحصيل في نواتج التعلم")}
          </Link>
        </Button>
      )}
      <header className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{r.title}</h2>
          <StatusPill s={r.status} />
          <span className="text-xs text-muted-foreground">
            {tr("ws19.records.44", { form_version: String(r.form_version) })}{" "}
            <bdi dir="ltr">{recordNo(r.id)}</bdi>
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr("ws19.records.103", {
            school: String(r.school),
            p: String(r.teacher ? tr("ws19.records.46", { teacher: String(r.teacher) }) : ""),
            author: String(r.author),
            p2: String(r.handler ? tr("ws19.records.47", { handler: String(r.handler) }) : ""),
            p3: String(r.approver ? tr("ws19.records.48", { approver: String(r.approver) }) : ""),
          })}
        </p>
        <p className="mt-2 flex items-start gap-1 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          {r.form_snapshot.source.type === "official" ? (
            <>
              {tr("ws19.records.49", {
                title: String(r.form_snapshot.source.title),
                issuer: String(r.form_snapshot.source.issuer),
                version: String(r.form_snapshot.source.version),
                checked_on: String(r.form_snapshot.source.checked_on),
                limits: String(r.form_snapshot.source.limits),
              })}
            </>
          ) : r.form_snapshot.source.refs?.length ? (
            tr("ws19.records.50", {
              p: String(
                r.form_snapshot.source.refs
                  .map((x) => `${x.title} (${x.issuer})`)
                  .join(tr("ws19.records.102")),
              ),
            })
          ) : (
            tr("ws19.records.51")
          )}
        </p>
        <ol aria-label={tr("ws19.records.52")} className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {stages.map(([l, ok], i) => (
            <li
              key={i}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 ${ok ? "border-success/40 bg-success/10" : "text-muted-foreground"}`}
            >
              {ok ? (
                <CheckCircle2 className="size-3.5 text-success" />
              ) : (
                <span aria-hidden className="size-3.5 rounded-full border" />
              )}
              {l}
              <span className="sr-only">{ok ? tr("ws19.records.53") : tr("ws19.records.54")}</span>
            </li>
          ))}
        </ol>
        {r.private_hidden && (
          <p className="mt-2 text-xs text-muted-foreground">{tr("ws19.records.55")}</p>
        )}
        {r.needs_reason && r.status === "needs_info" && (
          <p className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            <b>{tr("ws19.records.56")}</b> {r.needs_reason}
          </p>
        )}
        {r.needs_handover && (
          <p className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            {tr("ws19.records.57")}
          </p>
        )}
      </header>
      {editing && (
        <div
          className={`rounded-xl border p-3 text-sm ${miss.length ? "border-destructive/30 bg-destructive/5" : "border-success/30 bg-success/5"}`}
        >
          {miss.length ? (
            <>
              <b>{tr("ws19.records.59")}</b>{" "}
              {tr("ws19.records.104", {
                p: String(miss.join(tr("ws19.records.60"))),
              })}
            </>
          ) : (
            tr("ws19.records.61")
          )}
          {dirty && (
            <span className="ms-2 font-semibold text-primary">{tr("ws19.records.62")}</span>
          )}
        </div>
      )}
      <nav aria-label={tr("ws19.records.63")} className="flex flex-wrap gap-1">
        {(
          [
            ["fill", editing ? tr("ws19.records.64") : tr("ws19.records.65")],
            ...(editing ? [["preview", tr("ws19.records.66")]] : []),
            ["print", tr("ws19.records.67")],
          ] as [typeof mode, string][]
        ).map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={mode === k ? "default" : "outline"}
            onClick={() => setMode(k)}
          >
            {k === "print" ? (
              <Printer className="size-4" />
            ) : k === "preview" ? (
              <Eye className="size-4" />
            ) : null}
            {l}
          </Button>
        ))}
        {mode === "print" && !teacherOnly && (
          <select
            aria-label={tr("ws19.records.68")}
            className={selectCls("", true)}
            value={copy}
            onChange={(e) => setCopy(e.target.value as "full" | "teacher")}
          >
            <option value="full">{tr("ws19.records.69")}</option>
            <option value="teacher">{tr("ws19.records.70")}</option>
          </select>
        )}
      </nav>
      {mode === "fill" &&
        (editing ? (
          <StepFiller
            spec={spec}
            data={cur}
            onChange={(d) => {
              if (editRev.current === null) editRev.current = r.rev;
              guard.changed();
              setData(d);
            }}
            missing={miss}
          />
        ) : (
          <Filler spec={spec} data={cur} readOnly hidePrivate={teacherOnly} />
        ))}
      {mode === "preview" && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {tr("ws19.records.105", {
              p: String(dirty ? tr("ws19.records.72") : ""),
            })}
          </p>
          <Filler spec={spec} data={cur} readOnly />
          {miss.length > 0 && (
            <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {tr("ws19.records.106", {
                p: String(miss.join(tr("ws19.records.60"))),
              })}
            </p>
          )}
        </div>
      )}
      {mode === "print" && <PrintPreview html={html} title={r.title} />}
      {r.teacher_id && r.status !== "draft" && (
        <section className="rounded-2xl border bg-card p-4">
          <h3 className="mb-2 flex items-center gap-2 font-bold">
            <UserCheck className="size-4" />
            {tr("ws19.records.74")}
          </h3>
          <p className="text-xs text-muted-foreground">{tr("ws19.records.75")}</p>
          <p className="mt-2 text-sm">
            {r.teacher_ack_at
              ? tr("ws19.records.76", {
                  p: String(riyadhText(r.teacher_ack_at)),
                })
              : tr("ws19.records.19")}
          </p>
          {r.teacher_comment && (
            <p className="mt-2 whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">
              <b>{tr("ws19.records.77")}</b> {r.teacher_comment}
            </p>
          )}
          {r.is_teacher && (
            <div className="mt-3 space-y-2">
              {!r.teacher_ack_at && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => act("ack")}>
                  <Eye className="size-4" />
                  {tr("ws19.records.78")}
                </Button>
              )}
              {(r.status !== "approved" || r.form_key === "support_visit") && (
                <>
                  <Textarea
                    aria-label={tr("ws19.records.79")}
                    placeholder={tr("ws19.records.80")}
                    value={comment}
                    onChange={(e) => {
                      guard.changed();
                      setComment(e.target.value);
                    }}
                    rows={2}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || comment.trim().length < 3}
                    onClick={() => act("comment", comment)}
                  >
                    <MessageSquare className="size-4" />
                    {tr("ws19.records.81")}
                  </Button>
                </>
              )}
            </div>
          )}
        </section>
      )}
      <RecordLink id={r.id} rev={r.rev} onDone={refresh} />
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap gap-2 border-t bg-background/95 p-3 backdrop-blur">
        {editing && (
          <>
            <Button variant="outline" disabled={busy || !dirty} onClick={save}>
              <Save className="size-4" />
              {tr("ws19.records.82")}
            </Button>
            <Button disabled={busy} onClick={submit}>
              <Send className="size-4" />
              {tr("ws19.records.83")}
            </Button>
          </>
        )}
        {(r.can_approve || r.can_review) && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              const t = await askText(tr("ws19.records.85"), {
                required: true,
                long: true,
                ok: tr("ws19.records.84"),
              });
              if (!t) return;
              if (r.can_review) {
                const x = await db.rpc("sv_rec_review", {
                  _id: r.id,
                  _rev: r.rev,
                  _text: t,
                });
                if (x.error) toast.error(arabicError(x.error));
                else {
                  toast.success(tr("ws19.records.33"));
                  await refresh();
                }
              } else await act("request_info", t);
            }}
          >
            <Info className="size-4" />
            {tr("ws19.records.84")}
          </Button>
        )}
        {r.can_approve && (
          <Button
            disabled={busy}
            onClick={async () => {
              if (await ask(tr("ws19.records.87"), { ok: tr("ws19.records.86") })) act("approve");
            }}
          >
            <CheckCircle2 className="size-4" />
            {tr("ws19.records.86")}
          </Button>
        )}
        {r.can_reopen && !spec.sv3_plan && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              const t = await askText(tr("ws19.records.89"), {
                required: true,
                long: true,
                ok: tr("ws19.records.90"),
              });
              if (t) act("reopen", t);
            }}
          >
            <RotateCcw className="size-4" />
            {tr("ws19.records.88")}
          </Button>
        )}
        {r.needs_handover && <Handover r={r} org={org} onDone={refresh} />}
      </div>
      <details className="rounded-2xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          {tr("ws19.records.91", { length: String(r.events.length) })}
        </summary>
        <ol className="mt-3 space-y-1 text-sm">
          {r.events.map((e, i) => (
            <li key={i} className="flex flex-wrap gap-2">
              <span className="font-medium">{ACTION_LABEL[e.action] ?? e.action}</span>
              <span className="text-muted-foreground">
                {e.actor} · {riyadhText(e.at)}
              </span>
              {typeof e.details?.["text"] === "string" && (
                <span className="text-muted-foreground">— {e.details["text"]}</span>
              )}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function Handover({ r, org, onDone }: { r: SvRecordFull; org: string; onDone: () => void }) {
  const tr = useT();
  const asg = useQuery({
    queryKey: ["sv-asg", org],
    queryFn: async () => {
      const x = await db.rpc("sv_asg_list", { _org: org });
      if (x.error) throw x.error;
      return x.data as SvAssignment[];
    },
  });
  const cands = (asg.data ?? []).filter(
    (a) =>
      a.state === "current" &&
      a.school_id === r.school_id &&
      (!r.teacher_id || a.teacher_ids.includes(r.teacher_id)),
  );
  const [to, setTo] = useState("");
  async function go() {
    const why = await askText(tr("ws19.records.92"), {
      required: true,
      ok: tr("ws19.records.93"),
    });
    if (!why) return;
    const x = await db.rpc("sv_handover", {
      _id: r.id,
      _to: to === "me" ? (await db.auth.getUser()).data.user?.id : to,
      _reason: why,
    });
    if (x.error) {
      toast.error(arabicError(x.error));
      return;
    }
    toast.success(tr("ws19.records.94"));
    onDone();
  }
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={tr("ws19.records.95")}
        className={selectCls("", true)}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      >
        <option value="">{tr("ws19.records.96")}</option>
        <option value="me">{tr("ws19.records.97")}</option>
        {cands.map((a) => (
          <option key={a.id} value={a.supervisor_id}>
            {tr("ws19.records.98", { supervisor: String(a.supervisor) })}
          </option>
        ))}
      </select>
      <Button size="sm" variant="outline" disabled={!to} onClick={go}>
        {tr("ws19.records.99")}
      </Button>
    </div>
  );
}
