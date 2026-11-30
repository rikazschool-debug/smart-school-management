import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, Download, PhoneIncoming, PhoneMissed, PhoneOutgoing, Play, RefreshCw, Ticket } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Pill } from "@/components/admin/shared";
import { tl, tr, trLabels } from "@/i18n";
import { fmtDT as fmt } from "@/i18n/ws29";
import { arabicError } from "@/lib/session";
import { exportXlsx } from "@/lib/export";
import { mqSaveCreds, mqSync, mqTest, mqPreparation } from "@/lib/maqsam.functions";
import { PRIO, useCategories } from "@/components/support/support";
import { MQ_LABEL, useMqCaps, mqSections, type MqCaps, type MqSection } from "@/components/support/calls-caps";
export { MQ_LABEL, useMqCaps, mqSections, type MqCaps, type MqSection };
import { AssigneePicker, type Assignee } from "@/components/support/assignee-picker";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const STATE: Record<string, string> = trLabels({ initiated: "بدأت", in_progress: "جارية", completed: "مكتملة", busy: "مشغول", no_answer: "لم يُرد", canceled: "ملغاة", failed: "فشلت",
  aborted: "قُطعت", blocked: "محظورة", serviced: "تم الرد", abandoned: "تركها المتصل", dropped: "انقطعت", out_of_hours: "خارج الدوام" });
/** Stored values stay Arabic (mq_followup_add saves them as-is); labels are translated where shown. */
const OUTCOMES = ["تم الحل في المكالمة", "يحتاج متابعة", "طلب معاودة الاتصال", "لم يُرد", "رقم خاطئ", "تحويل إلى قسم آخر"];
const dur = (s: number) => `${Math.floor((s ?? 0) / 60)}:${String((s ?? 0) % 60).padStart(2, "0")}`;
const rpc = async (fn: string, args: Record<string, unknown>) => { const { data, error } = await db.rpc(fn, args); if (error) throw error; return data; };

function Dir({ r }: { r: Row }) {
  if (r.missed) return <span className="inline-flex items-center gap-1 text-destructive"><PhoneMissed className="size-4" /> {tl("فائتة")}</span>;
  return r.direction === "inbound" ? <span className="inline-flex items-center gap-1"><PhoneIncoming className="size-4" /> {tl("واردة")}</span> : <span className="inline-flex items-center gap-1"><PhoneOutgoing className="size-4" /> {tl("صادرة")}</span>;
}

