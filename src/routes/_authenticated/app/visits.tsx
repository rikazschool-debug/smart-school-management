import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { arabicError, useSession } from "@/lib/session";
import { EmptyState, ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { VISIT_AXES, VISIT_ITEM_COUNT, visitPercent } from "@/lib/visit-form";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

export const Route = createFileRoute("/_authenticated/app/visits")({
  head: () => ({
    meta: [{ title: tr("ws19.visits.1") }, { name: "description", content: tr("ws19.visits.2") }],
  }),
  component: Page,
});

type Visit = {
  id: string;
  teacher_id: string;
  teacher: string;
  visit_date: string;
  lesson: string | null;
  status: string;
  scores: Record<string, number>;
  notes: Record<string, string>;
  summary: string | null;
  return_reason: string | null;
  evaluator: string;
  mine: boolean;
  can_decide: boolean;
  can_correct?: boolean;
  version?: number;
  subject?: string | null;
  section?: string | null;
  visit_type?: string | null;
  improvement_plan?: string | null;
  follow_up?: string | null;
};
const STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws19.visits.3"),
  submitted: tr("ws19.visits.4"),
  approved: tr("ws19.visits.5"),
  returned: tr("ws19.visits.6"),
}));
const ALLOWED = [
  "org_owner",
  "principal",
  "supervisor",
  "platform_admin",
  "vice_principal",
  "dept_head",
  "student_affairs",
  "counselor",
  "teacher",
  "nurse",
  "security",
]; // server (cv_list/cv_teachers) decides what each person sees
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

