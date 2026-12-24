import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { askText } from "@/components/confirm";
import { useSchoolPerms } from "@/lib/school-perms";
import { workspacePages } from "@/lib/workspace-perms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { arabicError, useSession } from "@/lib/session";
import {
  AdminFiles,
  PRIORITY,
  TASK_STATUS,
  Pill,
  Timeline,
  fmt,
  isLead,
} from "@/components/admin/shared";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/admin/tasks/$id")({
  head: () => ({
    meta: [
      { title: "تفاصيل التكليف | ركاز" },
      { name: "description", content: "متابعة تكليف إداري" },
      { property: "og:title", content: "تفاصيل التكليف | ركاز" },
      { property: "og:description", content: "متابعة تكليف إداري" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSchool nav="admin" extra={(p) => workspacePages(p).includes("admin")}>
      {(ctx) => <Task role={ctx.role} school={ctx.schoolId} />}
    </RequireSchool>
  ),
});

function Task({ role, school }: { role: string; school: string }) {
  const tt = useT();
  const permissions = useSchoolPerms(school);
  const { id } = Route.useParams();
  const { user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["adm-task", id],
    queryFn: async () => {
      const { data, error } = await db.from("adm_tasks").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: ps } = await db.rpc(
        "adm_party_names" as never,
        { _entity: "task", _id: id } as never,
      );
      const names = Object.fromEntries(((ps ?? []) as Row[]).map((p) => [p.user_id, p.full_name]));
      return { ...data, names } as Row;
    },
  });
  const [progress, setProgress] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const t = q.data;
  if (!t) return <ErrorState message={tt("w28.1997")} />;
  const me = user.id;
  const assignee = t.assignee === me;
  const reviewer = !!permissions?.["admin_tasks.manage"] && (t.assigner === me || isLead(role));
  const open = ["new", "in_progress", "returned"].includes(t.status);

  async function run(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    const { error } = await db.rpc(fn, args);
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      if (String(error.message).includes("نافذة أخرى")) q.refetch();
      return;
    }
    toast.success(ok);
    setNote("");
    qc.invalidateQueries({ queryKey: ["adm-task", id] });
    qc.invalidateQueries({ queryKey: ["adm-events", "task", id] });
    qc.invalidateQueries({ queryKey: ["adm-tasks"] });
    qc.invalidateQueries({ queryKey: ["adm-summary"] });
  }
  async function withReason(fn: string, args: Record<string, unknown>, prompt: string, ok: string) {
    const r = await askText(prompt, { required: true });
    if (r) await run(fn, { ...args, _reason: r }, ok);
  }

  return (
    <div className="space-y-6" dir="rtl">
      <PageHeader
        title={t.title}
        desc={tt("w28.1998", {
          start_date: t.start_date,
          p1: PRIORITY[t.priority] ?? t.priority,
        })}
        action={
          <div>
            <Pill tone={t.status === "done" ? "ok" : "warn"}>{TASK_STATUS[t.status]}</Pill>
          </div>
        }
      />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-3 rounded-xl border bg-card p-4 md:col-span-2">
          {t.description && <p className="whitespace-pre-wrap text-sm">{t.description}</p>}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted-foreground">{tt("w28.1999")}</dt>
            <dd>{t.names[t.assignee] ?? tt("w28.276")}</dd>
            <dt className="text-muted-foreground">{tt("w28.2000")}</dt>
            <dd>{t.names[t.assigner] ?? tt("w28.276")}</dd>
            <dt className="text-muted-foreground">{tt("w28.148")}</dt>
            <dd>
              {((t.participants as string[]) ?? []).length
                ? (t.participants as string[])
                    .map((p) => t.names[p] ?? tt("w28.276"))
                    .join(tt("w28.443"))
                : tt("w28.2001")}
            </dd>
            <dt className="text-muted-foreground">{tt("w28.1844")}</dt>
            <dd>{t.progress}%</dd>
            <dt className="text-muted-foreground">{tt("w28.1766")}</dt>
            <dd>{t.acknowledged_at ? fmt(t.acknowledged_at) : tt("w28.2002")}</dd>
            {t.proof_required && (
              <>
                <dt className="text-muted-foreground">{tt("w28.2003")}</dt>
                <dd>{t.proof_required}</dd>
              </>
            )}
            <dt className="text-muted-foreground">{tt("w28.2004")}</dt>
            <dd>{t.needs_confirmation ? tt("w28.2005") : tt("w28.2006")}</dd>
          </dl>
          {t.blocked_reason && (
            <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">
              {tt("w28.2007")} {t.blocked_reason}
            </p>
          )}
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <p className="font-semibold">{tt("w28.401")}</p>
          {assignee && !t.acknowledged_at && open && (
            <Button
              className="w-full"
              disabled={busy}
              onClick={() => run("adm_task_ack", { _id: id }, tt("w28.1694"))}
            >
              {tt("w28.2008")}
            </Button>
          )}
          {assignee && open && (
            <>
              <div>
                <Label htmlFor="pg">{tt("w28.2009")}</Label>
                <Input
                  id="pg"
                  type="number"
                  min={0}
                  max={99}
                  value={progress}
                  onChange={(e) => setProgress(e.target.value === "" ? "" : Number(e.target.value))}
                />
              </div>
              <div>
                <Label htmlFor="nt">{tt("w28.428")}</Label>
                <Textarea id="nt" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <Button
                className="w-full"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(
                    "adm_task_progress",
                    {
                      _id: id,
                      _progress: progress === "" ? t.progress : progress,
                      _note: note,
                      _rev: t.rev,
                    },
                    tt("w28.2010"),
                  )
                }
              >
                {tt("w28.2011")}
              </Button>
              <Button
                className="w-full"
                disabled={busy}
                onClick={() =>
                  run(
                    "adm_task_complete",
                    { _id: id, _note: note, _rev: t.rev },
                    t.needs_confirmation ? tt("w28.2012") : tt("w28.2013"),
                  )
                }
              >
                {tt("w28.2014")}
              </Button>
              <Button
                className="w-full"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  withReason("adm_task_blocked", { _id: id }, tt("w28.2015"), tt("w28.2016"))
                }
              >
                {tt("w28.2017")}
              </Button>
            </>
          )}
          {reviewer && t.status === "awaiting_confirmation" && (
            <Button
              className="w-full"
              disabled={busy}
              onClick={() =>
                run(
                  "adm_task_review",
                  { _id: id, _action: "confirm", _reason: null, _rev: t.rev },
                  tt("w28.2018"),
                )
              }
            >
              {tt("w28.2004")}
            </Button>
          )}
          {reviewer && ["awaiting_confirmation", "done"].includes(t.status) && (
            <Button
              className="w-full"
              variant="outline"
              disabled={busy}
              onClick={() =>
                withReason(
                  "adm_task_review",
                  { _id: id, _action: "return", _rev: t.rev },
                  tt("w28.2019"),
                  tt("w28.2020"),
                )
              }
            >
              {tt("w28.1991")}
            </Button>
          )}
          {reviewer && !["done", "cancelled"].includes(t.status) && (
            <Button
              className="w-full"
              variant="outline"
              disabled={busy}
              onClick={() =>
                withReason(
                  "adm_task_review",
                  { _id: id, _action: "cancel", _rev: t.rev },
                  tt("w28.2021"),
                  tt("w28.2022"),
                )
              }
            >
              {tt("w28.2023")}
            </Button>
          )}
          <Comment
            id={id}
            onDone={() => qc.invalidateQueries({ queryKey: ["adm-events", "task", id] })}
          />
        </div>
      </div>
      <AdminFiles
        entity="task"
        id={id}
        userId={me}
        doneAt={["done", "awaiting_confirmation"].includes(t.status) ? t.done_at : null}
        canAdd={t.status !== "cancelled" && (assignee || reviewer)}
      />
      <section>
        <h2 className="mb-2 font-semibold">{tt("w28.2024")}</h2>
        <Timeline entity="task" id={id} />
      </section>
    </div>
  );
}

function Comment({ id, onDone }: { id: string; onDone: () => void }) {
  const tt = useT();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(clarify: boolean) {
    if (!body.trim()) return;
    setBusy(true);
    const { error } = await db.rpc("adm_task_comment", {
      _id: id,
      _body: body,
      _clarify: clarify,
      _client: crypto.randomUUID(),
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    setBody("");
    onDone();
  }
  return (
    <div className="space-y-2 border-t pt-3">
      <Label htmlFor="cm">{tt("w28.247")}</Label>
      <Textarea id="cm" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => send(false)}>
          {tt("w28.1919")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => send(true)}>
          {tt("w28.248")}
        </Button>
      </div>
    </div>
  );
}