function SyncBar({ orgId, caps }: { orgId: string; caps: MqCaps }) {
  const sync = useServerFn(mqSync);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);
  const go = async (force: boolean) => {
    setBusy(true);
    try { const r = await sync({ data: { orgId, force } }); if (!r.skipped) qc.invalidateQueries({ queryKey: ["mq"] }); if (force) toast.success(r.skipped ? tl("المزامنة جارية بالفعل") : tr("تمت المزامنة ({n} سجل)", { n: r.count ?? 0 })); }
    catch (e) { if (force) toast.error(arabicError(e)); }
    finally { setBusy(false); qc.invalidateQueries({ queryKey: ["mq-caps", orgId] }); }
  };
  useEffect(() => { if (!ran.current) { ran.current = true; void go(false); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>{tl("آخر مزامنة مع Maqsam:")} {caps.sync?.at ? fmt(caps.sync.at) : tl("لم تتم بعد")}{caps.sync?.ok === false ? tl(" — فشلت آخر محاولة (التذاكر تعمل كالمعتاد)") : ""}</span>
      {caps.manage && <Button size="sm" variant="outline" disabled={busy} onClick={() => go(true)}><RefreshCw className={`size-3 ${busy ? "animate-spin" : ""}`} /> {tl("مزامنة الآن")}</Button>}
    </div>
  );
}

type F = { school: string; agent: string; dir: string; kind: string; from: string; to: string; q: string; review: boolean };
const F0: F = { school: "", agent: "", dir: "", kind: "", from: "", to: "", q: "", review: false };

function Filters({ f, set, caps }: { f: F; set: (f: F) => void; caps: MqCaps }) {
  return (
    <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-4 lg:grid-cols-8">
      <select aria-label={tl("الفرع")} className={selectCls()} value={f.school} onChange={(e) => set({ ...f, school: e.target.value })}><option value="">{tl("كل الفروع")}</option>{caps.schools?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select aria-label={tl("الموظف")} className={selectCls()} value={f.agent} onChange={(e) => set({ ...f, agent: e.target.value })}><option value="">{tl("كل الموظفين")}</option>{caps.agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <select aria-label={tl("الاتجاه")} className={selectCls()} value={f.dir} onChange={(e) => set({ ...f, dir: e.target.value })}><option value="">{tl("كل الاتجاهات")}</option><option value="inbound">{tl("واردة")}</option><option value="outbound">{tl("صادرة")}</option></select>
      <select aria-label={tl("الحالة")} className={selectCls()} value={f.kind} onChange={(e) => set({ ...f, kind: e.target.value })}><option value="">{tl("كل الحالات")}</option><option value="answered">{tl("مُجابة")}</option><option value="missed">{tl("فائتة")}</option></select>
      <Input aria-label={tl("من تاريخ")} type="date" value={f.from} onChange={(e) => set({ ...f, from: e.target.value })} />
      <Input aria-label={tl("إلى تاريخ")} type="date" value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} />
      <Input aria-label={tl("بحث")} placeholder={tl("رقم أو اسم")} value={f.q} onChange={(e) => set({ ...f, q: e.target.value })} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.review} onChange={(e) => set({ ...f, review: e.target.checked })} /> {tl("للمراجعة فقط")}</label>
    </div>
  );
}
const args = (orgId: string, f: F) => ({ _org: orgId, _school: f.school || null, _agent: f.agent || null, _dir: f.dir || null, _kind: f.kind || null, _from: f.from || null, _to: f.to || null, _q: f.q.trim() || null, _review: f.review });

export function CallsPanel({ orgId, caps, initial }: { orgId: string; caps: MqCaps; initial?: Partial<F> }) {
  const [f, setF] = useState<F>({ ...F0, ...initial });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["mq", "calls", orgId, f, page], queryFn: async () => rpc("mq_calls_list", { ...args(orgId, f), _limit: 25, _offset: page * 25 }) as Promise<{ total: number; rows: Row[] }> });
  if (open) return <CallDetail id={open} caps={caps} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-3">
      <SyncBar orgId={orgId} caps={caps} />
      <Filters f={f} set={(x) => { setF(x); setPage(0); }} caps={caps} />
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={arabicError(q.error)} /> : !q.data?.rows.length ? <EmptyState title={tl("لا توجد مكالمات")} hint={tl("لا توجد مكالمات ضمن نطاقك والفلاتر المحددة.")} /> : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground"><tr>{[tl("الاتجاه"), tl("الوقت"), tl("الرقم"), tl("المتصل"), tl("الفرع"), tl("الموظف"), tl("المدة"), tl("الحالة"), tl("التذاكر"), ""].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{q.data.rows.map((r) => (
              <tr key={r.id} className="cursor-pointer border-t hover:bg-muted/30" onClick={() => setOpen(r.id)}>
                <td className="p-2"><Dir r={r} /></td><td className="p-2 whitespace-nowrap">{fmt(r.started_at)}</td><td className="p-2" dir="ltr">{r.other_number ?? "—"}</td>
                <td className="p-2">{r.contact ?? (r.match_count > 1 ? <Pill tone="warn">{tl("تطابقات متعددة")}</Pill> : r.match_count === 1 ? tl("مطابق") : tl("غير معروف"))}</td>
                <td className="p-2">{r.school ?? <Pill tone="warn">{tl("للمراجعة")}</Pill>}</td><td className="p-2">{r.agent ?? "—"}</td><td className="p-2">{dur(r.duration)}</td>
                <td className="p-2">{STATE[r.state] ?? r.state}</td><td className="p-2">{r.tickets || "—"}{r.open_followups ? <span className="ms-1"><Pill tone="warn">{tl("متابعة")}</Pill></span> : null}</td>
                <td className="p-2 text-primary">{tl("فتح")}</td>
              </tr>))}</tbody>
          </table>
          <div className="flex items-center justify-between border-t p-2 text-sm">
            <span>{tr("{n} مكالمة", { n: q.data.total })}</span>
            <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{tl("السابق")}</Button><Button size="sm" variant="outline" disabled={(page + 1) * 25 >= q.data.total} onClick={() => setPage(page + 1)}>{tl("التالي")}</Button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function CallDetail({ id, caps, onBack }: { id: string; caps: MqCaps; onBack: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mq", "call", id], queryFn: () => rpc("mq_call_get", { _id: id }) });
  const [audio, setAudio] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["mq"] });
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); refresh(); } catch (e) { toast.error(arabicError(e)); } finally { setBusy(false); } };
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const c = q.data as Row;
  const rec = async (mode: "listen" | "download") => {
    try {
      const t = await rpc("mq_rec_ticket", { _call: id, _mode: mode });
      const url = `/api/public/maqsam/recording?t=${t}`;
      if (mode === "listen") setAudio(url); else window.location.assign(url);
    } catch (e) { toast.error(arabicError(e)); }
  };
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><ArrowRight className="size-4 ltr:rotate-180" /> {tl("رجوع إلى المكالمات")}</Button>
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <div><div className="text-xs text-muted-foreground">{tl("الاتجاه")}</div><Dir r={c} /></div>
        <div><div className="text-xs text-muted-foreground">{tl("الرقم")}</div><div dir="ltr" className="text-end sm:text-start">{c.other_number ?? "—"}</div></div>
        <div><div className="text-xs text-muted-foreground">{tl("الوقت والمدة")}</div>{fmt(c.started_at)} — {dur(c.duration)}</div>
        <div><div className="text-xs text-muted-foreground">{tl("الحالة")}</div>{STATE[c.state] ?? c.state}</div>
        <div><div className="text-xs text-muted-foreground">{tl("الموظف")}</div>{c.agent ?? tl("غير مربوط بمستخدم في ركاز")}</div>
        <div><div className="text-xs text-muted-foreground">{tl("رقم الخدمة")}</div><span dir="ltr">{c.service_number ?? "—"}</span></div>
      </div>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{tl("الفرع")}</h3>
        {c.can.set_school ? (
          <select aria-label={tl("فرع المكالمة")} className={selectCls()} disabled={busy} value={c.school_id ?? ""} onChange={(e) => e.target.value && act(() => rpc("mq_call_set_school", { _id: id, _school: e.target.value }), tl("تم تحديد الفرع"))}>
            <option value="">{tl("— لم يُحدَّد (للمراجعة) —")}</option>{caps.link_schools?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        ) : <p className="text-sm">{c.school ?? tl("لم يُحدَّد")}</p>}
        <p className="text-xs text-muted-foreground">{tl("يُحدَّد الفرع من رقم الخدمة، أو يختاره المخوَّل هنا — لا من المدرسة المفتوحة حاليًا.")}</p>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{tl("المتصل")}</h3>
        {c.matches.length === 0 && <p className="text-sm text-muted-foreground">{tl("لا يوجد تطابق لهذا الرقم داخل المجموعة.")}</p>}
        {c.matches.length > 1 && !c.contact_kind && <p className="text-sm text-accent-foreground">{tl("تطابقات متعددة — اختر الصحيح، لا يُربط تلقائيًا.")}</p>}
        <ul className="space-y-2">{c.matches.map((m: Row) => (
          <li key={m.kind + m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
            <div><b>{m.name}</b> <Pill>{m.kind === "guardian" ? tl("ولي أمر") : m.kind === "employee" ? tl("موظف") : tl("جهة اتصال")}</Pill> {m.school && <span className="text-muted-foreground">— {m.school}</span>}
              {m.children?.length ? <div className="text-xs text-muted-foreground">{tl("الأبناء:")} {m.children.map((k: Row) => `${k.name} (${k.school})`).join(tl("، "))}</div> : null}</div>
            {c.can.link && (c.contact_kind === m.kind && c.contact_id === m.id ? <Pill tone="ok">{tl("المتصل المعتمد")}</Pill> : <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => rpc("mq_call_set_contact", { _id: id, _kind: m.kind, _cid: m.id }), tl("تم اعتماد المتصل"))}>{tl("اعتماد")}</Button>)}
          </li>))}</ul>
        {c.can.link && c.phone_norm && <SaveContact id={id} onDone={refresh} />}
      </section>

      {(c.can.listen || c.can.download) && (
        <section className="space-y-2 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">{tl("التسجيل")}</h3>
          <div className="flex flex-wrap gap-2">
            {c.can.listen && <Button size="sm" variant="outline" onClick={() => rec("listen")}><Play className="size-4" /> {tl("استماع")}</Button>}
            {c.can.download && <Button size="sm" variant="outline" onClick={() => rec("download")}><Download className="size-4" /> {tl("تنزيل")}</Button>}
          </div>
          {audio && <audio controls autoPlay src={audio} className="w-full" onError={() => toast.error(tl("التسجيل غير متاح لهذه المكالمة"))} />}
          <p className="text-xs text-muted-foreground">{tl("يُسجَّل كل استماع وتنزيل. الرابط مؤقت وخاص بك.")}</p>
        </section>
      )}

      <CallTickets c={c} id={id} busy={busy} act={act} />
      <CallFollowups c={c} id={id} act={act} />
    </div>
  );
}

