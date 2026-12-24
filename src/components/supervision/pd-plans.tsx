import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Paperclip, Plus } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { ask, askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { deliverPrivateBlob } from "@/lib/private-file-delivery";
import {
  readSupervisionEvidence,
  uploadSupervisionEvidence,
} from "@/lib/supervision-files.functions";
import { IMPACT, impactLine, impactNeedsEvidence } from "./work-model";
import type { SvMe } from "./model";
import {
  ACT_STATE,
  ACT_TYPE,
  lastState,
  planMissing,
  PLAN_STATUS,
  type Activity,
  type DevPlan,
  type Goal,
  type PlanData,
} from "./pd-model";
import { sv4 } from "./pd-api";
import { useUnsaved } from "./use-unsaved";
import type { PdData } from "./pd";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

const STEPS = lz(() => [
  tr("ws19.pd_plans.1"),
  tr("ws19.pd_plans.2"),
  tr("ws19.pd_plans.3"),
  tr("ws19.pd_plans.4"),
]);

export function PdPlans({
  me,
  d,
  fd,
  openId,
  onOpen,
}: {
  me: SvMe;
  d: PdData;
  fd: PdData;
  openId?: string | undefined;
  onOpen: (id?: string) => void;
}) {
  const tr = useT();
  const qc = useQueryClient();
  const [teacher, setTeacher] = useState("");
  const cur = d.plans.find((p) => p.id === openId);
  const workTeachers = d.teachers.filter((t) => !t.self);
  async function create() {
    const t = d.teachers.find((x) => x.id === teacher);
    if (!t) return;
    try {
      const id = (await sv4(
        "sv4_plan_save",
        {
          _id: null,
          _rev: null,
          _p: {
            school_id: t.school_id,
            teacher_id: t.id,
            data: { need_ids: [] },
          },
        },
        tr("ws19.pd_plans.5"),
      )) as string;
      await qc.invalidateQueries({ queryKey: ["sv4"] });
      onOpen(id);
    } catch {
      /* shown */
    }
  }
  if (cur)
    return (
      <PlanDetail
        key={cur.id + cur.rev}
        plan={cur}
        d={d}
        me={me}
        onBack={() => onOpen()}
        onOpen={onOpen}
      />
    );
  return (
    <div className="space-y-3">
      {workTeachers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={tr("ws19.pd_plans.6")}
            className={selectCls()}
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
          >
            <option value="">{tr("ws19.pd_plans.7")}</option>
            {workTeachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} — {t.school}
              </option>
            ))}
          </select>
          <Button disabled={!teacher} onClick={() => void create()}>
            <Plus />
            {tr("ws19.pd_plans.8")}
          </Button>
        </div>
      )}
      {!fd.plans.length ? (
        <EmptyState title={tr("ws19.pd_plans.9")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {fd.plans.map((p) => (
            <li key={p.id} className="rounded-lg border p-3">
              <div className="flex justify-between gap-2">
                <b>{p.teacher}</b>
                <span className="text-xs">
                  {tr("ws19.pd_plans.10", {
                    p: String(PLAN_STATUS[p.status]),
                    version: String(p.version),
                  })}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {tr("ws19.pd_plans.101", {
                  school: String(p.school),
                  p: String(p.data.goals?.length ?? 0),
                  p2: String(p.data.activities?.length ?? 0),
                  author: String(p.author),
                  p3: String(
                    p.handler ? tr("ws19.pd_plans.12", { handler: String(p.handler) }) : "",
                  ),
                })}
              </p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => onOpen(p.id)}>
                {tr("ws19.pd_plans.13")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PlanDetail({
  plan,
  d,
  me,
  onBack,
  onOpen,
}: {
  plan: DevPlan;
  d: PdData;
  me: SvMe;
  onBack: () => void;
  onOpen: (id?: string) => void;
}) {
  const tr = useT();
  const qc = useQueryClient();
  const editable = plan.can_work && (plan.status === "draft" || plan.status === "needs_info");
  const refresh = () => qc.invalidateQueries({ queryKey: ["sv4"] });
  async function act(action: "submit" | "approve" | "return") {
    const text =
      action === "return"
        ? await askText(tr("ws19.pd_plans.14"), { required: true, long: true })
        : null;
    if (action === "return" && !text) return;
    if (
      action === "approve" &&
      !(await ask(tr("ws19.pd_plans.15"), { ok: tr("ws19.pd_plans.16") }))
    )
      return;
    try {
      await sv4(
        "sv4_plan_act",
        { _id: plan.id, _rev: plan.rev, _action: action, _text: text },
        {
          submit: tr("ws19.pd_plans.17"),
          approve: tr("ws19.pd_plans.18"),
          return: tr("ws19.pd_plans.19"),
        }[action],
      );
      void refresh();
    } catch {
      /* shown */
    }
  }
  async function revise() {
    const r = await askText(tr("ws19.pd_plans.20"), {
      required: true,
      long: true,
    });
    if (!r) return;
    try {
      const id = (await sv4(
        "sv4_plan_revise",
        { _id: plan.id, _rev: plan.rev, _reason: r },
        tr("ws19.pd_plans.21"),
      )) as string;
      await refresh();
      onOpen(id);
    } catch {
      /* shown */
    }
  }
  return (
    <div className="space-y-3">
      <Button variant="ghost" onClick={onBack}>
        {tr("ws19.pd_plans.22")}
      </Button>
      <header className="rounded-lg border bg-card p-3">
        <h2 className="text-lg font-bold">
          {tr("ws19.pd_plans.23", { teacher: String(plan.teacher) })}
        </h2>
        <p className="text-sm text-muted-foreground">
          {tr("ws19.pd_plans.102", {
            school: String(plan.school),
            p: String(PLAN_STATUS[plan.status]),
            version: String(plan.version),
            author: String(plan.author),
            p2: String(
              plan.handler ? tr("ws19.pd_plans.25", { handler: String(plan.handler) }) : "",
            ),
            p3: String(
              plan.approver ? tr("ws19.pd_plans.26", { approver: String(plan.approver) }) : "",
            ),
          })}
        </p>
        {plan.revision_reason && (
          <p className="text-xs">
            {tr("ws19.pd_plans.27", {
              revision_reason: String(plan.revision_reason),
            })}
          </p>
        )}
        {plan.needs_reason && (
          <p className="mt-1 rounded bg-muted p-2 text-sm">
            {tr("ws19.pd_plans.28", {
              needs_reason: String(plan.needs_reason),
            })}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{tr("ws19.pd_plans.29")}</p>
      </header>
      {editable ? <PlanWizard plan={plan} d={d} onSaved={refresh} /> : <PlanView plan={plan} />}
      <div className="flex flex-wrap gap-2">
        {editable && <Button onClick={() => void act("submit")}>{tr("ws19.pd_plans.30")}</Button>}
        {plan.can_approve && (
          <>
            <Button onClick={() => void act("approve")}>{tr("ws19.pd_plans.31")}</Button>
            <Button variant="outline" onClick={() => void act("return")}>
              {tr("ws19.pd_plans.32")}
            </Button>
          </>
        )}
        {plan.can_revise && (
          <Button variant="outline" onClick={() => void revise()}>
            {tr("ws19.pd_plans.33")}
          </Button>
        )}
        {plan.status !== "superseded" &&
          (me.owner || me.schools.some((s) => s.id === plan.school_id && s.principal)) && (
            <Handover plan={plan} />
          )}
      </div>
      {plan.status === "approved" && (
        <>
          <Activities plan={plan} />
          <Reviews plan={plan} />
        </>
      )}
    </div>
  );
}

function Handover({ plan }: { plan: DevPlan }) {
  const tr = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const pool = useQuery({
    queryKey: ["sv4", "handover", plan.id],
    enabled: open,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv4_handover_pool", { _plan: plan.id });
      if (r.error) throw r.error;
      return r.data as { id: string; name: string }[];
    },
  });
  async function go() {
    const reason = await askText(tr("ws19.pd_plans.34"), { required: true });
    if (!reason) return;
    try {
      await sv4(
        "sv4_plan_handover",
        { _id: plan.id, _to: to, _reason: reason },
        tr("ws19.pd_plans.35"),
      );
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* shown */
    }
  }
  if (!open)
    return (
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {tr("ws19.pd_plans.36")}
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      <select
        aria-label={tr("ws19.pd_plans.37")}
        className={selectCls()}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      >
        <option value="">{tr("ws19.pd_plans.38")}</option>
        {(pool.data ?? []).map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <Button size="sm" disabled={!to} onClick={() => void go()}>
        {tr("ws19.pd_plans.39")}
      </Button>
      {pool.error && <span className="text-sm text-destructive">{arabicError(pool.error)}</span>}
    </span>
  );
}

function PlanWizard({ plan, d, onSaved }: { plan: DevPlan; d: PdData; onSaved: () => void }) {
  const tr = useT();
  const { user } = useSession();
  const rev = useRef(plan.rev);
  const [data, setData] = useState<PlanData>(() => structuredClone(plan.data));
  const [step, setStep] = useState(0);
  const [dirty, setDirty] = useState(false);
  const guard = useUnsaved(dirty);
  const upd = (x: PlanData) => {
    guard.changed();
    setDirty(true);
    setData(x);
  };
  const owners = [
    {
      id: plan.teacher_user ?? "",
      name: tr("ws19.pd_plans.40", { teacher: String(plan.teacher) }),
    },
    { id: user.id, name: tr("ws19.pd_plans.41") },
  ].filter((o) => o.id);
  const needs = d.needs.filter(
    (n) => n.teacher_id === plan.teacher_id && (n.status === "accepted" || n.status === "linked"),
  );
  async function save() {
    try {
      await sv4(
        "sv4_plan_save",
        { _id: plan.id, _rev: rev.current, _p: { data } },
        tr("ws19.pd_plans.42"),
      );
      rev.current += 1;
      guard.saved();
      setDirty(false);
      onSaved();
    } catch {
      /* inputs kept */
    }
  }
  const goals = data.goals ?? [];
  const acts = data.activities ?? [];
  const missing = planMissing(data);
  const setGoal = (i: number, k: keyof Goal, v: string) =>
    upd({
      ...data,
      goals: goals.map((g, j) => (j === i ? { ...g, [k]: v } : g)),
    });
  const setAct = (i: number, k: keyof Activity, v: string) =>
    upd({
      ...data,
      activities: acts.map((a, j) => (j === i ? { ...a, [k]: v } : a)),
    });
  const ownerSel = (val: string, on: (v: string) => void, label: string) => (
    <select
      aria-label={label}
      className={selectCls()}
      value={val}
      onChange={(e) => on(e.target.value)}
    >
      <option value="">{tr("ws19.pd_plans.43")}</option>
      {owners.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
  return (
    <section aria-label={tr("ws19.pd_plans.44")} className="space-y-3 rounded-lg border p-3">
      <ol className="flex flex-wrap gap-1">
        {STEPS.map((s, i) => (
          <li key={s}>
            <Button size="sm" variant={step === i ? "default" : "ghost"} onClick={() => setStep(i)}>
              {i + 1}. {s}
            </Button>
          </li>
        ))}
      </ol>
      {step === 0 &&
        (needs.length ? (
          <ul className="space-y-1">
            {needs.map((n) => (
              <li key={n.id}>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={data.need_ids?.includes(n.id) ?? false}
                    onChange={(e) =>
                      upd({
                        ...data,
                        need_ids: e.target.checked
                          ? [...(data.need_ids ?? []), n.id]
                          : (data.need_ids ?? []).filter((x) => x !== n.id),
                      })
                    }
                  />
                  <span>
                    <b>{n.domain}</b> — {n.description}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{tr("ws19.pd_plans.45")}</p>
        ))}
      {step === 1 && (
        <div className="space-y-2">
          {goals.map((g, i) => (
            <fieldset key={i} className="grid gap-2 rounded border p-2 sm:grid-cols-3">
              <legend className="text-xs">{tr("ws19.pd_plans.46", { p: String(i + 1) })}</legend>
              <Input
                aria-label={tr("ws19.pd_plans.46", { p: String(i + 1) })}
                placeholder={tr("ws19.pd_plans.47")}
                value={g.goal}
                onChange={(e) => setGoal(i, "goal", e.target.value)}
              />
              <Input
                aria-label={tr("ws19.pd_plans.48", { p: String(i + 1) })}
                placeholder={tr("ws19.pd_plans.49")}
                value={g.indicator}
                onChange={(e) => setGoal(i, "indicator", e.target.value)}
              />
              <Input
                aria-label={tr("ws19.pd_plans.50", { p: String(i + 1) })}
                placeholder={tr("ws19.pd_plans.51")}
                value={g.baseline ?? ""}
                onChange={(e) => setGoal(i, "baseline", e.target.value)}
              />
              <Input
                aria-label={tr("ws19.pd_plans.52", { p: String(i + 1) })}
                placeholder={tr("ws19.pd_plans.53")}
                value={g.target}
                onChange={(e) => setGoal(i, "target", e.target.value)}
              />
              <Input
                type="date"
                aria-label={tr("ws19.pd_plans.54", { p: String(i + 1) })}
                value={g.due}
                onChange={(e) => setGoal(i, "due", e.target.value)}
              />
              {ownerSel(
                g.owner,
                (v) => setGoal(i, "owner", v),
                tr("ws19.pd_plans.55", { p: String(i + 1) }),
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => upd({ ...data, goals: goals.filter((_, j) => j !== i) })}
              >
                {tr("ws19.pd_plans.56")}
              </Button>
            </fieldset>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              upd({
                ...data,
                goals: [
                  ...goals,
                  {
                    goal: "",
                    indicator: "",
                    baseline: "",
                    target: "",
                    due: "",
                    owner: plan.teacher_user ?? "",
                  },
                ],
              })
            }
          >
            <Plus />
            {tr("ws19.pd_plans.57")}
          </Button>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-2">
          {acts.map((a, i) => (
            <fieldset key={i} className="grid gap-2 rounded border p-2 sm:grid-cols-4">
              <legend className="text-xs">{tr("ws19.pd_plans.58", { p: String(i + 1) })}</legend>
              <select
                aria-label={tr("ws19.pd_plans.59", { p: String(i + 1) })}
                className={selectCls()}
                value={a.type}
                onChange={(e) => setAct(i, "type", e.target.value)}
              >
                <option value="">{tr("ws19.pd_plans.60")}</option>
                {Object.entries(ACT_TYPE).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <Input
                aria-label={tr("ws19.pd_plans.61", { p: String(i + 1) })}
                placeholder={tr("ws19.pd_plans.62")}
                value={a.title}
                onChange={(e) => setAct(i, "title", e.target.value)}
              />
              <Input
                type="date"
                aria-label={tr("ws19.pd_plans.63", { p: String(i + 1) })}
                value={a.due}
                onChange={(e) => setAct(i, "due", e.target.value)}
              />
              {ownerSel(
                a.owner,
                (v) => setAct(i, "owner", v),
                tr("ws19.pd_plans.64", { p: String(i + 1) }),
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => upd({ ...data, activities: acts.filter((_, j) => j !== i) })}
              >
                {tr("ws19.pd_plans.65")}
              </Button>
            </fieldset>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              upd({
                ...data,
                activities: [
                  ...acts,
                  {
                    type: "",
                    title: "",
                    due: "",
                    owner: plan.teacher_user ?? "",
                  },
                ],
              })
            }
          >
            <Plus />
            {tr("ws19.pd_plans.66")}
          </Button>
        </div>
      )}
      {step === 3 &&
        (missing.length ? (
          <ul role="note" className="list-inside list-disc text-sm text-destructive">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">{tr("ws19.pd_plans.67")}</p>
        ))}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void save()} disabled={!dirty}>
          {tr("ws19.pd_plans.68")}
        </Button>
        {step > 0 && (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            {tr("ws19.pd_plans.69")}
          </Button>
        )}
        {step < 3 && (
          <Button variant="ghost" onClick={() => setStep(step + 1)}>
            {tr("ws19.pd_plans.70")}
          </Button>
        )}
        <span className="text-xs text-muted-foreground self-center">{tr("ws19.pd_plans.71")}</span>
      </div>
    </section>
  );
}

function PlanView({ plan }: { plan: DevPlan }) {
  const tr = useT();
  return (
    <section className="space-y-2 rounded-lg border p-3 text-sm">
      <h3 className="font-bold">{tr("ws19.pd_plans.72")}</h3>
      <ul className="list-inside list-disc">
        {plan.needs.map((n) => (
          <li key={n.id}>
            {n.domain} — {n.description}
          </li>
        ))}
      </ul>
      <h3 className="font-bold">{tr("ws19.pd_plans.2")}</h3>
      <ul className="space-y-1">
        {(plan.data.goals ?? []).map((g, i) => (
          <li key={i}>
            {tr("ws19.pd_plans.103", {
              p: String(i + 1),
              goal: String(g.goal),
              indicator: String(g.indicator),
              p2: String(g.baseline || tr("ws19.pd_plans.74")),
              target: String(g.target),
              due: String(g.due),
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Activities({ plan }: { plan: DevPlan }) {
  const tr = useT();
  const qc = useQueryClient();
  const { user } = useSession();
  const [edit, setEdit] = useState<{
    idx: number;
    state: string;
    note: string;
  } | null>(null);
  const guard = useUnsaved(!!edit && edit.note.trim() !== "");
  const files = useQuery({
    queryKey: ["sv4", "files", plan.id],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv4_file_list", { _plan: plan.id });
      if (r.error) throw r.error;
      return r.data as {
        id: string;
        name: string;
        activity_idx: number;
        uploader: string;
      }[];
    },
  });
  const uploadFn = useServerFn(uploadSupervisionEvidence);
  const readFn = useServerFn(readSupervisionEvidence);
  const [busy, setBusy] = useState(false);
  async function upload(idx: number, file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const f = (await sv4("sv4_file_create", {
        _p: {
          dev_plan_id: plan.id,
          activity_idx: idx,
          name: file.name,
          mime: file.type,
          size: file.size,
        },
      })) as { id: string };
      const fd = new FormData();
      fd.set("id", f.id);
      fd.set("file", file);
      await uploadFn({ data: fd });
      toast.success(tr("ws19.pd_plans.75"));
      void files.refetch();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string) {
    try {
      const r = await readFn({ data: { id } });
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      await deliverPrivateBlob(new Blob([bytes], { type: r.mime }), r.name);
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  async function save() {
    if (!edit) return;
    try {
      await sv4(
        "sv4_activity_update",
        {
          _plan: plan.id,
          _idx: edit.idx,
          _state: edit.state,
          _note: edit.note,
        },
        tr("ws19.pd_plans.76"),
      );
      guard.saved();
      setEdit(null);
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* kept */
    }
  }
  return (
    <section aria-label={tr("ws19.pd_plans.77")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.pd_plans.78")}</h3>
      <p className="text-xs text-muted-foreground">{tr("ws19.pd_plans.79")}</p>
      <ol className="space-y-2">
        {(plan.data.activities ?? []).map((a, i) => {
          const last = lastState(plan.progress, i);
          const mine = a.owner === user.id || plan.is_teacher;
          const states = [
            ...(mine || plan.can_work ? ["ongoing", "submitted", "blocked"] : []),
            ...(plan.can_verify && a.owner !== user.id ? ["completed", "reopened"] : []),
          ];
          return (
            <li
              key={i}
              className="rounded border p-2 text-sm"
              data-activity={last?.state ?? "none"}
            >
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">
                  {i + 1}. {ACT_TYPE[a.type] ?? a.type}: {a.title} · {a.due}
                </span>
                <span>{last ? ACT_STATE[last.state] : tr("ws19.pd_plans.80")}</span>
              </div>
              {last?.note && (
                <p className="text-muted-foreground">
                  {last.note} — {last.actor}
                </p>
              )}
              <ul className="text-xs">
                {(files.data ?? [])
                  .filter((f) => f.activity_idx === i)
                  .map((f) => (
                    <li key={f.id} className="flex items-center gap-1">
                      {f.name} — {f.uploader}
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={tr("ws19.pd_plans.81", {
                          name: String(f.name),
                        })}
                        onClick={() => void download(f.id)}
                      >
                        <Download />
                      </Button>
                    </li>
                  ))}
              </ul>
              {edit?.idx === i ? (
                <div className="mt-2 space-y-2">
                  <select
                    aria-label={tr("ws19.pd_plans.82", { p: String(i + 1) })}
                    className={selectCls("w-full")}
                    value={edit.state}
                    onChange={(e) => setEdit({ ...edit, state: e.target.value })}
                  >
                    {states.map((s) => (
                      <option key={s} value={s}>
                        {ACT_STATE[s]}
                      </option>
                    ))}
                  </select>
                  <textarea
                    aria-label={tr("ws19.pd_plans.83", { p: String(i + 1) })}
                    className="w-full rounded border p-2"
                    rows={2}
                    value={edit.note}
                    onChange={(e) => {
                      guard.changed();
                      setEdit({ ...edit, note: e.target.value });
                    }}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void save()}>
                      {tr("ws19.pd_plans.84")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void guard.leave(() => setEdit(null))}
                    >
                      {tr("ws19.pd_plans.85")}
                    </Button>
                  </div>
                </div>
              ) : (
                states.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEdit({ idx: i, state: states[0]!, note: "" })}
                    >
                      {tr("ws19.pd_plans.86")}
                    </Button>
                    {(mine || plan.can_work) && (
                      <label className="flex cursor-pointer items-center gap-1 text-xs">
                        <Paperclip className="size-4" />
                        {tr("ws19.pd_plans.87")}
                        <input
                          aria-label={tr("ws19.pd_plans.88", {
                            p: String(i + 1),
                          })}
                          className="sr-only"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf,.docx"
                          disabled={busy}
                          onChange={(e) => {
                            void upload(i, e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                )
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Reviews({ plan }: { plan: DevPlan }) {
  const tr = useT();
  const qc = useQueryClient();
  const [v, setV] = useState({
    held_on: "",
    notes: "",
    impact: "not_measured",
    evidence: "",
    teacher_visible: false,
  });
  const guard = useUnsaved(v.notes.trim() !== "" || v.evidence.trim() !== "");
  async function save() {
    try {
      await sv4("sv4_plan_review_save", { _plan: plan.id, _p: v }, tr("ws19.pd_plans.89"));
      guard.saved();
      setV({
        held_on: "",
        notes: "",
        impact: "not_measured",
        evidence: "",
        teacher_visible: false,
      });
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* kept */
    }
  }
  const blocked = impactNeedsEvidence(v.impact, v.evidence);
  return (
    <section aria-label={tr("ws19.pd_plans.90")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.pd_plans.91")}</h3>
      <ul className="space-y-1 text-sm">
        {plan.reviews.map((r) => (
          <li key={r.id} data-impact={r.impact}>
            {r.held_on} · {r.notes} · <strong>{impactLine(r.impact, r.evidence)}</strong> —{" "}
            {r.author}
            {r.teacher_visible ? tr("ws19.pd_plans.92") : ""}
          </li>
        ))}
      </ul>
      {plan.can_verify && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            type="date"
            aria-label={tr("ws19.pd_plans.93")}
            value={v.held_on}
            onChange={(e) => setV({ ...v, held_on: e.target.value })}
          />
          <select
            aria-label={tr("ws19.pd_plans.94")}
            className={selectCls()}
            value={v.impact}
            onChange={(e) => setV({ ...v, impact: e.target.value })}
          >
            {Object.entries(IMPACT).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <textarea
            aria-label={tr("ws19.pd_plans.95")}
            className="rounded border p-2 sm:col-span-2"
            rows={2}
            placeholder={tr("ws19.pd_plans.95")}
            value={v.notes}
            onChange={(e) => {
              guard.changed();
              setV({ ...v, notes: e.target.value });
            }}
          />
          <Input
            aria-label={tr("ws19.pd_plans.96")}
            className="sm:col-span-2"
            placeholder={tr("ws19.pd_plans.97")}
            value={v.evidence}
            onChange={(e) => {
              guard.changed();
              setV({ ...v, evidence: e.target.value });
            }}
          />
          {blocked && (
            <p role="note" className="text-xs text-destructive sm:col-span-2">
              {tr("ws19.pd_plans.98")}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={v.teacher_visible}
              onChange={(e) => setV({ ...v, teacher_visible: e.target.checked })}
            />
            {tr("ws19.pd_plans.99")}
          </label>
          <Button disabled={blocked} onClick={() => void save()}>
            {tr("ws19.pd_plans.100")}
          </Button>
        </div>
      )}
    </section>
  );
}
