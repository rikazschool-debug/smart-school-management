import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { printReport } from "@/lib/export";
import { IMPACT, impactNeedsEvidence, type Visit } from "./work-model";
import { riyadhText, type SvMe } from "./model";
import {
  ANON_NOTE,
  ATTEND,
  NEED_STATUS,
  PLAN_STATUS,
  ENROLL,
  INTERNAL_CERT,
  MODE,
  OUTCOME_KIND,
  OUTCOME_STATE,
  outcomeLine,
  PROG_STATUS,
  validMeetingUrl,
  verifiedHours,
  type Feedback,
  type Outcome,
  type Program,
} from "./pd-model";
import { sv4 } from "./pd-api";
import { useUnsaved } from "./use-unsaved";
import type { PdData } from "./pd";
import { useT, tr } from "@/i18n";

const toIso = (local: string) => (local ? new Date(local + ":00+03:00").toISOString() : "");

export function PdPrograms({ me, d, fd, org }: { me: SvMe; d: PdData; fd: PdData; org: string }) {
  const tr = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canCreate = me.owner || me.schools.some((s) => s.principal) || me.live.length > 0;
  const cur = d.programs.find((p) => p.id === open);
  return (
    <div className="space-y-4">
      {cur ? (
        <ProgramDetail key={cur.id + cur.rev} p={cur} d={d} onBack={() => setOpen(null)} />
      ) : (
        <>
          {canCreate && !creating && (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              {tr("ws19.pd_programs.1")}
            </Button>
          )}
          {creating && <ProgramForm me={me} d={d} onDone={() => setCreating(false)} />}
          {!fd.programs.length ? (
            <EmptyState title={tr("ws19.pd_programs.2")} />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {fd.programs.map((p) => (
                <li key={p.id} className="rounded-lg border p-3">
                  <div className="flex justify-between gap-2">
                    <b>{p.title}</b>
                    <span className="text-xs">{PROG_STATUS[p.status]}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {tr("ws19.pd_programs.3", {
                      school: String(p.school),
                      p: String(MODE[p.mode]),
                      trainer_name: String(p.trainer_name),
                      length: String(p.sessions.filter((s) => s.status === "scheduled").length),
                    })}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => setOpen(p.id)}
                  >
                    {tr("ws19.pd_programs.4")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Meetings d={d} fd={fd} org={org} />
        </>
      )}
    </div>
  );
}

function ProgramForm({
  me,
  d,
  p,
  onDone,
}: {
  me: SvMe;
  d: PdData;
  p?: Program;
  onDone: () => void;
}) {
  const tr = useT();
  const qc = useQueryClient();
  const [v, setV] = useState({
    school_id: p?.school_id ?? (me.schools.length === 1 ? me.schools[0]!.id : ""),
    title: p?.title ?? "",
    objectives: p?.objectives ?? "",
    audience: p?.audience ?? "",
    trainer_name: p?.trainer_name ?? "",
    mode: p?.mode ?? "in_person",
    location: p?.location ?? "",
    meeting_url: p?.meeting_url ?? "",
    need_ids: p?.need_ids ?? ([] as string[]),
  });
  const guard = useUnsaved(!!v.title || !!v.objectives);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => {
    guard.changed();
    setV({ ...v, [k]: e.target.value });
  };
  const urlBad = v.mode !== "in_person" && v.meeting_url !== "" && !validMeetingUrl(v.meeting_url);
  async function save() {
    try {
      await sv4(
        "sv4_program_save",
        { _id: p?.id ?? null, _rev: p?.rev ?? null, _p: v },
        tr("ws19.pd_programs.5"),
      );
      guard.saved();
      void qc.invalidateQueries({ queryKey: ["sv4"] });
      onDone();
    } catch {
      /* kept */
    }
  }
  const needs = d.needs.filter(
    (n) => n.school_id === v.school_id && (n.status === "accepted" || n.status === "linked"),
  );
  return (
    <form
      aria-label={tr("ws19.pd_programs.1")}
      className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {!p && (
        <select
          aria-label={tr("ws19.pd_programs.6")}
          className={selectCls()}
          value={v.school_id}
          onChange={set("school_id")}
        >
          <option value="">{tr("ws19.pd_programs.7")}</option>
          {me.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      <Input
        aria-label={tr("ws19.pd_programs.8")}
        placeholder={tr("ws19.pd_programs.9")}
        value={v.title}
        onChange={set("title")}
      />
      <textarea
        aria-label={tr("ws19.pd_programs.10")}
        className="rounded border p-2 sm:col-span-2"
        rows={2}
        placeholder={tr("ws19.pd_programs.11")}
        value={v.objectives}
        onChange={set("objectives")}
      />
      <Input
        aria-label={tr("ws19.pd_programs.12")}
        placeholder={tr("ws19.pd_programs.12")}
        value={v.audience}
        onChange={set("audience")}
      />
      <Input
        aria-label={tr("ws19.pd_programs.13")}
        placeholder={tr("ws19.pd_programs.13")}
        value={v.trainer_name}
        onChange={set("trainer_name")}
      />
      <select
        aria-label={tr("ws19.pd_programs.14")}
        className={selectCls()}
        value={v.mode}
        onChange={set("mode")}
      >
        {Object.entries(MODE).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      {v.mode !== "virtual" && (
        <Input
          aria-label={tr("ws19.pd_programs.15")}
          placeholder={tr("ws19.pd_programs.15")}
          value={v.location}
          onChange={set("location")}
        />
      )}
      {v.mode !== "in_person" && (
        <>
          <Input
            aria-label={tr("ws19.pd_programs.16")}
            placeholder={tr("ws19.pd_programs.17")}
            value={v.meeting_url}
            onChange={set("meeting_url")}
          />
          {urlBad && (
            <p role="note" className="text-xs text-destructive">
              {tr("ws19.pd_programs.18")}
            </p>
          )}
        </>
      )}
      {needs.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-semibold">{tr("ws19.pd_programs.19")}</legend>
          {needs.map((n) => (
            <label key={n.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={v.need_ids.includes(n.id)}
                onChange={(e) =>
                  setV({
                    ...v,
                    need_ids: e.target.checked
                      ? [...v.need_ids, n.id]
                      : v.need_ids.filter((x) => x !== n.id),
                  })
                }
              />
              {n.teacher}: {n.domain}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={urlBad}>
          {tr("ws19.pd_programs.20")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => void guard.leave(onDone)}>
          {tr("ws19.pd_programs.21")}
        </Button>
      </div>
    </form>
  );
}

function ProgramDetail({ p, d, onBack }: { p: Program; d: PdData; onBack: () => void }) {
  const tr = useT();
  const qc = useQueryClient();
  const { user } = useSession();
  const refresh = () => qc.invalidateQueries({ queryKey: ["sv4"] });
  const [edit, setEdit] = useState(false);
  const [ses, setSes] = useState({ start: "", end: "" });
  const [nom, setNom] = useState("");
  const call = async (fn: string, args: Record<string, unknown>, msg: string) => {
    try {
      await sv4(fn, args, msg);
      void refresh();
    } catch {
      /* shown */
    }
  };
  async function act(action: "open" | "close" | "cancel") {
    const text =
      action === "cancel" ? await askText(tr("ws19.pd_programs.22"), { required: true }) : null;
    if (action === "cancel" && !text) return;
    await call(
      "sv4_program_act",
      { _id: p.id, _rev: p.rev, _action: action, _text: text },
      tr("ws19.pd_programs.23"),
    );
  }
  async function enroll(action: string, u: string | null, need = false) {
    const reason = need
      ? await askText(action === "excuse" ? tr("ws19.pd_programs.24") : tr("ws19.pd_programs.25"), {
          required: true,
        })
      : null;
    if (need && !reason) return;
    await call(
      "sv4_enroll",
      { _program: p.id, _user: u, _action: action, _reason: reason },
      tr("ws19.pd_programs.26"),
    );
  }
  const mine = p.enrollments.find((e) => e.user_id === user.id);
  const myHours = verifiedHours(p, user.id);
  const attended = myHours > 0;
  const teachers = d.teachers.filter(
    (t) =>
      t.school_id === p.school_id &&
      t.user_id &&
      !p.enrollments.some(
        (e) => e.user_id === t.user_id && (e.status === "registered" || e.status === "nominated"),
      ),
  );
  function certificate() {
    const rows = p.sessions
      .filter(
        (s) =>
          s.status === "scheduled" &&
          mine?.attendance.some((a) => a.session_id === s.id && a.status === "present"),
      )
      .map(
        (s) =>
          [
            `${riyadhText(s.starts_at).replace(tr("ws19.pd_programs.27"), "")} — ${(riyadhText(s.ends_at).split(tr("ws19.pd_programs.28")).pop() ?? "").replace(tr("ws19.pd_programs.27"), "")}`,
            Number(s.hours),
          ] as [string, number],
      );
    printReport(
      {
        title: INTERNAL_CERT(),
        school: p.school,
        filters: [],
        count: false,
        details: [
          tr("ws19.pd_programs.29", { p: String(mine?.name ?? "") }),
          tr("ws19.pd_programs.30", { title: String(p.title) }),
          tr("ws19.pd_programs.31", { trainer_name: String(p.trainer_name) }),
          tr("ws19.pd_programs.32", { p: String(MODE[p.mode]) }),
          tr("ws19.pd_programs.33", { length: String(rows.length) }),
        ],
        note: tr("ws19.pd_programs.34"),
      },
      [tr("ws19.pd_programs.35"), tr("ws19.pd_programs.36")],
      [...rows, [tr("ws19.pd_programs.37"), myHours]],
    );
  }
  return (
    <div className="space-y-3">
      <Button variant="ghost" onClick={onBack}>
        {tr("ws19.pd_programs.38")}
      </Button>
      <header className="rounded-lg border bg-card p-3">
        <h2 className="text-lg font-bold">{p.title}</h2>
        <p className="text-sm text-muted-foreground">
          {tr("ws19.pd_programs.39", {
            school: String(p.school),
            p: String(PROG_STATUS[p.status]),
            p2: String(MODE[p.mode]),
            trainer_name: String(p.trainer_name),
            p3: String(p.location ? ` · ${p.location}` : ""),
          })}
        </p>
        <p className="mt-1 text-sm">{p.objectives}</p>
        {p.audience && (
          <p className="text-xs">{tr("ws19.pd_programs.40", { audience: String(p.audience) })}</p>
        )}
        {p.cancel_reason && (
          <p className="text-sm text-destructive">
            {tr("ws19.pd_programs.41", {
              cancel_reason: String(p.cancel_reason),
            })}
          </p>
        )}
        {p.meeting_url && (
          <a
            className="mt-1 inline-flex items-center gap-1 text-sm text-primary underline"
            href={p.meeting_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="size-4" />
            {tr("ws19.pd_programs.16")}
          </a>
        )}
      </header>
      {p.can_manage && p.status !== "cancelled" && p.status !== "closed" && (
        <div className="flex flex-wrap gap-2">
          {p.status === "draft" && (
            <Button onClick={() => void act("open")}>{tr("ws19.pd_programs.42")}</Button>
          )}
          {p.status === "open" && (
            <Button variant="outline" onClick={() => void act("close")}>
              {tr("ws19.pd_programs.43")}
            </Button>
          )}
          <Button variant="outline" onClick={() => setEdit(!edit)}>
            {tr("ws19.pd_programs.44")}
          </Button>
          <Button variant="ghost" onClick={() => void act("cancel")}>
            {tr("ws19.pd_programs.45")}
          </Button>
        </div>
      )}
      {edit && (
        <ProgramForm
          me={{
            owner: false,
            forms_admin: false,
            schools: [],
            live: [],
            now: "",
          }}
          d={d}
          p={p}
          onDone={() => setEdit(false)}
        />
      )}
      {!p.can_manage && (
        <section className="rounded-lg border p-3 text-sm">
          <p>
            {tr("ws19.pd_programs.148", {
              p: String(mine ? ENROLL[mine.status] : tr("ws19.pd_programs.47")),
            })}{" "}
            <b>{myHours}</b>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {p.status === "open" && mine?.status !== "registered" && (
              <Button size="sm" onClick={() => void enroll("register", null)}>
                {tr("ws19.pd_programs.48")}
              </Button>
            )}
            {mine && (mine.status === "registered" || mine.status === "nominated") && (
              <Button size="sm" variant="outline" onClick={() => void enroll("excuse", null, true)}>
                {tr("ws19.pd_programs.49")}
              </Button>
            )}
            {attended && (
              <Button size="sm" variant="outline" onClick={certificate}>
                <Printer />
                {INTERNAL_CERT()}
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{tr("ws19.pd_programs.50")}</p>
        </section>
      )}
      <section aria-label={tr("ws19.pd_programs.51")} className="rounded-lg border p-3">
        <h3 className="mb-2 font-bold">{tr("ws19.pd_programs.51")}</h3>
        <ul className="space-y-1 text-sm">
          {p.sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              {tr("ws19.pd_programs.149", {
                p: String(riyadhText(s.starts_at)),
                p2: String(riyadhText(s.ends_at)),
                hours: String(s.hours),
                p3: String(
                  s.status === "cancelled"
                    ? tr("ws19.pd_programs.53", {
                        cancel_reason: String(s.cancel_reason),
                      })
                    : tr("ws19.pd_programs.54"),
                ),
              })}
              {p.can_manage && s.status === "scheduled" && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const r = await askText(tr("ws19.pd_programs.56"), {
                      required: true,
                    });
                    if (r)
                      await call(
                        "sv4_session_cancel",
                        { _id: s.id, _reason: r },
                        tr("ws19.pd_programs.57"),
                      );
                  }}
                >
                  {tr("ws19.pd_programs.55")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {p.can_manage && p.status !== "cancelled" && p.status !== "closed" && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input
              type="datetime-local"
              aria-label={tr("ws19.pd_programs.58")}
              value={ses.start}
              onChange={(e) => setSes({ ...ses, start: e.target.value })}
              className="w-56"
            />
            <Input
              type="datetime-local"
              aria-label={tr("ws19.pd_programs.59")}
              value={ses.end}
              onChange={(e) => setSes({ ...ses, end: e.target.value })}
              className="w-56"
            />
            <Button
              size="sm"
              disabled={!ses.start || !ses.end}
              onClick={async () => {
                await call(
                  "sv4_session_save",
                  {
                    _program: p.id,
                    _id: null,
                    _p: {
                      starts_at: toIso(ses.start),
                      ends_at: toIso(ses.end),
                    },
                  },
                  tr("ws19.pd_programs.61"),
                );
                setSes({ start: "", end: "" });
              }}
            >
              {tr("ws19.pd_programs.60")}
            </Button>
            <span className="text-xs text-muted-foreground">{tr("ws19.pd_programs.62")}</span>
          </div>
        )}
      </section>
      {p.can_manage && (
        <section
          aria-label={tr("ws19.pd_programs.63")}
          className="overflow-x-auto rounded-lg border p-3"
        >
          <h3 className="mb-2 font-bold">{tr("ws19.pd_programs.63")}</h3>
          {p.status !== "closed" && p.status !== "cancelled" && (
            <div className="mb-2 flex flex-wrap gap-2">
              <select
                aria-label={tr("ws19.pd_programs.64")}
                className={selectCls()}
                value={nom}
                onChange={(e) => setNom(e.target.value)}
              >
                <option value="">{tr("ws19.pd_programs.64")}</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.user_id!}>
                    {t.name}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={!nom}
                onClick={async () => {
                  await enroll("nominate", nom);
                  setNom("");
                }}
              >
                {tr("ws19.pd_programs.65")}
              </Button>
            </div>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-start">{tr("ws19.pd_programs.66")}</th>
                <th className="text-start">{tr("ws19.pd_programs.67")}</th>
                {p.sessions
                  .filter((s) => s.status === "scheduled")
                  .map((s, i) => (
                    <th key={s.id} className="text-start">
                      {tr("ws19.pd_programs.68", { p: String(i + 1) })}
                    </th>
                  ))}
                <th className="text-start">{tr("ws19.pd_programs.36")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {p.enrollments.map((e) => (
                <tr key={e.user_id} className="border-t">
                  <td>{e.name}</td>
                  <td>{ENROLL[e.status]}</td>
                  {p.sessions
                    .filter((s) => s.status === "scheduled")
                    .map((s) => {
                      const a = e.attendance.find((x) => x.session_id === s.id);
                      const started = new Date(s.starts_at) <= new Date();
                      return (
                        <td key={s.id}>
                          {(e.status === "registered" || e.status === "excused") && started ? (
                            <select
                              aria-label={tr("ws19.pd_programs.69", {
                                name: String(e.name),
                                p: String(riyadhText(s.starts_at)),
                              })}
                              className={selectCls()}
                              value={a?.status ?? ""}
                              onChange={(ev) =>
                                void call(
                                  "sv4_attend",
                                  {
                                    _session: s.id,
                                    _user: e.user_id,
                                    _status: ev.target.value,
                                  },
                                  tr("ws19.pd_programs.70"),
                                )
                              }
                            >
                              <option value="" disabled>
                                —
                              </option>
                              {Object.entries(ATTEND).map(([k, l]) => (
                                <option key={k} value={k}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {started ? "—" : tr("ws19.pd_programs.71")}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  <td>{verifiedHours(p, e.user_id)}</td>
                  <td>
                    {e.status !== "cancelled" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void enroll("cancel", e.user_id, true)}
                      >
                        {tr("ws19.pd_programs.72")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {attended && !p.can_manage && <FeedbackForms p={p} />}
      {p.can_manage && <FeedbackSummary p={p} />}
      <Outcomes p={p} />
    </div>
  );
}

type FForm = {
  id: string;
  title: string;
  version: number;
  source: { type: string; note?: string };
  spec: {
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        type: string;
        options?: string[];
        required?: boolean;
      }[];
    }[];
  };
} | null;
function FeedbackForms({ p }: { p: Program }) {
  const tr = useT();
  return (
    <section aria-label={tr("ws19.pd_programs.73")} className="space-y-3 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.pd_programs.74")}</h3>
      <p className="text-xs text-muted-foreground">{ANON_NOTE()}</p>
      {(["program_eval", "trainer_eval"] as const).map((k) => (
        <FeedbackOne key={k} p={p} kind={k} />
      ))}
    </section>
  );
}
function FeedbackOne({ p, kind }: { p: Program; kind: "program_eval" | "trainer_eval" }) {
  const tr = useT();
  const qc = useQueryClient();
  const done = p.my_feedback.includes(kind);
  const [a, setA] = useState<Record<string, string>>({});
  const [named, setNamed] = useState<"" | "yes" | "no">("");
  const f = useQuery({
    queryKey: ["sv4", "fform", p.id, kind],
    enabled: !done,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv4_feedback_form", {
        _program: p.id,
        _kind: kind,
      });
      if (r.error) throw r.error;
      return r.data as FForm;
    },
  });
  const label = kind === "program_eval" ? tr("ws19.pd_programs.75") : tr("ws19.pd_programs.76");
  if (done) return <p className="text-sm">{tr("ws19.pd_programs.77", { label: String(label) })}</p>;
  if (f.error) return <p className="text-sm text-destructive">{arabicError(f.error)}</p>;
  if (!f.data)
    return (
      <p className="text-sm text-muted-foreground">
        {label}: {f.isLoading ? "…" : tr("ws19.pd_programs.78")}
      </p>
    );
  const fields = f.data.spec.sections
    .flatMap((s) => s.fields)
    .filter((x) => x.key !== "program_ref" && x.key !== "trainer");
  async function save() {
    try {
      await sv4(
        "sv4_feedback_save",
        { _program: p.id, _kind: kind, _named: named === "yes", _answers: a },
        tr("ws19.pd_programs.79"),
      );
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* kept */
    }
  }
  return (
    <form
      aria-label={label}
      className="space-y-2 rounded border p-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-sm font-semibold">
        {tr("ws19.pd_programs.150", {
          label: String(label),
          title: String(f.data.title),
          version: String(f.data.version),
          p: String(f.data.source?.type === "internal" ? tr("ws19.pd_programs.81") : ""),
        })}
      </p>
      {fields.map((x) =>
        x.type === "select" ? (
          <label key={x.key} className="block text-sm">
            {x.label}
            <select
              aria-label={x.label}
              className={selectCls("mt-1 w-full")}
              value={a[x.key] ?? ""}
              onChange={(e) => setA({ ...a, [x.key]: e.target.value })}
            >
              <option value="">{tr("ws19.pd_programs.82")}</option>
              {x.options?.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label key={x.key} className="block text-sm">
            {x.label}
            <textarea
              aria-label={x.label}
              className="mt-1 w-full rounded border p-2"
              rows={2}
              value={a[x.key] ?? ""}
              onChange={(e) => setA({ ...a, [x.key]: e.target.value })}
            />
          </label>
        ),
      )}
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="font-semibold">{tr("ws19.pd_programs.83")}</legend>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={`named-${kind}`}
            checked={named === "yes"}
            onChange={() => setNamed("yes")}
          />
          {tr("ws19.pd_programs.84")}
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={`named-${kind}`}
            checked={named === "no"}
            onChange={() => setNamed("no")}
          />
          {tr("ws19.pd_programs.85")}
        </label>
      </fieldset>
      <Button type="submit" size="sm" disabled={!named}>
        {tr("ws19.pd_programs.86")}
      </Button>
    </form>
  );
}
function FeedbackSummary({ p }: { p: Program }) {
  const tr = useT();
  const q = useQuery({
    queryKey: ["sv4", "fsum", p.id],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv4_feedback_summary", { _program: p.id });
      if (r.error) throw r.error;
      return r.data as Feedback[];
    },
  });
  return (
    <section aria-label={tr("ws19.pd_programs.87")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.pd_programs.88")}</h3>
      {q.error && <p className="text-sm text-destructive">{arabicError(q.error)}</p>}
      {(q.data ?? []).map((s) => (
        <div key={s.kind} className="text-sm">
          <p className="font-semibold">
            {tr("ws19.pd_programs.151", {
              p: String(
                s.kind === "program_eval" ? tr("ws19.pd_programs.75") : tr("ws19.pd_programs.76"),
              ),
              p2: String(s.adopted ? "" : tr("ws19.pd_programs.90")),
              responses: String(s.responses),
              attendees: String(s.attendees),
              no_response: String(s.no_response),
            })}
          </p>
          {s.named.length > 0 && (
            <p className="text-xs">
              {tr("ws19.pd_programs.152", {
                p: String(s.named.join(tr("ws19.pd_programs.28"))),
              })}
            </p>
          )}
          {s.questions === null ? (
            <p className="text-xs text-muted-foreground">
              {s.hidden === "open" ? tr("ws19.pd_programs.92") : tr("ws19.pd_programs.93")}
            </p>
          ) : (
            <ul className="text-xs">
              {s.questions.map((x) => (
                <li key={x.key}>
                  {tr("ws19.pd_programs.94", {
                    label: String(x.label),
                    p: String(
                      Object.entries(x.counts)
                        .map(([o, n]) => `${o} ${n}`)
                        .join(" · "),
                    ),
                    unanswered: String(x.unanswered),
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">{tr("ws19.pd_programs.95")}</p>
    </section>
  );
}

function Outcomes({ p }: { p: Program }) {
  const tr = useT();
  const qc = useQueryClient();
  const { user } = useSession();
  const [v, setV] = useState({
    user: "",
    kind: "application",
    due: "",
    tool: "",
  });
  const call = async (fn: string, args: Record<string, unknown>, msg: string) => {
    try {
      await sv4(fn, args, msg);
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* shown */
    }
  };
  const attendees = p.enrollments.filter((e) => verifiedHours(p, e.user_id) > 0);
  if (!p.outcomes.length && !p.can_manage) return null;
  return (
    <section aria-label={tr("ws19.pd_programs.96")} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{tr("ws19.pd_programs.96")}</h3>
      <p className="text-xs text-muted-foreground">{tr("ws19.pd_programs.97")}</p>
      <ul className="space-y-2 text-sm">
        {p.outcomes.map((o) => (
          <OutcomeRow key={o.id} o={o} p={p} me={user.id} call={call} />
        ))}
      </ul>
      {p.can_manage && attendees.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={tr("ws19.pd_programs.98")}
            className={selectCls()}
            value={v.user}
            onChange={(e) => setV({ ...v, user: e.target.value })}
          >
            <option value="">{tr("ws19.pd_programs.66")}</option>
            {attendees.map((e) => (
              <option key={e.user_id} value={e.user_id}>
                {e.name}
              </option>
            ))}
          </select>
          <select
            aria-label={tr("ws19.pd_programs.99")}
            className={selectCls()}
            value={v.kind}
            onChange={(e) => setV({ ...v, kind: e.target.value })}
          >
            {Object.entries(OUTCOME_KIND).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <Input
            type="date"
            aria-label={tr("ws19.pd_programs.100")}
            className="w-40"
            value={v.due}
            onChange={(e) => setV({ ...v, due: e.target.value })}
          />
          {v.kind === "learning" && (
            <Input
              aria-label={tr("ws19.pd_programs.101")}
              placeholder={tr("ws19.pd_programs.101")}
              value={v.tool}
              onChange={(e) => setV({ ...v, tool: e.target.value })}
            />
          )}
          <Button
            size="sm"
            disabled={!v.user || !v.due}
            onClick={() =>
              void call(
                "sv4_outcome_plan",
                {
                  _program: p.id,
                  _user: v.user,
                  _kind: v.kind,
                  _due: v.due,
                  _tool: v.tool || null,
                },
                tr("ws19.pd_programs.103"),
              )
            }
          >
            {tr("ws19.pd_programs.102")}
          </Button>
        </div>
      )}
    </section>
  );
}
function OutcomeRow({
  o,
  p,
  me,
  call,
}: {
  o: Outcome;
  p: Program;
  me: string;
  call: (fn: string, a: Record<string, unknown>, m: string) => Promise<void>;
}) {
  const tr = useT();
  const [v, setV] = useState({
    evidence: "",
    pre: "",
    post: "",
    impact: "not_measured",
    note: "",
  });
  const canSubmit =
    o.state !== "verified" &&
    ((o.kind === "application" && o.user_id === me) ||
      (o.kind !== "application" && p.can_manage && o.user_id !== me));
  const blocked =
    o.kind === "impact"
      ? impactNeedsEvidence(v.impact, v.evidence)
      : o.kind === "application"
        ? v.evidence.trim().length < 3
        : !v.post.trim();
  return (
    <li className="rounded border p-2" data-outcome={`${o.kind}:${o.state}`}>
      <p>
        <b>{OUTCOME_KIND[o.kind]}</b>{" "}
        {tr("ws19.pd_programs.153", {
          name: String(o.name),
          due: String(o.due),
          p: String(OUTCOME_STATE[o.state]),
          p2: String(
            o.verifier ? tr("ws19.pd_programs.105", { verifier: String(o.verifier) }) : "",
          ),
        })}
      </p>
      <p className="text-xs">
        {outcomeLine(o)}
        {o.tool ? tr("ws19.pd_programs.106", { tool: String(o.tool) }) : ""}
      </p>
      {canSubmit && (
        <div className="mt-1 flex flex-wrap gap-2">
          {o.kind === "learning" && (
            <>
              <Input
                aria-label={tr("ws19.pd_programs.107")}
                placeholder={tr("ws19.pd_programs.108")}
                value={v.pre}
                onChange={(e) => setV({ ...v, pre: e.target.value })}
                className="w-32"
              />
              <Input
                aria-label={tr("ws19.pd_programs.109")}
                placeholder={tr("ws19.pd_programs.110")}
                value={v.post}
                onChange={(e) => setV({ ...v, post: e.target.value })}
                className="w-32"
              />
            </>
          )}
          {o.kind === "impact" && (
            <select
              aria-label={tr("ws19.pd_programs.111")}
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
          )}
          {o.kind !== "learning" && (
            <Input
              aria-label={tr("ws19.pd_programs.112")}
              placeholder={
                o.kind === "application" ? tr("ws19.pd_programs.113") : tr("ws19.pd_programs.114")
              }
              value={v.evidence}
              onChange={(e) => setV({ ...v, evidence: e.target.value })}
            />
          )}
          <Button
            size="sm"
            disabled={blocked}
            onClick={() =>
              void call(
                "sv4_outcome_submit",
                { _id: o.id, _rev: o.rev, _p: v },
                tr("ws19.pd_programs.116"),
              )
            }
          >
            {tr("ws19.pd_programs.115")}
          </Button>
        </div>
      )}
      {p.can_manage && o.state === "submitted" && o.user_id !== me && (
        <Button
          size="sm"
          variant="outline"
          className="mt-1"
          onClick={() =>
            void call(
              "sv4_outcome_verify",
              { _id: o.id, _rev: o.rev, _note: null },
              tr("ws19.pd_programs.118"),
            )
          }
        >
          {tr("ws19.pd_programs.117")}
        </Button>
      )}
    </li>
  );
}

function Meetings({ d, fd, org }: { d: PdData; fd: PdData; org: string }) {
  const tr = useT();
  const qc = useQueryClient();
  const [link, setLink] = useState<{ m: string; kind: string; ref: string }>({
    m: "",
    kind: "plan",
    ref: "",
  });
  const visits = useQuery({
    queryKey: ["sv3-visits", org],
    enabled: fd.meetings.length > 0,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_visit_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as Visit[];
    },
  });
  const all = [
    ...d.plans.map((p) => ({
      kind: "plan",
      id: p.id,
      school: p.school_id,
      name: tr("ws19.pd_programs.119", {
        teacher: String(p.teacher),
        version: String(p.version),
        p: String(PLAN_STATUS[p.status] ?? p.status),
        p2: String(p.id.slice(0, 4)),
      }),
    })),
    ...d.needs.map((n) => ({
      kind: "need",
      id: n.id,
      school: n.school_id,
      name: tr("ws19.pd_programs.120", {
        teacher: String(n.teacher),
        domain: String(n.domain),
        p: String(NEED_STATUS[n.status] ?? n.status),
        p2: String(n.id.slice(0, 4)),
      }),
    })),
    ...(visits.data ?? []).map((v) => ({
      kind: "visit",
      id: v.id,
      school: v.school_id,
      name: tr("ws19.pd_programs.121", {
        teacher: String(v.teacher),
        p: String(riyadhText(v.starts_at)),
      }),
    })),
    ...d.programs.map((g) => ({
      kind: "program",
      id: g.id,
      school: g.school_id,
      name: tr("ws19.pd_programs.122", { title: String(g.title) }),
    })),
  ];
  const mSchool = fd.meetings.find((m) => m.id === link.m)?.school_id;
  const refs = all.filter((r) => r.kind === link.kind && (!mSchool || r.school === mSchool));
  const nameOf = (k: string, id: string) =>
    all.find((r) => r.kind === k && r.id === id)?.name ??
    (
      {
        plan: tr("ws19.pd_programs.123"),
        need: tr("ws19.pd_programs.124"),
        visit: tr("ws19.pd_programs.125"),
        program: tr("ws19.pd_programs.126"),
      } as Record<string, string>
    )[k] + tr("ws19.pd_programs.127");
  async function save() {
    try {
      await sv4(
        "sv4_meeting_link",
        { _meeting: link.m, _kind: link.kind, _ref: link.ref },
        tr("ws19.pd_programs.128"),
      );
      setLink({ ...link, ref: "" });
      void qc.invalidateQueries({ queryKey: ["sv4"] });
    } catch {
      /* shown */
    }
  }
  return (
    <section aria-label={tr("ws19.pd_programs.129")} className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{tr("ws19.pd_programs.130")}</h3>
        <Link to="/app/admin/meetings" className="text-sm text-primary underline">
          {tr("ws19.pd_programs.131")}
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">{tr("ws19.pd_programs.132")}</p>
      {!fd.meetings.length ? (
        <p className="text-sm text-muted-foreground">{tr("ws19.pd_programs.133")}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {fd.meetings.map((m) => (
            <li key={m.id} className="rounded border p-2">
              <b>{m.title}</b>{" "}
              {tr("ws19.pd_programs.154", {
                p: String(riyadhText(m.starts_at)),
                p2: String(
                  m.minutes
                    ? m.minutes.status === "confirmed"
                      ? tr("ws19.pd_programs.135", {
                          version: String(m.minutes.version),
                        })
                      : tr("ws19.pd_programs.136")
                    : tr("ws19.pd_programs.137"),
                ),
              })}
              <ul className="text-xs">
                {m.tasks.map((t) => (
                  <li key={t.id}>
                    {tr("ws19.pd_programs.155", {
                      title: String(t.title),
                      assignee: String(t.assignee),
                      p: String(t.due ?? "—"),
                      p2: String(
                        t.status === "done"
                          ? tr("ws19.pd_programs.139")
                          : tr("ws19.pd_programs.140"),
                      ),
                    })}
                  </li>
                ))}
              </ul>
              {m.links.length > 0 && (
                <ul
                  aria-label={tr("ws19.pd_programs.141", {
                    title: String(m.title),
                  })}
                  className="text-xs"
                >
                  {m.links.map((l) => (
                    <li key={l.kind + l.ref_id}>
                      {tr("ws19.pd_programs.142", {
                        p: String(nameOf(l.kind, l.ref_id)),
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {fd.meetings.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={tr("ws19.pd_programs.143")}
            className={selectCls("min-w-0 max-w-full")}
            value={link.m}
            onChange={(e) => setLink({ ...link, m: e.target.value })}
          >
            <option value="">{tr("ws19.pd_programs.143")}</option>
            {fd.meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <select
            aria-label={tr("ws19.pd_programs.144")}
            className={selectCls()}
            value={link.kind}
            onChange={(e) => setLink({ ...link, kind: e.target.value, ref: "" })}
          >
            <option value="plan">{tr("ws19.pd_programs.123")}</option>
            <option value="need">{tr("ws19.pd_programs.124")}</option>
            <option value="visit">{tr("ws19.pd_programs.125")}</option>
            <option value="program">{tr("ws19.pd_programs.126")}</option>
          </select>
          <select
            aria-label={tr("ws19.pd_programs.145")}
            className={selectCls("w-full min-w-0 sm:w-auto sm:max-w-md")}
            value={link.ref}
            onChange={(e) => setLink({ ...link, ref: e.target.value })}
          >
            <option value="">{tr("ws19.pd_programs.146")}</option>
            {refs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={!link.m || !link.ref} onClick={() => void save()}>
            {tr("ws19.pd_programs.147")}
          </Button>
        </div>
      )}
    </section>
  );
}