function SaveContact({ id, onDone }: { id: string; onDone: () => void }) {
  const [name, setName] = useState(""); const [note, setNote] = useState(""); const [open, setOpen] = useState(false);
  if (!open) return <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{tl("تسجيل المتصل كجهة اتصال")}</Button>;
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <Input placeholder={tl("اسم المتصل")} value={name} onChange={(e) => setName(e.target.value)} />
      <Input placeholder={tl("ملاحظة (اختياري)")} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button size="sm" onClick={async () => { try { await rpc("mq_contact_save", { _id: id, _name: name, _note: note }); toast.success(tl("تم حفظ جهة الاتصال (دون إنشاء حساب دخول)")); setOpen(false); onDone(); } catch (e) { toast.error(arabicError(e)); } }}>{tl("حفظ")}</Button>
    </div>
  );
}

function CallTickets({ c, id, busy, act }: { c: Row; id: string; busy: boolean; act: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [mode, setMode] = useState<"" | "new" | "link">("");
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [prio, setPrio] = useState("normal"); const [s, setS] = useState("");
  const key = useRef(crypto.randomUUID());
  const found = useQuery({ queryKey: ["mq", "tsearch", id, s], enabled: mode === "link", queryFn: () => rpc("mq_ticket_search", { _id: id, _q: s }) as Promise<Row[]> });
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{tl("التذاكر المرتبطة")}</h3>
      {c.tickets.length ? <ul className="space-y-1 text-sm">{c.tickets.map((t: Row) => <li key={t.id}><a className="text-primary underline" href={`/app/support?t=${t.id}`}>{t.ref}</a> — {t.title}</li>)}</ul> : <p className="text-sm text-muted-foreground">{tl("لا توجد تذكرة مرتبطة.")}</p>}
      <p className="text-xs text-muted-foreground">{tl("انتهاء المكالمة لا يغيّر حالة التذكرة.")}</p>
      {c.can.link && <PendingForCall callId={id} onLinked={() => act(async () => null, tl("تم"))} />}
      {c.can.link && (
        <>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setMode(mode === "new" ? "" : "new")}><Ticket className="size-4" /> {tl("تذكرة جديدة من المكالمة")}</Button><Button size="sm" variant="outline" onClick={() => setMode(mode === "link" ? "" : "link")}>{tl("ربط بتذكرة قائمة")}</Button></div>
          {mode === "new" && (
            <div className="space-y-2">
              {!c.school_id && <p className="text-sm text-destructive">{tl("حدّد فرع المكالمة أولًا.")}</p>}
              <Input placeholder={tl("عنوان التذكرة")} value={title} onChange={(e) => setTitle(e.target.value)} />
              <Textarea placeholder={tl("التفاصيل")} value={body} onChange={(e) => setBody(e.target.value)} />
              <select aria-label={tl("الأولوية")} className={selectCls()} value={prio} onChange={(e) => setPrio(e.target.value)}><option value="low">{tl("منخفضة")}</option><option value="normal">{tl("عادية")}</option><option value="high">{tl("عالية")}</option><option value="urgent">{tl("عاجلة")}</option></select>
              <Button size="sm" disabled={busy || !c.school_id || title.trim().length < 3} onClick={() => act(() => rpc("mq_call_open_ticket", { _id: id, _title: title.trim(), _body: body.trim() || title.trim(), _priority: prio, _client_key: key.current }), tl("أُنشئت التذكرة وربطت بالمكالمة")).then(() => setMode(""))}>{tl("إنشاء التذكرة")}</Button>
            </div>)}
          {mode === "link" && (
            <div className="space-y-2">
              <Input placeholder={tl("ابحث برقم التذكرة أو عنوانها")} value={s} onChange={(e) => setS(e.target.value)} />
              <ul className="space-y-1 text-sm">{(found.data ?? []).map((t) => <li key={t.id} className="flex items-center justify-between gap-2 rounded border p-2"><span>{t.ref} — {t.title} {t.school && <span className="text-muted-foreground">({t.school})</span>}</span><Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => rpc("mq_call_link_ticket", { _id: id, _ticket: t.id }), tl("تم الربط"))}>{tl("ربط")}</Button></li>)}</ul>
            </div>)}
        </>
      )}
    </section>
  );
}

