import { selectCls } from "@/components/ui/native-select";
import type { Any } from "../lib";
import { SCHED, DOW } from "../lib";
import { CondEditor, condVars, emptyLeaf } from "./cond";
import type { Cond, NodeKind } from "./flow";
import { KIND, START_TYPES } from "./meta";
import { RecipientGroups, type Group } from "./groups";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { rpc } from "../lib";
import { ChannelsEditor } from "./channels";
import { NestedSteps } from "./nested";
import { SourceParams } from "./source-params";
import { tr, useLang } from "@/i18n";
import { lazy } from "../lazy";

const inp = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const Field = ({ l, hint, children }: { l: string; hint?: string; children: React.ReactNode }) => (
  <label className="block space-y-1 text-sm">
    <span className="font-semibold">{l}</span>
    {children}
    {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
  </label>
);

/** Recipients the engine accepts for this event (same rule as _au_check_steps); the server re-checks on save. "staff" (named person) needs a people pool and is not offered here. */
export function eligibleRecipients(r: Any, ev: Any, forTask: boolean): Any[] {
  if (!ev) return [];
  const allowed = new Set<string>([...(ev.recipients ?? []), "owner", "principal"]);
  return ((r?.recipients ?? []) as Any[]).filter((x) => {
    if (
      !x.available ||
      x.code === "staff" ||
      !allowed.has(x.code) ||
      (ev.covered ?? []).includes(x.code)
    )
      return false;
    if (ev.area === "central" && x.code !== "owner") return false;
    if (
      x.code === "guardian" &&
      (forTask || ev.sensitivity === "restricted" || !(ev.recipients ?? []).includes("guardian"))
    )
      return false;
    return true;
  });
}

export type RuleMeta = {
  name: string;
  description: string;
  event: string;
  schools: string[] | null;
  scope: string;
  schedule: Any;
  priority: number;
  extra?: Record<string, unknown>;
};

export function RuleSettings({
  r,
  meta,
  set,
  schools,
  org,
}: {
  r: Any;
  org: string;
  meta: RuleMeta;
  set: (m: Partial<RuleMeta>) => void;
  schools: { id: string; name: string }[];
}) {
  useLang();
  const evs = ((r?.events ?? []) as Any[]).filter((e) => ["wired", "tested"].includes(e.status));
  const ev = evs.find((e) => e.code === meta.event);
  const secs = ((r?.sections ?? []) as Any[]).filter((s) => evs.some((e) => e.section === s.key));
  const parents = [...new Set(secs.map((s) => s.parent ?? "—"))];
  const sec = ev?.section ?? "";
  const vars = ev ? condVars(r, ev.code) : [];
  const wired = useQuery({
    queryKey: ["au-source-tables"],
    staleTime: 300_000,
    queryFn: async () =>
      new Set(
        ((await supabase.from("au_source_tables").select("event_code")).data ?? []).map(
          (x) => x.event_code as string,
        ),
      ),
  });
  const types = ((r?.triggers ?? []) as Any[]).filter(
    (t) =>
      t.available &&
      (ev?.source_kind === "trigger" ? t.code === "event" : t.code !== "event") &&
      (t.code !== "on_change" || !!wired.data?.has(String(ev?.code))),
  );
  const st = meta.schedule ?? {};
  const setS = (p: Any) => set({ schedule: { ...st, ...p } });
  const changeSource = (next: Any) => {
    if (!next) return;
    const extra = { ...(meta.extra ?? {}) };
    delete extra["params"];
    set({
      event: next.code,
      extra,
      schedule: {
        type: next.source_kind === "trigger" ? "event" : "condition",
      },
    });
  };
  const scopes =
    ev?.area === "central"
      ? [["central", tr("au.page.137")]]
      : [
          ["one", tr("au.d_props.1")],
          ["many", tr("au.d_props.2")],
          ["all", ev?.area === "shared" ? tr("au.d_props.3") : tr("au.d_props.4")],
        ];
  return (
    <div className="space-y-4">
      <section className="space-y-3">
        <h4 className="text-xs font-bold text-muted-foreground">{tr("au.d_props.79")}</h4>
        <Field l={tr("au.templates.100")}>
          <input
            className={inp}
            value={meta.name}
            maxLength={120}
            onChange={(e) => set({ name: e.target.value })}
          />
        </Field>
        <Field l={tr("au.d_props.5")}>
          <textarea
            className={inp}
            rows={2}
            maxLength={500}
            value={meta.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>
      </section>
      <section className="space-y-3">
        <h4 className="text-xs font-bold text-muted-foreground">{tr("au.d_props.80")}</h4>
        <Field l={tr("au.page.72")} hint={tr("au.d_props.6")}>
          <select
            className={selectCls("w-full")}
            value={sec}
            onChange={(e) => changeSource(evs.find((x) => x.section === e.target.value))}
          >
            <option value="" disabled>
              {tr("au.d_props.81")}
            </option>
            {parents.map((p) => (
              <optgroup key={p} label={p}>
                {secs
                  .filter((s) => (s.parent ?? "—") === p)
                  .map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field l={tr("au.page.71")}>
          <select
            className={selectCls("w-full")}
            value={meta.event}
            onChange={(e) => changeSource(evs.find((x) => x.code === e.target.value))}
          >
            <option value="" disabled>
              {tr("au.d_props.82")}
            </option>
            {evs
              .filter((e) => !sec || e.section === sec)
              .map((e) => (
                <option key={e.code} value={e.code}>
                  {e.label}
                </option>
              ))}
          </select>
        </Field>
        {ev && (
          <div className="rounded-lg border bg-muted/40 p-3 text-xs leading-6">
            <div>
              <b>{tr("au.templates.87")}</b> {ev.timing ?? "—"} · <b>{tr("au.d_props.83")}</b>{" "}
              {ev.sensitivity === "restricted"
                ? tr("au.page.50")
                : ev.sensitivity === "sensitive"
                  ? tr("au.page.49")
                  : tr("au.page.48")}
            </div>
            <div>
              <b>{tr("au.d_props.84")}</b>{" "}
              {vars.map((v) => v.label).join(tr("au.templates.42")) || "—"}
            </div>
            {(ev.covered ?? []).length > 0 && (
              <div className="text-muted-foreground">
                {tr("au.d_props.85", {
                  p1: (ev.covered as string[]).join(tr("au.templates.42")),
                })}
              </div>
            )}
          </div>
        )}
      </section>
      {ev && (
        <section className="space-y-3">
          <h4 className="text-xs font-bold text-muted-foreground">{tr("au.d_props.86")}</h4>
          <Field l={tr("au.d_props.7")}>
            <select
              className={selectCls("w-full")}
              value={meta.scope}
              onChange={(e) =>
                set({
                  scope: e.target.value,
                  schools:
                    e.target.value === "all" || e.target.value === "central"
                      ? null
                      : (meta.schools ?? []).slice(0, e.target.value === "one" ? 1 : 50),
                })
              }
            >
              {scopes.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          {(meta.scope === "one" || meta.scope === "many") && (
            <div className="max-h-40 space-y-1 overflow-auto rounded-md border p-2 text-sm">
              {schools.map((s) => {
                const on = (meta.schools ?? []).includes(s.id);
                return (
                  <label key={s.id} className="flex items-center gap-2">
                    <input
                      type={meta.scope === "one" ? "radio" : "checkbox"}
                      name="au-school"
                      checked={on}
                      onChange={() =>
                        set({
                          schools:
                            meta.scope === "one"
                              ? [s.id]
                              : on
                                ? (meta.schools ?? []).filter((x) => x !== s.id)
                                : [...(meta.schools ?? []), s.id],
                        })
                      }
                    />
                    {s.name}
                  </label>
                );
              })}
              {schools.length === 0 && (
                <p className="text-xs text-muted-foreground">{tr("au.d_props.87")}</p>
              )}
            </div>
          )}
        </section>
      )}
      {ev && (
        <SourceParams
          r={r}
          event={meta.event}
          org={org}
          schools={meta.scope === "one" || meta.scope === "many" ? meta.schools : null}
          value={(meta.extra?.["params"] ?? {}) as Record<string, unknown>}
          set={(params) => set({ extra: { ...(meta.extra ?? {}), params } })}
        />
      )}
      {ev && (
        <section className="space-y-3">
          <h4 className="text-xs font-bold text-muted-foreground">{tr("au.d_props.88")}</h4>
          <Field
            l={tr("au.d_props.8")}
            hint={ev.source_kind === "trigger" ? tr("au.d_props.9") : tr("au.d_props.10")}
          >
            <select
              className={selectCls("w-full")}
              value={st.type ?? ""}
              onChange={(e) =>
                set({
                  schedule: {
                    type: e.target.value,
                    quiet: st.quiet ?? true,
                    workdays_only: st.workdays_only ?? false,
                  },
                })
              }
            >
              {START_TYPES.map((g) => {
                const opts = types.filter((t) => g.types.includes(t.code));
                return opts.length ? (
                  <optgroup key={g.k} label={g.l}>
                    {opts.map((t) => (
                      <option key={t.code} value={t.code}>
                        {SCHED[t.code] ?? t.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </Field>
          {["daily", "weekly", "monthly"].includes(st.type) && (
            <Field l={tr("au.d_props.11")}>
              <input
                type="time"
                className={inp}
                value={st.at ?? "07:00"}
                onChange={(e) => setS({ at: e.target.value })}
              />
            </Field>
          )}
          {st.type === "weekly" && (
            <Field l={tr("au.d_props.12")}>
              <select
                className={selectCls("w-full")}
                value={st.dow ?? 0}
                onChange={(e) => setS({ dow: Number(e.target.value) })}
              >
                {DOW.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {st.type === "monthly" && (
            <Field l={tr("au.d_props.13")}>
              <input
                type="number"
                min={1}
                max={28}
                className={inp}
                value={st.day ?? 1}
                onChange={(e) => setS({ day: Number(e.target.value) })}
              />
            </Field>
          )}
          {st.type === "at" && (
            <Field l={tr("au.d_props.14")}>
              <input
                type="datetime-local"
                className={inp}
                value={st.ts ?? ""}
                onChange={(e) => setS({ ts: e.target.value })}
              />
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={st.quiet ?? true}
              onChange={(e) => setS({ quiet: e.target.checked })}
            />
            {tr("au.d_props.89")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={st.workdays_only ?? false}
              onChange={(e) => setS({ workdays_only: e.target.checked })}
            />
            {tr("au.d_props.90")}
          </label>
        </section>
      )}
      {ev && (
        <section className="space-y-3">
          <h4 className="text-xs font-bold text-muted-foreground">{tr("au.d_props.91")}</h4>
          {String(ev.code).startsWith("ds.") &&
            (() => {
              const ex = meta.extra ?? {};
              const on = ex["mode"] === "batch";
              const nums = vars.filter((v) => v.type === "number");
              const b = (ex["batch"] ?? {}) as Any;
              return (
                <div className="space-y-2 rounded-md border p-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => {
                        const n = { ...ex };
                        if (e.target.checked) n["mode"] = "batch";
                        else {
                          delete n["mode"];
                          delete n["batch"];
                        }
                        set({ extra: n });
                      }}
                    />
                    {tr("au.d_props.92")}
                  </label>
                  {on && (
                    <Field l={tr("au.d_props.15")} hint={tr("au.d_props.16")}>
                      <select
                        className={selectCls("w-full")}
                        value={String(b.sum ?? "")}
                        onChange={(e) =>
                          set({
                            extra: {
                              ...ex,
                              batch: e.target.value ? { sum: e.target.value } : {},
                            },
                          })
                        }
                      >
                        <option value="">—</option>
                        {nums.map((v) => (
                          <option key={v.key} value={v.key}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
              );
            })()}
          <Field l={tr("au.d_props.17")} hint={tr("au.d_props.18")}>
            <input
              type="number"
              min={1}
              max={9}
              className={inp}
              value={meta.priority}
              onChange={(e) =>
                set({
                  priority: Math.max(1, Math.min(9, Number(e.target.value) || 5)),
                })
              }
            />
          </Field>
          <p className="rounded-md bg-muted/50 p-2 text-xs leading-5 text-muted-foreground">
            {tr("au.d_props.93")}
          </p>
        </section>
      )}
    </div>
  );
}

const minutesView = (m: number) =>
  m % 1440 === 0 ? { n: m / 1440, u: 1440 } : m % 60 === 0 ? { n: m / 60, u: 60 } : { n: m, u: 1 };

export function StepProps({
  kind,
  data,
  set,
  r,
  ev,
  org = "",
  schools = [],
  steps = [],
}: {
  kind: NodeKind;
  data: Record<string, unknown>;
  set: (d: Record<string, unknown>) => void;
  r: Any;
  ev: Any;
  org?: string;
  schools?: { id: string; name: string }[];
  steps?: string[];
}) {
  useLang();
  const groups = data["groups"] as Group[] | undefined;
  const useGroups = Array.isArray(groups);
  const toggleGroups = (on: boolean) => {
    const d = { ...data };
    if (on) {
      d["groups"] = [
        {
          by: "role",
          role: ev?.area === "central" ? "owner" : "principal",
          mode: "all",
        },
      ];
      delete d["recipients"];
      delete d["assignee"];
      delete d["to"];
    } else delete d["groups"];
    set(d);
  };
  const modeSwitch = org && (
    <label className="flex items-center gap-2 rounded-md bg-muted/50 p-2 text-xs">
      <input type="checkbox" checked={useGroups} onChange={(e) => toggleGroups(e.target.checked)} />
      {tr("au.d_props.94")}
    </label>
  );
  const groupEditor = useGroups && (
    <RecipientGroups
      value={groups}
      onChange={(v) => set({ ...data, groups: v })}
      org={org}
      ev={ev}
      schools={schools}
      steps={steps.filter((s) => s !== data["key"])}
      forTask={kind === "task" || kind === "review"}
    />
  );
  const keyField = (kind === "notify" || kind === "reminder" || kind === "escalate") && (
    <Field l={tr("au.d_props.19")} hint={tr("au.d_props.20")}>
      <input
        className={inp}
        maxLength={40}
        value={String(data["key"] ?? "")}
        onChange={(e) => {
          const d = { ...data };
          if (e.target.value.trim()) d["key"] = e.target.value;
          else delete d["key"];
          set(d);
        }}
      />
    </Field>
  );
  const vars = ev ? condVars(r, ev.code) : [];
  const ops = (r?.operators ?? []) as Any[];
  const rc = eligibleRecipients(r, ev, kind === "task" || kind === "review");
  const fam =
    (Array.isArray(data["recipients"]) && (data["recipients"] as string[]).includes("guardian")) ||
    JSON.stringify(data["groups"] ?? []).includes('"guardian"');
  // outputs of named earlier operational steps (request/letter number, status, count) re-read live when the message is sent
  const outKeys = steps.filter((k) => k !== data["key"] && /^[a-z0-9]+$/.test(k));
  const outChips = (key: "title" | "body") =>
    outKeys.flatMap((k) =>
      [
        ["ref", tr("au.page.51")],
        ["status", tr("au.page.54")],
        ["count", tr("au.d_props.21")],
      ].map(([f, l]) => (
        <button
          type="button"
          key={`out_${k}_${f}`}
          className="rounded-full border border-dashed px-2 py-0.5 text-[11px] hover:border-primary"
          title={tr("au.d_props.22")}
          onClick={() =>
            set({
              ...data,
              [key]: `${String(data[key] ?? "")}{{out_${k}_${f}}}`,
            })
          }
        >
          {tr("au.d_props.95", { l: l ?? "", k })}
        </button>
      )),
    );
  const tplField = (key: "title" | "body", label: string, rows = 1) => (
    <Field l={label}>
      {rows > 1 ? (
        <textarea
          className={inp}
          rows={rows}
          maxLength={500}
          value={String(data[key] ?? "")}
          onChange={(e) => set({ ...data, [key]: e.target.value })}
        />
      ) : (
        <input
          className={inp}
          maxLength={120}
          value={String(data[key] ?? "")}
          onChange={(e) => set({ ...data, [key]: e.target.value })}
        />
      )}
      {(kind !== "task" && kind !== "review") || key === "title" ? (
        <span className="flex flex-wrap gap-1 pt-1">
          {fam && (
            <span className="w-full text-[11px] text-muted-foreground">{tr("au.d_props.96")}</span>
          )}
          {vars
            .filter((v) => !fam || ((v.flags ?? []) as string[]).includes("family"))
            .map((v) => (
              <button
                type="button"
                key={v.key}
                className="rounded-full border px-2 py-0.5 text-[11px] hover:border-primary"
                onClick={() =>
                  set({
                    ...data,
                    [key]: `${String(data[key] ?? "")}{{${v.key}}}`,
                  })
                }
              >
                + {v.label}
              </button>
            ))}
          {!fam && outChips(key)}
        </span>
      ) : null}
    </Field>
  );
  const outLabel = (k: string) => {
    const m = /^out_([a-z0-9]+)_(ref|status|count)$/.exec(k);
    return m
      ? tr("au.d_props.23", {
          p1: {
            ref: tr("au.page.51"),
            status: tr("au.page.54"),
            count: tr("au.d_props.21"),
          }[m[2] as "ref"],
          p2: m[1] ?? "",
        })
      : null;
  };
  const preview = (s: string) =>
    s.replace(
      /\{\{\s*([a-z0-9_]+)\s*\}\}/g,
      (_, k: string) => `«${vars.find((v) => v.key === k)?.label ?? outLabel(k) ?? k}»`,
    );
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{KIND[kind].d}</p>
      {(kind === "filter" || kind === "if") &&
        (vars.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("au.d_props.97")}</p>
        ) : (
          <CondEditor
            value={(data["when"] as Cond) ?? { all: [emptyLeaf(vars)] }}
            onChange={(c) => set({ ...data, when: c })}
            vars={vars}
            ops={ops}
          />
        ))}
      {(kind === "notify" || kind === "reminder") && (
        <>
          {modeSwitch}
          {useGroups ? (
            groupEditor
          ) : (
            <Field l={tr("au.page.76")} hint={tr("au.d_props.24")}>
              <span className="block space-y-1 rounded-md border p-2">
                {rc.map((x) => {
                  const cur = (data["recipients"] as string[] | undefined) ?? [];
                  const on = cur.includes(x.code);
                  return (
                    <label key={x.code} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          set({
                            ...data,
                            recipients: on ? cur.filter((c) => c !== x.code) : [...cur, x.code],
                          })
                        }
                      />
                      {x.label}
                    </label>
                  );
                })}
                {rc.length === 0 && (
                  <span className="text-xs text-muted-foreground">{tr("au.d_props.98")}</span>
                )}
              </span>
            </Field>
          )}
          {keyField}
          {tplField("title", tr("au.d_props.25"))}
          {tplField("body", tr("au.d_props.26"), 3)}
          {org && <ChannelsEditor data={data} set={set} org={org} vars={vars} fam={fam} />}
        </>
      )}
      {kind === "escalate" && (
        <>
          {modeSwitch}
          {useGroups ? (
            groupEditor
          ) : (
            <Field l={tr("au.d_props.27")}>
              <select
                className={selectCls("w-full")}
                value={String(data["to"] ?? "")}
                onChange={(e) => set({ ...data, to: e.target.value })}
              >
                <option value="">—</option>
                {ev?.area !== "central" && (
                  <option value="principal">{tr("au.x.principal")}</option>
                )}
                <option value="owner">{tr("au.d_props.99")}</option>
              </select>
            </Field>
          )}
          {keyField}
          {tplField("title", tr("au.d_props.28"))}
          {tplField("body", tr("au.d_props.29"), 3)}
        </>
      )}
      {(kind === "task" || kind === "review") && (
        <>
          {modeSwitch}
          {useGroups ? (
            groupEditor
          ) : (
            <Field l={kind === "task" ? tr("au.d_props.30") : tr("au.d_props.31")}>
              <select
                className={selectCls("w-full")}
                value={String(data[kind === "task" ? "assignee" : "to"] ?? "")}
                onChange={(e) =>
                  set({
                    ...data,
                    [kind === "task" ? "assignee" : "to"]: e.target.value,
                  })
                }
              >
                <option value="">—</option>
                {rc.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {useGroups && <p className="text-xs text-muted-foreground">{tr("au.d_props.100")}</p>}
          {tplField("title", kind === "task" ? tr("au.d_props.32") : tr("au.d_props.33"))}
          {kind === "review" && (
            <Field l={tr("au.d_props.34")}>
              <textarea
                className={inp}
                rows={2}
                maxLength={300}
                value={String(data["reason"] ?? "")}
                onChange={(e) => set({ ...data, reason: e.target.value })}
              />
            </Field>
          )}
          <Field l={tr("au.d_props.35")}>
            <input
              type="number"
              min={1}
              max={30}
              className={inp}
              value={Number(data["due_in_days"] ?? (kind === "review" ? 3 : 2))}
              onChange={(e) => set({ ...data, due_in_days: Number(e.target.value) })}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            {tr("au.d_props.101", {
              p1: kind === "review" ? tr("au.d_props.36") : tr("au.d_props.37"),
            })}
          </p>
        </>
      )}
      {kind === "wait" &&
        (() => {
          const dates = vars.filter((x) => x.type === "date");
          const byDate = !!data["until_var"];
          return dates.length > 0 ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={byDate}
                onChange={(e) => {
                  const d = { ...data };
                  if (e.target.checked) {
                    d["until_var"] = dates[0]!.key;
                    d["offset_days"] = 0;
                    delete d["minutes"];
                  } else {
                    delete d["until_var"];
                    delete d["offset_days"];
                    d["minutes"] = 1440;
                  }
                  set(d);
                }}
              />
              {tr("au.d_props.102")}
            </label>
          ) : null;
        })()}
      {kind === "wait" && !!data["until_var"] && (
        <div className="flex gap-2">
          <Field l={tr("au.d_props.38")}>
            <select
              className={selectCls("w-full")}
              value={String(data["until_var"])}
              onChange={(e) => set({ ...data, until_var: e.target.value })}
            >
              {vars
                .filter((x) => x.type === "date")
                .map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.label}
                  </option>
                ))}
            </select>
          </Field>
          <Field l={tr("au.d_props.39")} hint={tr("au.d_props.40")}>
            <input
              type="number"
              min={-90}
              max={90}
              className={inp}
              value={Number(data["offset_days"] ?? 0)}
              onChange={(e) => set({ ...data, offset_days: Number(e.target.value) })}
            />
          </Field>
        </div>
      )}
      {kind === "wait" &&
        !data["until_var"] &&
        (() => {
          const m = Number(data["minutes"] ?? 1440);
          const v = minutesView(m);
          return (
            <Field l={tr("au.d_props.41")} hint={tr("au.d_props.42")}>
              <span className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  className={`${inp} w-24`}
                  value={v.n}
                  onChange={(e) => set({ ...data, minutes: Number(e.target.value) * v.u })}
                />
                <select
                  className={selectCls()}
                  value={v.u}
                  onChange={(e) => set({ ...data, minutes: v.n * Number(e.target.value) })}
                >
                  <option value={1}>{tr("au.d_props.103")}</option>
                  <option value={60}>{tr("au.d_props.104")}</option>
                  <option value={1440}>{tr("au.d_props.105")}</option>
                </select>
              </span>
            </Field>
          );
        })()}
      {(kind === "mt_request" ||
        kind === "hr_letter" ||
        kind === "report" ||
        kind === "wait_until" ||
        kind === "set") && (
        <OpsStep
          kind={kind}
          data={data}
          set={set}
          r={r}
          ev={ev}
          org={org}
          schools={schools}
          steps={steps}
        />
      )}
      {(kind === "notify" || kind === "reminder" || kind === "escalate") && !!data["title"] && (
        <div className="rounded-lg border bg-card p-3 text-sm shadow-sm">
          <div className="mb-1 text-[11px] text-muted-foreground">{tr("au.d_props.106")}</div>
          <div className="font-semibold">
            {kind === "escalate" ? tr("au.d_props.43") : ""}
            {preview(String(data["title"]))}
          </div>
          <div className="text-xs text-muted-foreground">
            {data["body"] ? preview(String(data["body"])) : tr("au.d_props.44")}
          </div>
          <div className="mt-1 text-[11px] text-primary">{tr("au.d_props.107")}</div>
        </div>
      )}
    </div>
  );
}

/** Allowed field changes per event (mirror of au_update_fields; the server stays the authority). */
const SET_FIELDS = lazy<
  Record<string, { field: string; label: string; values: [string, string][] }[]>
>(() => ({
  "adm.task.overdue": [
    {
      field: "priority",
      label: tr("au.d_props.45"),
      values: [["high", tr("au.d_props.46")]],
    },
  ],
  "ds.maintenance": [
    {
      field: "priority",
      label: tr("au.d_props.47"),
      values: [
        ["high", tr("au.d_props.46")],
        ["urgent", tr("au.d_props.48")],
      ],
    },
  ],
}));
const PRIOS = lazy<[string, string][]>(() => [
  ["low", tr("au.d_props.49")],
  ["normal", tr("au.d_props.50")],
  ["high", tr("au.d_props.46")],
  ["urgent", tr("au.d_props.48")],
]);
function OpsStep({
  kind,
  data,
  set,
  r,
  ev,
  org,
  schools,
  steps,
}: {
  kind: NodeKind;
  data: Record<string, unknown>;
  set: (d: Record<string, unknown>) => void;
  r: Any;
  ev: Any;
  org: string;
  schools: { id: string; name: string }[];
  steps: string[];
}) {
  useLang();
  const vars = ev ? condVars(r, ev.code) : [];
  const txt = (k: string, l: string, max = 120, rows = 1) => (
    <Field l={l}>
      {rows > 1 ? (
        <textarea
          className={inp}
          rows={rows}
          maxLength={max}
          value={String(data[k] ?? "")}
          onChange={(e) => set({ ...data, [k]: e.target.value })}
        />
      ) : (
        <input
          className={inp}
          maxLength={max}
          value={String(data[k] ?? "")}
          onChange={(e) => set({ ...data, [k]: e.target.value })}
        />
      )}
      <span className="flex flex-wrap gap-1 pt-1">
        {vars
          .filter((v) => v.type !== "uuid")
          .slice(0, 12)
          .map((v) => (
            <button
              type="button"
              key={v.key}
              className="rounded-full border px-2 py-0.5 text-[11px] hover:border-primary"
              onClick={() => set({ ...data, [k]: `${String(data[k] ?? "")}{{${v.key}}}` })}
            >
              + {v.label}
            </button>
          ))}
      </span>
    </Field>
  );
  const key = (
    <Field l={tr("au.d_props.51")} hint={tr("au.d_props.52")}>
      <input
        className={inp}
        maxLength={20}
        dir="ltr"
        value={String(data["key"] ?? "")}
        onChange={(e) => {
          const d = { ...data };
          const v = e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "");
          if (v) d["key"] = v;
          else delete d["key"];
          set(d);
        }}
      />
    </Field>
  );
  const nested = (k: string, l: string) => (
    <NestedSteps
      label={l}
      value={data[k] as Record<string, unknown>[] | undefined}
      onChange={(v) => {
        const d = { ...data };
        if (v?.length) d[k] = v;
        else delete d[k];
        set(d);
      }}
      org={org}
      ev={ev}
      schools={schools}
      steps={steps}
    />
  );
  const mk = String(data["kind"] ?? "school");
  const cats = useQuery({
    queryKey: ["mt-cats-au", org, mk],
    enabled: kind === "mt_request" && !!org,
    queryFn: async () =>
      (await rpc<Any[]>("mt_categories_list", { _org: org, _kind: mk })).filter((c) => !c.is_other),
  });
  const buses = useQuery({
    queryKey: ["mt-buses-au", org],
    enabled: kind === "mt_request" && mk === "bus" && !!org,
    queryFn: async () =>
      (await rpc<Any[]>("mt_buses_list", { _org: org })).filter(
        (b) => b.active && schools.some((s) => s.id === b.school_id),
      ),
  });
  const tpls = useQuery({
    queryKey: ["hr-letter-tpls", org],
    enabled: kind === "hr_letter" && !!org,
    queryFn: () => rpc<Any[]>("hr_letter_templates", { _org: org }),
  });
  if (kind === "mt_request")
    return (
      <div className="space-y-3">
        {key}
        <Field l={tr("au.d_props.53")}>
          <select
            className={selectCls("w-full")}
            value={mk}
            onChange={(e) => {
              const d: Record<string, unknown> = {
                ...data,
                kind: e.target.value,
              };
              delete d["category"];
              if (e.target.value === "bus") {
                delete d["place"];
                d["bus"] = ev?.code === "ds.api.buses" ? "record" : "";
              } else delete d["bus"];
              if (e.target.value === "school") delete d["kind"];
              set(d);
            }}
          >
            <option value="school">{tr("au.d_props.108")}</option>
            <option value="bus">{tr("au.d_props.109")}</option>
          </select>
        </Field>
        {mk === "bus" && (
          <Field l={tr("au.d_props.54")} hint={tr("au.d_props.55")}>
            <select
              className={selectCls("w-full")}
              value={String(data["bus"] ?? "")}
              onChange={(e) => set({ ...data, bus: e.target.value })}
            >
              <option value="">—</option>
              {ev?.code === "ds.api.buses" && (
                <option value="record">{tr("au.d_props.110")}</option>
              )}
              {(buses.data ?? []).map((b: Any) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                  {b.plate ? ` — ${b.plate}` : ""}
                </option>
              ))}
            </select>
          </Field>
        )}
        {txt("title", tr("au.d_props.56"))}
        {txt("description", tr("au.d_props.57"), 500, 3)}
        {mk === "school" && txt("place", tr("au.d_props.58"))}
        <Field l={tr("au.templates.63")}>
          <select
            className={selectCls("w-full")}
            value={String(data["category"] ?? "")}
            onChange={(e) => set({ ...data, category: e.target.value })}
          >
            <option value="">—</option>
            {(cats.data ?? []).map((c: Any) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {(cats.error || buses.error) && (
          <p role="alert" className="text-xs text-destructive">
            {tr("au.x.maintOptsFail")}
          </p>
        )}
        <Field l={tr("au.d_props.59")}>
          <select
            className={selectCls("w-full")}
            value={String(data["priority"] ?? "normal")}
            onChange={(e) => set({ ...data, priority: e.target.value })}
          >
            {PRIOS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field l={tr("au.d_props.60")} hint={tr("au.d_props.61")}>
          <RecipientGroups
            value={(data["assign"] as Group[] | undefined) ?? []}
            onChange={(v) => {
              const d = { ...data };
              if (v.length) d["assign"] = v;
              else delete d["assign"];
              set(d);
            }}
            org={org}
            ev={ev}
            schools={schools}
            steps={steps}
            forTask
          />
        </Field>
        {nested("on_fail", tr("au.d_props.62"))}
        <p className="text-xs text-muted-foreground">{tr("au.d_props.111")}</p>
      </div>
    );
  if (kind === "hr_letter")
    return (
      <div className="space-y-3">
        {key}
        <Field l={tr("au.d_props.63")}>
          <select
            className={selectCls("w-full")}
            value={String(data["template"] ?? "")}
            onChange={(e) => set({ ...data, template: e.target.value })}
          >
            <option value="">—</option>
            {(tpls.data ?? []).map((t: Any) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        {txt("purpose", tr("au.d_props.64"), 300)}
        <Field l={tr("au.d_props.65")}>
          <input
            className={inp}
            maxLength={200}
            value={String(data["addressee"] ?? "")}
            onChange={(e) => set({ ...data, addressee: e.target.value })}
          />
        </Field>
        {nested("on_fail", tr("au.d_props.62"))}
        <p className="text-xs text-muted-foreground">{tr("au.d_props.112")}</p>
      </div>
    );
  if (kind === "report") {
    const src = String(data["source"] ?? "");
    const sources = ((r?.events ?? []) as Any[]).filter(
      (e) => String(e.code).startsWith("ds.") && ["wired", "tested"].includes(e.status),
    );
    const fvars =
      src && src !== "rep.attendance_week" && src !== "doc"
        ? condVars(r, src).filter((v) => v.type !== "uuid")
        : [];
    const cur = (data["fields"] as string[] | undefined) ?? [];
    return (
      <div className="space-y-3">
        {key}
        {txt("title", src === "doc" ? tr("au.d_props.66") : tr("au.d_props.67"))}
        <Field l={tr("au.templates.64")}>
          <select
            className={selectCls("w-full")}
            value={src}
            onChange={(e) => {
              const d: Record<string, unknown> = {
                ...data,
                source: e.target.value,
              };
              delete d["fields"];
              delete d["filter"];
              set(d);
            }}
          >
            <option value="">—</option>
            <option value="doc">{tr("au.d_props.113")}</option>
            <option value="rep.attendance_week">{tr("au.d_props.114")}</option>
            {sources.map((e) => (
              <option key={e.code} value={e.code}>
                {e.label}
              </option>
            ))}
          </select>
        </Field>
        {src === "doc" && (
          <>
            {txt("body", tr("au.d_props.68"), 4000, 6)}
            <p className="text-xs text-muted-foreground">{tr("au.d_props.115")}</p>
          </>
        )}
        {fvars.length > 0 && (
          <Field l={tr("au.d_props.69")}>
            <span className="block max-h-40 space-y-1 overflow-auto rounded-md border p-2">
              {fvars.map((v) => {
                const on = cur.includes(v.key);
                return (
                  <label key={v.key} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && cur.length >= 12}
                      onChange={() =>
                        set({
                          ...data,
                          fields: on ? cur.filter((x) => x !== v.key) : [...cur, v.key],
                        })
                      }
                    />
                    {v.label}
                  </label>
                );
              })}
            </span>
          </Field>
        )}
        <Field l={tr("au.d_props.70")} hint={tr("au.d_props.71")}>
          <RecipientGroups
            value={(data["share"] as Group[] | undefined) ?? []}
            onChange={(v) => {
              const d = { ...data };
              if (v.length) d["share"] = v;
              else delete d["share"];
              set(d);
            }}
            org={org}
            ev={ev}
            schools={schools}
            steps={steps}
            forTask
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!data["notify"]}
            onChange={(e) => {
              const d = { ...data };
              if (e.target.checked) d["notify"] = true;
              else delete d["notify"];
              set(d);
            }}
          />
          {tr("au.d_props.116")}
        </label>
        {nested("on_fail", tr("au.d_props.62"))}
      </div>
    );
  }
  if (kind === "set") {
    const opts = SET_FIELDS[String(ev?.code ?? "")] ?? [];
    const f = opts.find((o) => o.field === data["field"]);
    return opts.length === 0 ? (
      <p className="text-sm text-muted-foreground">{tr("au.d_props.117")}</p>
    ) : (
      <div className="space-y-3">
        <Field l={tr("au.d_props.72")}>
          <select
            className={selectCls("w-full")}
            value={String(data["field"] ?? "")}
            onChange={(e) => set({ ...data, field: e.target.value, value: "" })}
          >
            <option value="">—</option>
            {opts.map((o) => (
              <option key={o.field} value={o.field}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        {f && (
          <Field l={tr("au.d_props.73")}>
            <select
              className={selectCls("w-full")}
              value={String(data["value"] ?? "")}
              onChange={(e) => set({ ...data, value: e.target.value })}
            >
              <option value="">—</option>
              {f.values.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        )}
        {nested("on_fail", tr("au.d_props.62"))}
      </div>
    );
  }
  // wait_until: record fields + live outputs of named earlier steps
  const outs = steps.flatMap((k) => [
    {
      key: `out_${k}_status`,
      label: tr("au.d_props.74", { k }),
      type: "status",
      options: null,
    },
    {
      key: `out_${k}_count`,
      label: tr("au.d_props.75", { k }),
      type: "number",
      options: null,
    },
  ]);
  const wv = [...vars, ...outs];
  return (
    <div className="space-y-3">
      {wv.length > 0 && (
        <CondEditor
          value={(data["when"] as Cond) ?? { all: [emptyLeaf(wv)] }}
          onChange={(c) => set({ ...data, when: c })}
          vars={wv}
          ops={(r?.operators ?? []) as Any[]}
        />
      )}
      <div className="flex gap-2">
        <Field l={tr("au.d_props.76")}>
          <input
            type="number"
            min={15}
            max={1440}
            className={inp}
            value={Number(data["every_minutes"] ?? 60)}
            onChange={(e) => set({ ...data, every_minutes: Number(e.target.value) })}
          />
        </Field>
        <Field l={tr("au.d_props.77")}>
          <input
            type="number"
            min={60}
            max={43200}
            className={inp}
            value={Number(data["max_minutes"] ?? 10080)}
            onChange={(e) => set({ ...data, max_minutes: Number(e.target.value) })}
          />
        </Field>
      </div>
      {nested("timeout", tr("au.d_props.78"))}
      <p className="text-xs text-muted-foreground">{tr("au.d_props.118")}</p>
    </div>
  );
}
