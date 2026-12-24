import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { useUnsaved } from "./use-unsaved";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

export const ACTION_STATE: Record<string, string> = lz(() => ({
  not_started: tr("ws19.work_progress.1"),
  ongoing: tr("ws19.work_progress.2"),
  submitted: tr("ws19.work_progress.3"),
  completed: tr("ws19.work_progress.4"),
  blocked: tr("ws19.work_progress.5"),
}));
type Entry = {
  index: number;
  state: string;
  note: string | null;
  actor: string;
  at: string;
};

/** Activity progress after approval: appended server-side; the approved plan itself never changes. */
export function ActionProgress({
  plan,
  actions,
}: {
  plan: string;
  actions: Record<string, unknown>[];
}) {
  const tr = useT();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["sv3-progress", plan],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_plan_progress_list", { _record: plan });
      if (r.error) throw r.error;
      return r.data as Entry[];
    },
  });
  const [edit, setEdit] = useState<{
    index: number;
    state: string;
    note: string;
  } | null>(null);
  const guard = useUnsaved(!!edit && edit.note.trim() !== "");
  async function save() {
    if (!edit) return;
    const r = await db.rpc("sv3_plan_progress_save", {
      _record: plan,
      _index: edit.index,
      _state: edit.state,
      _note: edit.note,
    });
    if (r.error) return void toast.error(arabicError(r.error));
    guard.saved();
    setEdit(null);
    toast.success(tr("ws19.work_progress.6"));
    void qc.invalidateQueries({ queryKey: ["sv3-progress", plan] });
  }
  if (!actions.length) return null;
  return (
    <section aria-label={tr("ws19.work_progress.7")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.work_progress.8")}</h3>
      <p className="text-xs text-muted-foreground">{tr("ws19.work_progress.9")}</p>
      {list.error && <p className="text-sm text-destructive">{arabicError(list.error)}</p>}
      <ol className="space-y-2">
        {actions.map((a, i) => {
          const hist = (list.data ?? []).filter((e) => e.index === i);
          const last = hist[0];
          return (
            <li key={i} className="rounded border p-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {i + 1}. {String(a["action"] ?? "")}
                </span>
                <span>{last ? ACTION_STATE[last.state] : tr("ws19.work_progress.10")}</span>
              </div>
              {last?.note && (
                <p className="mt-1 text-muted-foreground">
                  {last.note} — {last.actor}
                </p>
              )}
              {edit?.index === i ? (
                <div className="mt-2 space-y-2">
                  <select
                    aria-label={tr("ws19.work_progress.11", {
                      p: String(i + 1),
                    })}
                    className={selectCls("w-full")}
                    value={edit.state}
                    onChange={(e) => setEdit({ ...edit, state: e.target.value })}
                  >
                    {Object.entries(ACTION_STATE).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <textarea
                    aria-label={tr("ws19.work_progress.12", {
                      p: String(i + 1),
                    })}
                    className="w-full rounded border p-2"
                    rows={2}
                    value={edit.note}
                    onChange={(e) => {
                      guard.changed();
                      setEdit({ ...edit, note: e.target.value });
                    }}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={save}>
                      {tr("ws19.work_progress.13")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void guard.leave(() => setEdit(null))}
                    >
                      {tr("ws19.work_progress.14")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() =>
                    setEdit({
                      index: i,
                      state: last?.state ?? "ongoing",
                      note: "",
                    })
                  }
                >
                  {tr("ws19.work_progress.15", { p: String(i + 1) })}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Mine = {
  record_id: string;
  index: number;
  action: string;
  due: string | null;
  evidence: string | null;
  state: string | null;
};
/** Activities assigned to the signed-in person in approved plans (owner of the activity only). */
export function MyActions({ org }: { org: string }) {
  const tr = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["sv3-my-actions", org],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_my_actions", { _org: org });
      if (r.error) throw r.error;
      return r.data as Mine[];
    },
  });
  const [edit, setEdit] = useState<{
    key: string;
    state: string;
    note: string;
  } | null>(null);
  const guard = useUnsaved(!!edit && edit.note.trim() !== "");
  if (!q.data?.length) return null;
  async function save(m: Mine) {
    if (!edit) return;
    const r = await db.rpc("sv3_plan_progress_save", {
      _record: m.record_id,
      _index: m.index,
      _state: edit.state,
      _note: edit.note,
    });
    if (r.error) return void toast.error(arabicError(r.error));
    guard.saved();
    setEdit(null);
    toast.success(tr("ws19.work_progress.16"));
    void qc.invalidateQueries({ queryKey: ["sv3-my-actions", org] });
  }
  return (
    <section aria-label={tr("ws19.work_progress.17")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.work_progress.17")}</h3>
      <ul className="space-y-2">
        {q.data.map((m) => {
          const key = `${m.record_id}:${m.index}`;
          return (
            <li key={key} className="rounded border p-2 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{m.action}</span>
                <span>
                  {m.state ? ACTION_STATE[m.state] : tr("ws19.work_progress.1")}
                  {m.due ? ` · ${m.due}` : ""}
                </span>
              </div>
              {m.evidence && (
                <p className="text-muted-foreground">
                  {tr("ws19.work_progress.18", {
                    evidence: String(m.evidence),
                  })}
                </p>
              )}
              {m.state === "completed" ? null : edit?.key === key ? (
                <div className="mt-2 space-y-2">
                  <select
                    aria-label={tr("ws19.work_progress.19", {
                      action: String(m.action),
                    })}
                    className={selectCls("w-full")}
                    value={edit.state}
                    onChange={(e) => setEdit({ ...edit, state: e.target.value })}
                  >
                    {["not_started", "ongoing", "submitted", "blocked"].map((k) => (
                      <option key={k} value={k}>
                        {ACTION_STATE[k]}
                      </option>
                    ))}
                  </select>
                  <textarea
                    aria-label={tr("ws19.work_progress.20", {
                      action: String(m.action),
                    })}
                    className="w-full rounded border p-2"
                    rows={2}
                    value={edit.note}
                    onChange={(e) => {
                      guard.changed();
                      setEdit({ ...edit, note: e.target.value });
                    }}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => save(m)}>
                      {tr("ws19.work_progress.21")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void guard.leave(() => setEdit(null))}
                    >
                      {tr("ws19.work_progress.14")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() =>
                    setEdit({
                      key,
                      state: m.state && m.state !== "not_started" ? m.state : "ongoing",
                      note: "",
                    })
                  }
                >
                  {tr("ws19.work_progress.22")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