function CallFollowups({ c, id, act }: { c: Row; id: string; act: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [outcome, setOutcome] = useState(OUTCOMES[1]!); const [note, setNote] = useState(""); const [due, setDue] = useState(""); const [who, setWho] = useState("");
  const staff = useQuery({ queryKey: ["mq", "staff", c.school_id], enabled: c.can.link && !!c.school_id, queryFn: async () => {
    const { data } = await db.rpc("support_route_candidates", { _school: c.school_id, _dept: null }); return (data ?? []) as Row[]; } });
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{tl("نتيجة الاتصال والمتابعة")}</h3>
      <ul className="space-y-1 text-sm">{c.followups.map((f: Row) => (
        <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
          <span><b>{tl(f.outcome)}</b>{f.note ? ` — ${f.note}` : ""} <span className="text-muted-foreground">({f.by}{tl("،")} {fmt(f.created_at)}{f.due_at ? tr(" — موعد: {d}", { d: fmt(f.due_at) }) : ""}{f.assignee ? tr(" — المسؤول: {n}", { n: f.assignee }) : ""})</span></span>
          {f.done_at ? <Pill tone="ok">{tl("منجزة")}</Pill> : f.due_at || f.assignee ? <Button size="sm" variant="outline" onClick={() => act(() => rpc("mq_followup_done", { _id: f.id }), tl("تم إنجاز المتابعة"))}>{tl("إنجاز")}</Button> : null}
        </li>))}</ul>
      {c.can.link && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div><Label>{tl("النتيجة")}</Label><select className={selectCls()} value={outcome} onChange={(e) => setOutcome(e.target.value)}>{OUTCOMES.map((o) => <option key={o} value={o}>{tl(o)}</option>)}</select></div>
          <div><Label>{tl("موعد المتابعة (اختياري)")}</Label><Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          <div><Label>{tl("المسؤول عن المتابعة")}</Label><select className={selectCls()} value={who} onChange={(e) => setWho(e.target.value)}><option value="">{tl("— بلا مسؤول —")}</option>{(staff.data ?? []).map((p) => <option key={p.user_id ?? p.id} value={p.user_id ?? p.id}>{p.full_name ?? p.name}</option>)}</select></div>
          <div><Label>{tl("ملاحظات")}</Label><Input value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button size="sm" onClick={() => act(() => rpc("mq_followup_add", { _call: id, _outcome: outcome, _note: note, _due: due ? new Date(due).toISOString() : null, _assignee: who || null }), tl("تم تسجيل النتيجة")).then(() => { setNote(""); setDue(""); })}>{tl("حفظ النتيجة")}</Button>
        </div>)}
    </section>
  );
}

export function FollowupsPanel({ orgId, onOpenCalls }: { orgId: string; onOpenCalls: () => void }) {
  const [status, setStatus] = useState("open"); const [mine, setMine] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mq", "fu", orgId, status, mine], queryFn: () => rpc("mq_followups_list", { _org: orgId, _school: null, _status: status, _mine: mine }) as Promise<Row[]> });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select aria-label={tl("الحالة")} className={selectCls("w-auto")} value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">{tl("مفتوحة")}</option><option value="overdue">{tl("متأخرة")}</option><option value="done">{tl("منجزة")}</option><option value="all">{tl("الكل")}</option></select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> {tl("المسندة إليّ فقط")}</label>
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={arabicError(q.error)} /> : !q.data?.length ? <EmptyState title={tl("لا توجد متابعات")} hint={tl("تظهر هنا متابعات المكالمات ضمن نطاقك.")} /> : (
        <ul className="space-y-2">{q.data.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm">
            <div><b>{tl(f.outcome)}</b> — <span dir="ltr">{f.number}</span>{f.contact ? ` (${f.contact})` : ""} <span className="text-muted-foreground">{f.school ?? tl("بلا فرع")} · {f.assignee ?? tl("بلا مسؤول")} · {f.due_at ? fmt(f.due_at) : tl("بلا موعد")}</span>{f.note && <div className="text-muted-foreground">{f.note}</div>}</div>
            <div className="flex items-center gap-2">{f.overdue && <Pill tone="bad">{tl("متأخرة")}</Pill>}{f.done_at ? <Pill tone="ok">{tl("منجزة")}</Pill> :
              <Button size="sm" variant="outline" onClick={async () => { try { await rpc("mq_followup_done", { _id: f.id }); qc.invalidateQueries({ queryKey: ["mq"] }); } catch (e) { toast.error(arabicError(e)); } }}>{tl("إنجاز")}</Button>}</div>
          </li>))}</ul>)}
      <Button variant="ghost" size="sm" onClick={onOpenCalls}>{tl("فتح المكالمات")}</Button>
    </div>
  );
}