function Page() {
  const tr = useT();
  const { active } = useSession();
  const school = active?.schoolId ?? null;
  const qc = useQueryClient();
  const [edit, setEdit] = useState<(Partial<Visit> & { correcting?: boolean }) | null>(null);
  const [view, setView] = useState<Visit | null>(null);
  const list = useQuery({
    queryKey: ["cv", school],
    enabled: !!school,
    queryFn: async () => {
      const r = await supabase.rpc("cv_list" as never, { _school: school } as never);
      if (r.error) throw r.error;
      return r.data as unknown as Visit[];
    },
  });
  const teachers = useQuery({
    queryKey: ["cv-t", school],
    enabled: !!school,
    queryFn: async () => {
      const r = await supabase.rpc("cv_teachers" as never, { _school: school } as never);
      if (r.error) throw r.error;
      return r.data as unknown as { id: string; name: string }[];
    },
  });
  if (!active) return null;
  if (!ALLOWED.includes(active.role)) return <ForbiddenState />;
  if (!school) return <EmptyState title={tr("ws19.visits.7")} />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["cv", school] });

  async function save(submit: boolean) {
    if (!edit?.teacher_id) {
      toast.error(tr("ws19.visits.8"));
      return;
    }
    if (edit.correcting) {
      const reason = await askText(tr("ws19.visits.9"), { required: true });
      if (!reason) return;
      const c = await supabase.rpc(
        "cv_correct" as never,
        {
          _id: edit.id,
          _scores: edit.scores ?? {},
          _notes: edit.notes ?? {},
          _summary: edit.summary ?? null,
          _reason: reason,
        } as never,
      );
      if (c.error) {
        toast.error(arabicError(c.error));
        return;
      }
      await supabase.rpc(
        "cv_plan" as never,
        {
          _id: edit.id,
          _plan: edit.improvement_plan ?? null,
          _follow: edit.follow_up || null,
          _subject: edit.subject ?? null,
          _section: edit.section ?? null,
          _type: edit.visit_type ?? null,
        } as never,
      );
      toast.success(tr("ws19.visits.10"));
      setEdit(null);
      refresh();
      return;
    }
    if (submit && !(await ask(tr("ws19.visits.11")))) return;
    const r = await supabase.rpc(
      "cv_save" as never,
      {
        _id: edit.id ?? null,
        _teacher: edit.teacher_id,
        _date: edit.visit_date ?? today(),
        _lesson: edit.lesson ?? null,
        _scores: edit.scores ?? {},
        _notes: edit.notes ?? {},
        _summary: edit.summary ?? null,
        _submit: submit,
      } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    const p = await supabase.rpc(
      "cv_plan" as never,
      {
        _id: r.data,
        _plan: edit.improvement_plan ?? null,
        _follow: edit.follow_up || null,
        _subject: edit.subject ?? null,
        _section: edit.section ?? null,
        _type: edit.visit_type ?? null,
      } as never,
    );
    if (p.error) toast.error(arabicError(p.error));
    toast.success(submit ? tr("ws19.visits.12") : tr("ws19.visits.13"));
    setEdit(null);
    refresh();
  }
  async function decide(v: Visit, approve: boolean) {
    let reason: string | null = null;
    if (approve) {
      if (!(await ask(tr("ws19.visits.14")))) return;
    } else {
      reason = await askText(tr("ws19.visits.15"), { required: true });
      if (!reason) return;
    }
    const r = await supabase.rpc(
      "cv_decide" as never,
      { _id: v.id, _approve: approve, _reason: reason } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    toast.success(approve ? tr("ws19.visits.16") : tr("ws19.visits.17"));
    setView(null);
    refresh();
  }

  if (edit) {
    const sc = edit.scores ?? {},
      nt = edit.notes ?? {};
    let n = 0;
    return (
      <>
        <PageHeader
          title={
            edit.correcting
              ? tr("ws19.visits.18", { p: String((edit.version ?? 1) + 1) })
              : edit.id
                ? tr("ws19.visits.19")
                : tr("ws19.visits.20")
          }
          desc={tr("ws19.visits.21")}
        />
        {edit.return_reason && (
          <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
            {tr("ws19.visits.22", {
              return_reason: String(edit.return_reason),
            })}
          </p>
        )}
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label>{tr("ws19.visits.23")}</Label>
            <select
              className={selectCls("w-full")}
              value={edit.teacher_id ?? ""}
              onChange={(e) => setEdit({ ...edit, teacher_id: e.target.value })}
            >
              <option value="">{tr("ws19.visits.24")}</option>
              {(teachers.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>{tr("ws19.visits.25")}</Label>
            <Input
              type="date"
              max={today()}
              value={edit.visit_date ?? today()}
              onChange={(e) => setEdit({ ...edit, visit_date: e.target.value })}
            />
          </div>
          <div>
            <Label>{tr("ws19.visits.26")}</Label>
            <Input
              value={edit.lesson ?? ""}
              onChange={(e) => setEdit({ ...edit, lesson: e.target.value })}
            />
          </div>
          <div>
            <Label>{tr("ws19.visits.27")}</Label>
            <Input
              value={edit.subject ?? ""}
              onChange={(e) => setEdit({ ...edit, subject: e.target.value })}
            />
          </div>
          <div>
            <Label>{tr("ws19.visits.28")}</Label>
            <Input
              value={edit.section ?? ""}
              onChange={(e) => setEdit({ ...edit, section: e.target.value })}
            />
          </div>
          <div>
            <Label>{tr("ws19.visits.29")}</Label>
            <select
              className={selectCls("w-full")}
              value={edit.visit_type ?? ""}
              onChange={(e) => setEdit({ ...edit, visit_type: e.target.value })}
            >
              <option value="">—</option>
              <option>{tr("ws19.visits.30")}</option>
              <option>{tr("ws19.visits.31")}</option>
              <option>{tr("ws19.visits.32")}</option>
              <option>{tr("ws19.visits.33")}</option>
            </select>
          </div>
        </div>
        {VISIT_AXES.map((a) => (
          <section key={a.title} className="mb-4 rounded-lg border bg-card p-3">
            <h3 className="mb-2 font-semibold">{a.title}</h3>
            {a.items.map((it) => {
              const code = "c" + ++n;
              return (
                <div
                  key={code}
                  className="grid items-center gap-2 border-t py-2 sm:grid-cols-[1fr_auto_1fr]"
                >
                  <span className="text-sm">{it}</span>
                  <div className="flex gap-1" role="radiogroup" aria-label={it}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={sc[code] === s}
                        onClick={() => setEdit({ ...edit, scores: { ...sc, [code]: s } })}
                        className={
                          "size-9 rounded-md border text-sm " +
                          (sc[code] === s ? "bg-primary text-primary-foreground" : "bg-background")
                        }
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <Input
                    placeholder={tr("ws19.visits.34")}
                    value={nt[code] ?? ""}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        notes: { ...nt, [code]: e.target.value },
                      })
                    }
                  />
                </div>
              );
            })}
          </section>
        ))}
        <Label>{tr("ws19.visits.35")}</Label>
        <textarea
          className="mb-3 min-h-24 w-full rounded-md border bg-background p-2 text-sm"
          value={edit.summary ?? ""}
          onChange={(e) => setEdit({ ...edit, summary: e.target.value })}
        />
        <div className="mb-3 grid gap-3 sm:grid-cols-[2fr_1fr]">
          <div>
            <Label>{tr("ws19.visits.36")}</Label>
            <textarea
              className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
              value={edit.improvement_plan ?? ""}
              onChange={(e) => setEdit({ ...edit, improvement_plan: e.target.value })}
            />
          </div>
          <div>
            <Label>{tr("ws19.visits.37")}</Label>
            <Input
              type="date"
              value={edit.follow_up ?? ""}
              onChange={(e) => setEdit({ ...edit, follow_up: e.target.value })}
            />
          </div>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          {tr("ws19.visits.38", {
            length: String(Object.keys(sc).length),
            VISIT_ITEM_COUNT: String(VISIT_ITEM_COUNT),
            p: String(visitPercent(sc) ?? "—"),
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          {edit.correcting ? (
            <Button onClick={() => save(true)}>{tr("ws19.visits.39")}</Button>
          ) : (
            <>
              <Button onClick={() => save(true)}>{tr("ws19.visits.40")}</Button>
              <Button variant="outline" onClick={() => save(false)}>
                {tr("ws19.visits.41")}
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setEdit(null)}>
            {tr("ws19.visits.42")}
          </Button>
        </div>
      </>
    );
  }

  if (view) {
    let n = 0;
    return (
      <>
        <PageHeader
          title={tr("ws19.visits.43", { teacher: String(view.teacher) })}
          desc={tr("ws19.visits.44", {
            visit_date: String(view.visit_date),
            p: String(view.lesson ?? ""),
            evaluator: String(view.evaluator),
            p2: String(STATUS[view.status]),
          })}
        />
        {VISIT_AXES.map((a) => (
          <section key={a.title} className="mb-3 rounded-lg border bg-card p-3">
            <h3 className="mb-2 font-semibold">{a.title}</h3>
            {a.items.map((it) => {
              const c = "c" + ++n;
              return (
                <div key={c} className="flex justify-between gap-2 border-t py-1.5 text-sm">
                  <span>
                    {it}
                    {view.notes[c] ? ` — ${view.notes[c]}` : ""}
                  </span>
                  <b>{view.scores[c] ?? "—"}</b>
                </div>
              );
            })}
          </section>
        ))}
        {view.summary && (
          <p className="mb-3 whitespace-pre-wrap rounded-md border p-3 text-sm">{view.summary}</p>
        )}
        {(view.subject || view.visit_type) && (
          <p className="mb-2 text-sm">
            {[view.subject, view.section, view.visit_type].filter(Boolean).join(" · ")}
          </p>
        )}
        {view.improvement_plan && (
          <p className="mb-2 whitespace-pre-wrap rounded-md border p-3 text-sm">
            <b>{tr("ws19.visits.45")}</b> {view.improvement_plan}
            {view.follow_up && tr("ws19.visits.46", { follow_up: String(view.follow_up) })}
          </p>
        )}
        <p className="mb-3 text-sm">
          {tr("ws19.visits.47", { p: String(view.version ?? 1) })}{" "}
          <b>{visitPercent(view.scores) ?? "—"}%</b>
        </p>
        <div className="flex flex-wrap gap-2">
          {view.can_correct && (
            <Button
              variant="outline"
              onClick={() => {
                setEdit({ ...view, correcting: true });
                setView(null);
              }}
            >
              {tr("ws19.visits.48")}
            </Button>
          )}
          {view.can_decide && (
            <>
              <Button onClick={() => decide(view, true)}>{tr("ws19.visits.49")}</Button>
              <Button variant="outline" onClick={() => decide(view, false)}>
                {tr("ws19.visits.50")}
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setView(null)}>
            {tr("ws19.visits.51")}
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={tr("ws19.visits.52")}
        desc={tr("ws19.visits.53")}
        action={
          <Button onClick={() => setEdit({ visit_date: today(), scores: {}, notes: {} })}>
            {tr("ws19.visits.54")}
          </Button>
        }
      />
      {list.isLoading ? (
        <LoadingState />
      ) : !list.data?.length ? (
        <EmptyState title={tr("ws19.visits.55")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="p-2 text-start">{tr("ws19.visits.23")}</th>
                <th className="p-2 text-start">{tr("ws19.visits.56")}</th>
                <th className="p-2 text-start">{tr("ws19.visits.57")}</th>
                <th className="p-2 text-start">{tr("ws19.visits.58")}</th>
                <th className="p-2 text-start">{tr("ws19.visits.59")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((v) => (
                <tr key={v.id} className="border-b last:border-0">
                  <td className="p-2">{v.teacher}</td>
                  <td className="p-2">
                    <bdi dir="ltr">{v.visit_date}</bdi>
                  </td>
                  <td className="p-2">{v.evaluator}</td>
                  <td className="p-2">{visitPercent(v.scores) ?? "—"}%</td>
                  <td className="p-2">{STATUS[v.status]}</td>
                  <td className="p-2 text-end">
                    {v.mine && (v.status === "draft" || v.status === "returned") ? (
                      <Button size="sm" variant="outline" onClick={() => setEdit(v)}>
                        {tr("ws19.visits.60")}
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => setView(v)}>
                        {v.can_decide ? tr("ws19.visits.61") : tr("ws19.visits.62")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