export function ReportsPanel({ orgId, caps }: { orgId: string; caps: MqCaps }) {
  const [f, setF] = useState<F>(F0);
  const [drill, setDrill] = useState<Partial<F> | null>(null);
  const q = useQuery({ queryKey: ["mq", "rep", orgId, f.school, f.agent, f.from, f.to], queryFn: () => rpc("mq_report", { _org: orgId, _school: f.school || null, _agent: f.agent || null, _from: f.from || null, _to: f.to || null }) as Promise<Row> });
  if (drill) return <div className="space-y-2"><Button variant="ghost" size="sm" onClick={() => setDrill(null)}><ArrowRight className="size-4 ltr:rotate-180" /> {tl("رجوع للتقرير")}</Button><CallsPanel orgId={orgId} caps={caps} initial={drill} /></div>;
  const r = q.data;
  const base = { school: f.school, agent: f.agent, from: f.from, to: f.to };
  const exp = async () => {
    if (!r) return;
    const rows = [...r.by_school.map((x: Row) => [tl("فرع"), x.name, x.total, x.inbound, x.outbound, x.missed, dur(x.duration ?? 0)]), ...r.by_agent.map((x: Row) => [tl("موظف"), x.name, x.total, x.inbound, x.outbound, x.missed, dur(x.duration ?? 0)])];
    try { await rpc("mq_export_log", { _org: orgId, _what: "calls_report", _rows: rows.length }); exportXlsx({ title: tl("تقرير الاتصال"), filters: [f.from && tr("من {d}", { d: f.from }), f.to && tr("إلى {d}", { d: f.to })].filter(Boolean) as string[] }, [tl("النوع"), tl("الاسم"), tl("الإجمالي"), tl("واردة"), tl("صادرة"), tl("فائتة"), tl("المدة")], rows); }
    catch (e) { toast.error(arabicError(e)); }
  };
  const Card = ({ label, v, d }: { label: string; v: number | string; d?: Partial<F> }) => (
    <button disabled={!d} onClick={() => d && setDrill({ ...base, ...d })} className="rounded-xl border bg-card p-3 text-start hover:bg-muted/30 disabled:cursor-default"><div className="text-xs text-muted-foreground">{label}</div><div className="text-2xl font-bold">{v}</div></button>);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-5">
        <select aria-label={tl("الفرع")} className={selectCls()} value={f.school} onChange={(e) => setF({ ...f, school: e.target.value })}><option value="">{tl("كل الفروع")}</option>{caps.schools?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label={tl("الموظف")} className={selectCls()} value={f.agent} onChange={(e) => setF({ ...f, agent: e.target.value })}><option value="">{tl("كل الموظفين")}</option>{caps.agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <Input aria-label={tl("من")} type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <Input aria-label={tl("إلى")} type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <Button variant="outline" onClick={exp} disabled={!r}><Download className="size-4" /> {tl("تصدير Excel")}</Button>
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={arabicError(q.error)} /> : r && (
        <>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Card label={tl("الإجمالي")} v={r.total} d={{}} /><Card label={tl("واردة")} v={r.inbound} d={{ dir: "inbound" }} /><Card label={tl("صادرة")} v={r.outbound} d={{ dir: "outbound" }} />
            <Card label={tl("فائتة")} v={r.missed} d={{ kind: "missed" }} /><Card label={tl("إجمالي المدة")} v={dur(r.duration)} /><Card label={tl("متابعات مفتوحة / منجزة")} v={`${r.followups_open} / ${r.followups_done}`} />
          </div>
          {(["by_school", "by_agent"] as const).map((k) => (
            <div key={k} className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm"><thead className="bg-muted/50"><tr>{[k === "by_school" ? tl("الفرع") : tl("الموظف"), tl("الإجمالي"), tl("واردة"), tl("صادرة"), tl("فائتة"), tl("المدة")].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
                <tbody>{r[k].map((x: Row) => <tr key={x.id ?? "none"} className="border-t"><td className="p-2">{x.name}</td><td className="p-2">{x.total}</td><td className="p-2">{x.inbound}</td><td className="p-2">{x.outbound}</td><td className="p-2">{x.missed}</td><td className="p-2">{dur(x.duration ?? 0)}</td></tr>)}</tbody></table>
            </div>))}
        </>
      )}
    </div>
  );
}

export function MqSettingsPanel({ orgId }: { orgId: string }) {
  const info = useQuery({ queryKey: ["mq", "link", orgId], queryFn: () => rpc("mq_link_info", { _org: orgId }) as Promise<Row> });
  return (
    <div className="space-y-4">
      {info.isLoading ? <LoadingState /> : info.error ? <ErrorState message={arabicError(info.error)} /> : <LinkCard orgId={orgId} info={info.data} />}
      {info.data?.linked && <MqLinkedSettings orgId={orgId} />}
    </div>
  );
}

function LinkCard({ orgId, info }: { orgId: string; info: Row }) {
  const qc = useQueryClient();
  const test = useServerFn(mqTest); const save = useServerFn(mqSaveCreds);
  const [base, setBase] = useState<string>(info.base_url ? `https://${info.base_url}` : "https://mq.maqsam.com");
  const [keyId, setKeyId] = useState(""); const [secret, setSecret] = useState("");
  const [dialer, setDialer] = useState<string>(info.dialer_url ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["mq"] }); qc.invalidateQueries({ queryKey: ["mq-caps", orgId] }); };
  const doTest = async () => {
    setBusy(true); setResult(null);
    try { const r = await test({ data: { orgId, base, keyId, secret } }); setResult(r.ok ? { ok: true, text: `${tr("الاتصال ناجح ({n} موظف في الحساب)", { n: r.agents })}${"unsaved" in r && r.unsaved ? tl(" — لم يُحفظ بعد") : ""}` } : { ok: false, text: r.error ?? tl("فشل الاتصال") }); }
    catch (e) { setResult({ ok: false, text: arabicError(e) }); } finally { setBusy(false); refresh(); }
  };
  const doSave = async () => {
    setBusy(true); setResult(null);
    try { const r = await save({ data: { orgId, base, keyId, secret } }); if (r.ok) { setKeyId(""); setSecret(""); setResult({ ok: true, text: tl("تم حفظ الربط بعد نجاح الاختبار") }); toast.success(tl("تم حفظ الربط")); } else setResult({ ok: false, text: r.error ?? tl("تعذّر الحفظ") }); }
    catch (e) { setResult({ ok: false, text: arabicError(e) }); } finally { setBusy(false); refresh(); }
  };
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h3 className="font-semibold">{tl("ربط حساب Maqsam")}</h3>
      <p className="text-muted-foreground">
        {info.has_creds ? <>{tl("الربط محفوظ مشفّرًا في الخادم (المفتاح المنتهي بـ")} <span dir="ltr">{info.key_hint}</span>{tl("، حُدّث")} {fmt(info.creds_updated_at)}{tl("). أدخل بيانات جديدة لاستبداله؛ يبقى الربط الحالي حتى تنجح البيانات الجديدة.")}</>
          : info.linked ? tl("الحساب مربوط حاليًا بمفاتيح الإعداد الأولي. احفظ الربط هنا لتصبح بيانات المؤسسة مشفّرة ومستقلة.") : tl("لا يوجد ربط بعد.")}
      </p>
      <p>{tl("آخر اتصال ناجح:")} <b>{info.last_ok_at ? fmt(info.last_ok_at) : "—"}</b>{info.last_test_ok === false ? <span className="text-destructive"> {tl("— فشل آخر اختبار")}</span> : null}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="mq-base">{tl("الرابط الأساسي لواجهة API")}</Label><Input id="mq-base" dir="ltr" placeholder="https://mq.maqsam.com" value={base} onChange={(e) => setBase(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="mq-key">{tl("رقم مفتاح التعريف / Access Key ID")}</Label><Input id="mq-key" dir="ltr" autoComplete="off" placeholder={info.has_creds ? tl("محفوظ — اتركه فارغًا للإبقاء") : ""} value={keyId} onChange={(e) => setKeyId(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="mq-secret">{tl("كلمة مرور مفتاح الربط / Access Key Secret")}</Label><Input id="mq-secret" dir="ltr" type="password" autoComplete="new-password" placeholder={info.has_creds ? "••••••••" : ""} value={secret} onChange={(e) => setSecret(e.target.value)} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={doTest}>{tl("اختبار الاتصال")}</Button>
        <Button size="sm" disabled={busy || !keyId || !secret} onClick={doSave}>{tl("حفظ الربط")}</Button>
        {result && <Pill tone={result.ok ? "ok" : "bad"}>{result.text}</Pill>}
      </div>
      <p className="text-xs text-muted-foreground">{tl("الاختبار طلب قراءة فقط (قائمة الموظفين) ولا يُجري أي مكالمة. بدون بيانات جديدة يُختبر الربط المحفوظ.")}</p>
      {info.linked && (
        <div className="space-y-1 border-t pt-3">
          <Label htmlFor="mq-dialer">{tl("عنوان لوحة المكالمات للمؤسسة")}</Label>
          <div className="flex gap-2"><Input id="mq-dialer" dir="ltr" value={dialer} onChange={(e) => setDialer(e.target.value)} />
            <Button size="sm" variant="outline" onClick={async () => { try { await rpc("mq_set_dialer", { _org: orgId, _url: dialer.trim() }); toast.success(tl("تم الحفظ")); refresh(); } catch (e) { toast.error(arabicError(e)); } }}>{tl("حفظ")}</Button></div>
        </div>
      )}
    </section>
  );
}

function MqLinkedSettings({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const sync = useServerFn(mqSync);
  const preparation = useServerFn(mqPreparation);
  const setup = useQuery({ queryKey: ["mq", "preparation", orgId], queryFn: () => preparation() });
  const q = useQuery({ queryKey: ["mq", "settings", orgId], queryFn: () => rpc("mq_settings", { _org: orgId }) as Promise<Row> });
  const [mic, setMic] = useState<string>("");
  const [number, setNumber] = useState("");
  const [numberSchool, setNumberSchool] = useState("");
  const [numberBusy, setNumberBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(arabicError(e)); } finally { qc.invalidateQueries({ queryKey: ["mq"] }); qc.invalidateQueries({ queryKey: ["mq-caps", orgId] }); } };
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const s = q.data;
  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h3 className="font-semibold">{tl("المزامنة")}</h3>
        <p>{tl("آخر مزامنة:")} {s.last_sync_at ? `${fmt(s.last_sync_at)} ${tr("({n} سجل)", { n: s.last_sync_count ?? 0 })}` : tl("لم تتم")}{s.last_sync_ok === false ? ` ${tr("— فشلت آخر محاولة: {e}", { e: s.last_sync_error ?? "" })}` : ""}</p>
        <p>{tl("مكالمات بانتظار المراجعة (فرع غير محدد أو تطابقات متعددة):")} <b>{s.review}</b></p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => run(() => sync({ data: { orgId, force: true } }), tl("تمت المزامنة"))}><RefreshCw className="size-4" /> {tl("مزامنة الآن")}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{setup.data?.manualNumbers ? tl("تُحفظ المكالمات الجديدة منذ بدء الربط فقط؛ لا يُستورد تاريخ الحساب تلقائيًا. تكرار السجل لا يضيف مكالمة.") : tl("تتم المزامنة تلقائيًا عند فتح شاشة المكالمات (مرة كل دقيقة على الأكثر) مع تداخل زمني لاستدراك أي انقطاع؛ تكرار السجل لا يضيف مكالمة.")}</p>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h3 className="font-semibold">{tl("موظفو Maqsam ↔ مستخدمو ركاز")}</h3>
        {!s.agents.length && <p className="text-muted-foreground">{tl("لا يوجد موظفون بعد — شغّل المزامنة.")}</p>}
        {s.agents.map((a: Row) => (
          <div key={a.identifier} className="grid items-center gap-2 sm:grid-cols-3">
            <span>{a.name} {a.active === false && <Pill>{tl("غير نشط")}</Pill>}</span><span className="text-muted-foreground" dir="ltr">{a.email}</span>
            <select aria-label={tr("ربط {n}", { n: a.name })} className={selectCls()} value={a.user_id ?? ""} onChange={(e) => run(() => rpc("mq_agent_map", { _org: orgId, _identifier: a.identifier, _user: e.target.value || null }), tl("تم الربط"))}>
              <option value="">{tl("— غير مربوط —")}</option>{s.staff.map((p: Row) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>))}
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h3 className="font-semibold">{tl("أرقام الخدمة ↔ الفروع")}</h3>
        {setup.data?.manualNumbers && <form className="grid gap-2 sm:grid-cols-3" onSubmit={async (e) => {
          e.preventDefault(); setNumberBusy(true);
          try { await rpc("mq_number_register", { _org: orgId, _number: number.trim(), _school: numberSchool || null, _label: null }); setNumber(""); toast.success(tl("حُفظ رقم الخدمة دون إجراء مكالمة")); qc.invalidateQueries({ queryKey: ["mq"] }); }
          catch (error) { toast.error(arabicError(error)); } finally { setNumberBusy(false); }
        }}>
          <Input aria-label={tl("رقم الخدمة الدولي")} dir="ltr" value={number} onChange={(e) => setNumber(e.target.value)} placeholder={tl("رقم الخدمة الدولي المملوك للمؤسسة")} required maxLength={16} />
          <select aria-label={tl("فرع رقم الخدمة الجديد")} className={selectCls()} value={numberSchool} onChange={(e) => setNumberSchool(e.target.value)}><option value="">{tl("رقم مشترك — بلا فرع")}</option>{s.schools.map((x: Row) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <Button size="sm" disabled={numberBusy || !number.trim()} type="submit">{tl("إضافة رقم خدمة")}</Button>
          <p className="text-xs text-muted-foreground sm:col-span-3">{tl("أضف الرقم الفعلي من حساب مقسم. هذه الخطوة تسجله في ركاز فقط ولا تشتري رقمًا أو تغيّر توجيه المكالمات.")}</p>
        </form>}
        {!s.numbers.length && <p className="text-muted-foreground">{tl("تظهر الأرقام بعد أول مزامنة.")}</p>}
        {s.numbers.map((n: Row) => (
          <div key={n.number} className="grid items-center gap-2 sm:grid-cols-3">
            <span dir="ltr" className="text-end sm:text-start">{n.number}</span><span className="text-muted-foreground">{tr("{n} مكالمة", { n: n.calls })}</span>
            <select aria-label={tr("فرع {n}", { n: n.number })} className={selectCls()} value={n.school_id ?? ""} onChange={(e) => run(() => rpc("mq_number_map", { _org: orgId, _number: n.number, _school: e.target.value || null, _label: null }), tl("تم الحفظ"))}>
              <option value="">{tl("— بلا فرع (للمراجعة) —")}</option>{s.schools.map((x: Row) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>))}
        <p className="text-xs text-muted-foreground">{tl("رقم مشترك بين أكثر من فرع: اتركه بلا فرع ليحدد المخوَّل الفرع لكل مكالمة.")}</p>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h3 className="font-semibold">{tl("فحص الميكروفون")}</h3>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={async () => { try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); setMic("مُنح الميكروفون لركاز"); } catch { setMic("رُفض الميكروفون أو غير متاح"); } }}>{tl("فحص الميكروفون")}</Button>
          {mic && <Pill tone={mic.startsWith("مُنح") ? "ok" : "bad"}>{tl(mic)}</Pill>}
        </div>
      </section>
    </div>
  );
}

// Live call panel: the Maqsam dialer stays mounted on the right while the ticket form edits/saves in a side column.
// The service number is shared by all branches → the agent picks the branch; the call id is linked when already synced, else «بانتظار ربط المكالمة».
const DIALER = "https://portal.mq.maqsam.com/phone/dialer";
let dialerWin: Window | null = null;
/** Opens (or focuses) the one Maqsam dialer window; returns false when the browser blocked it. */
export function openDialer(url?: string | null): boolean {
  if (dialerWin && !dialerWin.closed) { dialerWin.focus(); return true; }
  const w = 380, h = 720, left = Math.max(0, window.screenX + window.outerWidth - w - 40), top = Math.max(0, window.screenY + 80);
  // named target → the browser reuses the same window even after a page reload; no reload when it already exists
  dialerWin = window.open(url || DIALER, "rikaz-maqsam-dialer", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  return !!dialerWin;
}

export function LivePanel({ orgId, caps, assignable }: { orgId: string; caps: MqCaps; assignable: { id: string; name: string }[] }) {
  const [side, setSide] = useState<"" | "new" | "link">("");
  const [blocked, setBlocked] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => { const ok = openDialer(caps.dialer_url); setBlocked(!ok); setOpen(ok); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setOpen(!!dialerWin && !dialerWin.closed), 2000); return () => clearInterval(t); }, []);
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 font-semibold">{tl("لوحة الاتصال (Maqsam)")}</h3>
          {caps.link && <><Button size="sm" variant={side === "new" ? "default" : "outline"} onClick={() => setSide(side === "new" ? "" : "new")}><Ticket className="size-4" /> {tl("إنشاء تذكرة")}</Button>
            <Button size="sm" variant={side === "link" ? "default" : "outline"} onClick={() => setSide(side === "link" ? "" : "link")}>{tl("ربط بتذكرة قائمة")}</Button></>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill tone={open ? "ok" : "bad"}>{open ? tl("لوحة Maqsam مفتوحة في نافذة مستقلة") : tl("لوحة Maqsam غير مفتوحة")}</Pill>
          <Button size="sm" variant={blocked || !open ? "default" : "outline"} onClick={() => { const ok = openDialer(caps.dialer_url); setBlocked(!ok); setOpen(ok); }}>{tl("فتح لوحة Maqsam في نافذة مستقلة")}</Button>
        </div>
        {blocked && <p className="text-sm text-destructive">{tl("منع المتصفح فتح النافذة تلقائيًا — اضغط الزر أعلاه، أو اسمح بالنوافذ المنبثقة لركاز.")}</p>}
        <p className="text-xs text-muted-foreground">{tl("تبقى نافذة Maqsam مفتوحة ولا يُعاد تحميلها أثناء فتح نموذج التذكرة أو حفظه. اختر الفرع حسب موضوع المكالمة؛ إن لم يظهر سجل المكالمة بعد تُحفظ التذكرة «بانتظار ربط المكالمة».")}</p>
      </section>
      {side && <aside aria-label={tl("نموذج التذكرة")} className="rounded-xl border bg-card p-3">{side === "new" ? <LiveNew orgId={orgId} caps={caps} assignable={assignable} onClose={() => setSide("")} /> : <LiveLink orgId={orgId} onClose={() => setSide("")} />}</aside>}
    </div>
  );
}

function useRecent(orgId: string) {
  return useQuery({ queryKey: ["mq", "recent", orgId], refetchInterval: 30_000, queryFn: () => rpc("mq_recent_calls", { _org: orgId, _minutes: 120 }) as Promise<Row[]> });
}

function LiveNew({ orgId, caps, assignable, onClose }: { orgId: string; caps: MqCaps; assignable: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const schools = caps.link_schools ?? [];
  const [school, setSchool] = useState(schools.length === 1 ? schools[0]!.id : "");
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [prio, setPrio] = useState("normal"); const [cat, setCat] = useState("");
  const [who, setWho] = useState<Assignee | null>(null); const [call, setCall] = useState(""); const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<{ ticket: string; pending: boolean } | null>(null);
  const key = useRef(crypto.randomUUID());
  const cats = useCategories("school", orgId);
  const recent = useRecent(orgId);
  async function save() {
    if (!school) return void toast.error(tl("اختر الفرع حسب موضوع المكالمة"));
    setBusy(true);
    try {
      const r = (await rpc("mq_live_ticket", { _org: orgId, _school: school, _title: title.trim(), _body: body.trim(), _priority: prio, _category: cat || null, _assignee: who?.user_id ?? null, _call: call || null, _phone: phone || null, _client_key: key.current })) as { ticket: string; pending: boolean };
      setDone(r); qc.invalidateQueries({ queryKey: ["mq"] });
      toast.success(r.pending ? tl("حُفظت التذكرة — بانتظار ربط المكالمة") : tl("حُفظت التذكرة وربطت بالمكالمة"));
    } catch (e) { toast.error(arabicError(e)); } finally { setBusy(false); }
  }
  if (done) return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold">{tl("حُفظت التذكرة")}</p>
      {done.pending ? <Pill tone="warn">{tl("بانتظار ربط المكالمة")}</Pill> : <Pill tone="ok">{tl("مرتبطة بالمكالمة")}</Pill>}
      {done.pending && <p className="text-xs text-muted-foreground">{tl("بعد مزامنة المكالمة، اربطها من سجل المكالمات.")}</p>}
      <div className="flex gap-2"><a className="text-primary underline" href={`/app/support?t=${done.ticket}`} target="_blank" rel="noreferrer">{tl("فتح التذكرة")}</a>
        <Button size="sm" variant="outline" onClick={onClose}>{tl("إغلاق")}</Button></div>
    </div>
  );
  return (
    <div className="space-y-3">
      <p className="font-semibold">{tl("تذكرة من المكالمة")}</p>
      <div className="space-y-1"><Label htmlFor="lv-school">{tl("الفرع (حسب موضوع المكالمة)")}</Label>
        <select id="lv-school" className={selectCls()} value={school} onChange={(e) => { setSchool(e.target.value); if (who) toast.message(tl("أُزيل الموظف المختار؛ اختره من الفرع الجديد")); setWho(null); }}><option value="">{tl("اختر")}</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="lv-title">{tl("العنوان")}</Label><Input id="lv-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="lv-body">{tl("الوصف")}</Label><Textarea id="lv-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="lv-cat">{tl("التصنيف")}</Label><select id="lv-cat" className={selectCls()} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{tl("بدون")}</option>{(cats.data ?? []).filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="lv-prio">{tl("الأولوية")}</Label><select id="lv-prio" className={selectCls()} value={prio} onChange={(e) => setPrio(e.target.value)}>{Object.entries(PRIO).map(([k, v]) => <option key={k} value={k}>{tl(v)}</option>)}</select></div>
      </div>
      <AssigneePicker id="lv-who" school={school} canAssign={assignable.some((b) => b.id === school)} who={who} onWho={setWho} />
      <div className="space-y-1"><Label htmlFor="lv-call">{tl("المكالمة")}</Label>
        <select id="lv-call" className={selectCls()} value={call} onChange={(e) => setCall(e.target.value)}>
          <option value="">{tl("لم تظهر بعد (بانتظار ربط المكالمة)")}</option>
          {(recent.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.other_number} · {fmt(c.started_at)}{c.contact_label ? ` · ${c.contact_label}` : ""}</option>)}
        </select></div>
      {!call && <div className="space-y-1"><Label htmlFor="lv-phone">{tl("رقم المتصل (يساعد على الربط لاحقًا)")}</Label><Input id="lv-phone" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>}
      <div className="flex gap-2"><Button disabled={busy || !school || title.trim().length < 3 || body.trim().length < 5} onClick={save}>{tl("حفظ التذكرة")}</Button><Button variant="outline" onClick={onClose}>{tl("إلغاء")}</Button></div>
    </div>
  );
}

function LiveLink({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const recent = useRecent(orgId);
  const [call, setCall] = useState(""); const [s, setS] = useState(""); const [busy, setBusy] = useState(false);
  const found = useQuery({ queryKey: ["mq", "tsearch", call, s], enabled: !!call, queryFn: () => rpc("mq_ticket_search", { _id: call, _q: s }) as Promise<Row[]> });
  return (
    <div className="space-y-3">
      <p className="font-semibold">{tl("ربط المكالمة بتذكرة قائمة")}</p>
      <select aria-label={tl("المكالمة")} className={selectCls()} value={call} onChange={(e) => setCall(e.target.value)}><option value="">{tl("اختر المكالمة")}</option>{(recent.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.other_number} · {fmt(c.started_at)}</option>)}</select>
      {!call && <p className="text-xs text-muted-foreground">{tl("إذا لم تظهر المكالمة بعد، أنشئ التذكرة الآن واربطها لاحقًا من سجل المكالمات.")}</p>}
      {call && <><Input placeholder={tl("ابحث برقم التذكرة أو عنوانها")} value={s} onChange={(e) => setS(e.target.value)} />
        <ul className="space-y-1 text-sm">{(found.data ?? []).map((t) => <li key={t.id} className="flex items-center justify-between gap-2 rounded border p-2"><span>{t.ref} — {t.title}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await rpc("mq_call_link_ticket", { _id: call, _ticket: t.id }); toast.success(tl("تم الربط")); qc.invalidateQueries({ queryKey: ["mq"] }); onClose(); } catch (e) { toast.error(arabicError(e)); } finally { setBusy(false); } }}>{tl("ربط")}</Button></li>)}</ul></>}
    </div>
  );
}

export function PendingForCall({ callId, onLinked }: { callId: string; onLinked: () => void }) {
  const q = useQuery({ queryKey: ["mq", "pending", callId], queryFn: () => rpc("mq_pending_tickets", { _org: null, _call: callId }) as Promise<Row[]> });
  if (!q.data?.length) return null;
  return (
    <div className="space-y-1 rounded-lg border border-dashed p-2 text-sm">
      <p className="font-medium">{tl("تذاكر بانتظار ربط المكالمة")}</p>
      {q.data.map((t) => <div key={t.ticket_id} className="flex items-center justify-between gap-2"><span>{t.ref} — {t.title} <span className="text-muted-foreground">({t.school})</span></span>
        <Button size="sm" variant="outline" onClick={async () => { try { await rpc("mq_call_link_ticket", { _id: callId, _ticket: t.ticket_id }); toast.success(tl("رُبطت التذكرة بالمكالمة")); q.refetch(); onLinked(); } catch (e) { toast.error(arabicError(e)); } }}>{tl("ربط بهذه المكالمة")}</Button></div>)}
    </div>
  );
}
