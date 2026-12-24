import { RsvpActions } from "@/components/admin/rsvp";
import { PeoplePicker } from "@/components/people-picker";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { ask, askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { MeetingForm } from "@/components/admin/meeting-form";
import {
  AdminFiles,
  MEETING_STATUS,
  PRIORITY,
  Pill,
  RSVP,
  TASK_STATUS,
  Timeline,
  fmt,
  riyadhDate,
  riyadhTime,
  riyadhToday,
} from "@/components/admin/shared";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/admin/meetings/$id")({
  head: () => ({
    meta: [
      { title: "تفاصيل الاجتماع | ركاز" },
      { name: "description", content: "الدعوة والحضور والمحضر والقرارات" },
    ],
  }),
  component: Page,
});

function Page() {
  const { active } = useSession();
  if (active?.role === "org_owner" && !active.schoolId)
    return <Meeting school={null} ctx={active} />;
  // invited guardians (category invitations) open the invite; the database decides what they can read
  if (active?.role === "guardian") return <Meeting school={active.schoolId} ctx={active} />;
  return (
    <RequireSchool nav="meetings">
      {(ctx) => <Meeting school={ctx.schoolId} ctx={ctx} />}
    </RequireSchool>
  );
}

function Meeting({ school, ctx }: { school: string | null; ctx: AppContext }) {
  const tt = useT();
  const { id } = Route.useParams();
  const { user } = useSession();
  const me = user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["adm-meeting", id],
    queryFn: async () => {
      const { data, error } = await db
        .from("adm_meetings" as never)
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const [mem, ps, mins] = await Promise.all([
        db
          .from("adm_meeting_members" as never)
          .select("*")
          .eq("meeting_id", id),
        db.rpc("adm_party_names" as never, { _entity: "meeting", _id: id } as never),
        db
          .from("adm_minutes" as never)
          .select("*")
          .eq("meeting_id", id)
          .order("version", { ascending: false }),
      ]);
      const names = Object.fromEntries(
        ((ps.data ?? []) as Row[]).map((p) => [p.user_id, p.full_name]),
      );
      return {
        m: data as Row,
        members: (mem.data ?? []) as Row[],
        names,
        minutes: (mins.data ?? []) as Row[],
      };
    },
  });
  const conflicts = useQuery({
    enabled:
      !!q.data && q.data.m.organizer === me && ["draft", "scheduled"].includes(q.data.m.status),
    queryKey: ["adm-meeting-conf", id, q.data?.m.rev],
    queryFn: async () =>
      ((await db.rpc("adm_meeting_conflicts" as never, { _id: id } as never)).data ?? []) as Row[],
  });
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  if (!q.data) return <ErrorState message={tt("w28.1900")} />;
  const { m, members, names, minutes } = q.data;
  const nm = (u: string) => names[u] ?? tt("w28.276");
  const organizer = m.organizer === me;
  const writer = organizer || m.minutes_writer === me;
  const mine = members.find((x) => x.user_id === me);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["adm-meeting", id] });
    qc.invalidateQueries({ queryKey: ["adm-events", "meeting", id] });
    qc.invalidateQueries({ queryKey: ["adm-meetings"] });
    qc.invalidateQueries({ queryKey: ["adm-decisions"] });
  };
  async function run(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    const { error } = await db.rpc(fn as never, args as never);
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      if (String(error.message).includes("نافذة أخرى")) refresh();
      return false;
    }
    toast.success(ok);
    refresh();
    return true;
  }
  if (editing)
    return (
      <div className="space-y-4">
        <PageHeader title={tt("w28.1901")} />
        <MeetingForm
          school={school}
          ctx={ctx}
          me={me}
          meeting={m}
          members={members.map((x) => x.user_id)}
          onCancel={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            refresh();
          }}
        />
      </div>
    );
  const started = Date.parse(m.starts_at) - 15 * 60e3 <= Date.now();
  return (
    <div className="space-y-6">
      <PageHeader
        title={m.title}
        desc={tt("w28.1902", {
          p0: riyadhDate(m.starts_at),
          p1: riyadhTime(m.starts_at),
          p2: riyadhTime(new Date(Date.parse(m.starts_at) + m.duration_min * 60e3).toISOString()),
          duration_min: m.duration_min,
          p4: m.location ? ` · ${m.location}` : "",
        })}
        action={
          <div className="flex flex-wrap gap-2">
            <Pill tone={m.status === "cancelled" ? "muted" : m.status === "held" ? "ok" : "warn"}>
              {m.live_status === "live"
                ? tt("w28.99")
                : m.live_status === "ended"
                  ? tt("w28.100")
                  : MEETING_STATUS[m.status]}
            </Pill>
            <Pill>{m.mode === "virtual" ? tt("w28.92") : tt("w28.13")}</Pill>
            {m.scope === "org" && <Pill>{tt("w28.93")}</Pill>}
            {m.privacy === "restricted" && <Pill tone="bad">{tt("w28.94")}</Pill>}
          </div>
        }
      />
      {m.mode === "virtual" &&
        m.status === "scheduled" &&
        m.live_status !== "ended" &&
        (organizer || (mine && !mine.banned)) && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-primary bg-accent p-4">
            <p className="text-sm">
              {m.live_status === "live"
                ? tt("w28.1903")
                : organizer
                  ? tt("w28.1904")
                  : tt("w28.1905")}
            </p>
            <Button asChild className="min-h-11">
              <Link to="/app/admin/room/$id" params={{ id }}>
                {m.live_status === "live"
                  ? tt("w28.182")
                  : organizer
                    ? tt("w28.1906")
                    : tt("w28.1907")}
              </Link>
            </Button>
          </div>
        )}
      {m.status === "cancelled" && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {tt("w28.1908")} {m.cancel_reason}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-3 rounded-xl border bg-card p-4 md:col-span-2">
          {m.purpose && (
            <p className="text-sm">
              <b>{tt("w28.1909")}</b> {m.purpose}
            </p>
          )}
          {m.agenda && (
            <div className="text-sm">
              <b>{tt("w28.11")}</b>
              <p className="whitespace-pre-wrap">{m.agenda}</p>
            </div>
          )}
          {m.link && (
            <p className="text-sm">
              <b>{tt("w28.1910")}</b>{" "}
              <a
                href={m.link}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
                dir="ltr"
              >
                {m.link}
              </a>
            </p>
          )}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted-foreground">{tt("w28.80")}</dt>
            <dd>{nm(m.organizer)}</dd>
            <dt className="text-muted-foreground">{tt("w28.30")}</dt>
            <dd>{nm(m.minutes_writer ?? m.organizer)}</dd>
          </dl>
          <div>
            <p className="mb-1 font-semibold">
              {tt("w28.1911")}
              {members.length})
            </p>
            <ul className="space-y-1 text-sm">
              {members.map((x) => (
                <li key={x.user_id} className="flex flex-wrap items-center gap-2">
                  {nm(x.user_id)}
                  {m.needs_rsvp && (
                    <Pill
                      tone={
                        x.rsvp === "accepted"
                          ? "ok"
                          : x.rsvp === "declined" || x.rsvp === "rejected"
                            ? "bad"
                            : "muted"
                      }
                    >
                      {RSVP[x.rsvp]}
                    </Pill>
                  )}
                  {x.rsvp_note && (
                    <span className="text-xs text-muted-foreground">{x.rsvp_note}</span>
                  )}
                  {x.attended !== null && (
                    <Pill tone={x.attended ? "ok" : "bad"}>
                      {x.attended ? tt("w28.1912") : tt("w28.1913")}
                    </Pill>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {organizer && (conflicts.data?.length ?? 0) > 0 && (
            <div className="rounded-lg bg-accent p-3 text-sm">
              <p className="font-medium">{tt("w28.1914")}</p>
              <ul>
                {conflicts.data!.map((c) => (
                  <li key={c.user_id}>
                    {c.full_name}: {c.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="space-y-2 rounded-xl border bg-card p-4">
          <p className="font-semibold">{tt("w28.401")}</p>
          {organizer && ["draft", "scheduled"].includes(m.status) && (
            <Button className="w-full" variant="outline" onClick={() => setEditing(true)}>
              {tt("w28.249")}
            </Button>
          )}
          {organizer && m.status === "draft" && !preview && (
            <Button className="w-full" onClick={() => setPreview(true)}>
              {tt("w28.1915")}
            </Button>
          )}
          {organizer && m.status === "draft" && preview && (
            <div className="space-y-2 rounded-lg border-2 border-primary p-2 text-sm">
              <p>
                {tt("w28.1916")} {members.length} {tt("w28.1917")}{" "}
                {members.map((x) => nm(x.user_id)).join(tt("w28.443")) || "—"}.
              </p>
              {(conflicts.data?.length ?? 0) > 0 && (
                <p className="text-destructive">
                  {conflicts.data!.length} {tt("w28.1918")}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    if (await run("adm_meeting_send", { _id: id, _rev: m.rev }, tt("w28.264")))
                      setPreview(false);
                  }}
                >
                  {tt("w28.1919")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPreview(false)}>
                  {tt("w28.185")}
                </Button>
              </div>
            </div>
          )}
          {organizer && ["draft", "scheduled"].includes(m.status) && (
            <Button
              className="w-full"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                const r = await askText(tt("w28.1920"), { required: true });
                if (r)
                  run("adm_meeting_cancel", { _id: id, _reason: r, _rev: m.rev }, tt("w28.1921"));
              }}
            >
              {tt("w28.1922")}
            </Button>
          )}
          {mine && m.status === "scheduled" && m.needs_rsvp && (
            <RsvpActions meetingId={id} current={mine.rsvp} onDone={() => qc.invalidateQueries()} />
          )}
          <p className="text-xs text-muted-foreground">{tt("w28.1923")}</p>
        </div>
      </div>
      {writer && ["scheduled", "held"].includes(m.status) && started && (
        <Attendance
          members={members}
          nm={nm}
          busy={busy}
          onSave={(marks) =>
            run("adm_meeting_attendance", { _id: id, _marks: marks }, tt("w28.1924"))
          }
        />
      )}
      {["scheduled", "held"].includes(m.status) && (
        <Minutes
          meetingId={id}
          minutes={minutes}
          members={members}
          organizerId={m.organizer}
          nm={nm}
          writer={writer}
          organizer={organizer}
          onChange={refresh}
        />
      )}
      <Decisions
        meetingId={id}
        school={m.school_id}
        cross={m.scope === "org"}
        orgId={m.org_id}
        organizer={organizer && ["scheduled", "held"].includes(m.status)}
      />
      <AdminFiles
        entity="meeting"
        id={id}
        userId={me}
        canAdd={writer && m.status !== "cancelled"}
        title={tt("w28.1925")}
      />
      <section>
        <h2 className="mb-2 font-semibold">{tt("w28.1926")}</h2>
        <Timeline entity="meeting" id={id} />
      </section>
    </div>
  );
}

function Attendance({
  members,
  nm,
  busy,
  onSave,
}: {
  members: Row[];
  nm: (u: string) => string;
  busy: boolean;
  onSave: (m: Row[]) => void;
}) {
  const tt = useT();
  const [marks, setMarks] = useState<Record<string, boolean | null>>(() =>
    Object.fromEntries(members.map((x) => [x.user_id, x.attended])),
  );
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{tt("w28.1927")}</h2>
      <ul className="space-y-1 text-sm">
        {members.map((x) => (
          <li key={x.user_id} className="flex flex-wrap items-center gap-3">
            {nm(x.user_id)} <span className="text-xs text-muted-foreground">({RSVP[x.rsvp]})</span>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name={"a" + x.user_id}
                checked={marks[x.user_id] === true}
                onChange={() => setMarks({ ...marks, [x.user_id]: true })}
              />
              {tt("w28.1912")}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name={"a" + x.user_id}
                checked={marks[x.user_id] === false}
                onChange={() => setMarks({ ...marks, [x.user_id]: false })}
              />
              {tt("w28.1913")}
            </label>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        disabled={busy}
        onClick={() =>
          onSave(
            Object.entries(marks)
              .filter(([, v]) => v !== null && v !== undefined)
              .map(([user_id, attended]) => ({ user_id, attended })),
          )
        }
      >
        {tt("w28.1928")}
      </Button>
    </section>
  );
}

function Minutes({
  meetingId,
  minutes,
  members,
  organizerId,
  nm,
  writer,
  organizer,
  onChange,
}: {
  meetingId: string;
  minutes: Row[];
  members: Row[];
  organizerId: string;
  nm: (u: string) => string;
  writer: boolean;
  organizer: boolean;
  onChange: () => void;
}) {
  const tt = useT();
  const draft = minutes.find((x) => x.status === "draft");
  const confirmed = minutes.filter((x) => x.status === "confirmed");
  const base = draft ?? confirmed[0];
  const people = [organizerId, ...members.map((x) => x.user_id)];
  const [open, setOpen] = useState(false);
  const init = () => ({
    topics: ((base?.topics as Row[] | undefined)?.length
      ? (base!.topics as Row[])
      : [{ title: "", discussion: "" }]
    ).map((t) => ({ title: t.title ?? "", discussion: t.discussion ?? "" })),
    present: (base?.present as string[] | undefined)?.length
      ? (base!.present as string[])
      : members.filter((x) => x.attended).map((x) => x.user_id),
    absent: (base?.absent as string[] | undefined)?.length
      ? (base!.absent as string[])
      : members
          .filter((x) => x.attended === false || x.rsvp === "declined" || x.rsvp === "rejected")
          .map((x) => x.user_id),
    notes: base?.notes ?? "",
    change_note: draft?.change_note ?? "",
  });
  const [d, setD] = useState(init);
  const startEdit = () => {
    setD(init());
    setOpen(true);
  };
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await db.rpc(
      "adm_minutes_save" as never,
      {
        _meeting: meetingId,
        _d: { ...d, topics: d.topics.filter((t) => t.title.trim()) },
        _rev: draft?.rev ?? null,
      } as never,
    );
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tt("w28.1929"));
    onChange();
  }
  async function confirm() {
    if (!draft || !(await ask(tt("w28.1930")))) return;
    const { error } = await db.rpc(
      "adm_minutes_confirm" as never,
      { _id: draft.id, _rev: draft.rev } as never,
    );
    if (error) return void toast.error(arabicError(error));
    toast.success(tt("w28.1931"));
    setOpen(false);
    onChange();
  }
  const toggle = (k: "present" | "absent", u: string, on: boolean) =>
    setD({ ...d, [k]: on ? [...d[k], u] : d[k].filter((x) => x !== u) });
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{tt("w28.1932")}</h2>
        {draft && (
          <Pill tone="warn">
            {tt("w28.1933")} {draft.version}
          </Pill>
        )}
        {writer && !open && (
          <Button size="sm" variant="outline" className="ms-auto" onClick={startEdit}>
            {draft ? tt("w28.1934") : confirmed.length ? tt("w28.1935") : tt("w28.1936")}
          </Button>
        )}
      </div>
      {!minutes.length && !open && (
        <p className="text-sm text-muted-foreground">{tt("w28.1937")}</p>
      )}
      {open && writer && (
        <div className="space-y-2 rounded-lg border p-3">
          {confirmed.length > 0 && !draft && (
            <div>
              <Label htmlFor="cn">{tt("w28.1938")}</Label>
              <Input
                id="cn"
                value={d.change_note}
                onChange={(e) => setD({ ...d, change_note: e.target.value })}
              />
            </div>
          )}
          {d.topics.map((t, k) => (
            <div key={k} className="space-y-1 rounded-md border p-2">
              <Input
                aria-label={tt("w28.1939", { p0: k + 1 })}
                placeholder={tt("w28.1940")}
                value={t.title}
                onChange={(e) =>
                  setD({
                    ...d,
                    topics: d.topics.map((x, j) => (j === k ? { ...x, title: e.target.value } : x)),
                  })
                }
              />
              <Textarea
                aria-label={tt("w28.1941", { p0: k + 1 })}
                placeholder={tt("w28.1942")}
                value={t.discussion}
                onChange={(e) =>
                  setD({
                    ...d,
                    topics: d.topics.map((x, j) =>
                      j === k ? { ...x, discussion: e.target.value } : x,
                    ),
                  })
                }
              />
            </div>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setD({
                ...d,
                topics: [...d.topics, { title: "", discussion: "" }],
              })
            }
          >
            {tt("w28.1943")}
          </Button>
          <div className="grid gap-2 md:grid-cols-2">
            <div>
              <p className="text-sm font-medium">{tt("w28.1944")}</p>
              {people.map((u) => (
                <label key={u} className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={d.present.includes(u)}
                    onChange={(e) => toggle("present", u, e.target.checked)}
                  />
                  {nm(u)}
                </label>
              ))}
            </div>
            <div>
              <p className="text-sm font-medium">{tt("w28.1945")}</p>
              {people.map((u) => (
                <label key={u} className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={d.absent.includes(u)}
                    onChange={(e) => toggle("absent", u, e.target.checked)}
                  />
                  {nm(u)}
                </label>
              ))}
            </div>
          </div>
          <Textarea
            aria-label={tt("w28.383")}
            placeholder={tt("w28.1946")}
            value={d.notes}
            onChange={(e) => setD({ ...d, notes: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={save}>
              {tt("w28.1947")}
            </Button>
            {organizer && draft && (
              <Button size="sm" variant="outline" onClick={confirm}>
                {tt("w28.1948")}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              {tt("w28.86")}
            </Button>
          </div>
          {!organizer && <p className="text-xs text-muted-foreground">{tt("w28.1949")}</p>}
        </div>
      )}
      {organizer && draft && !open && (
        <Button size="sm" onClick={confirm}>
          {tt("w28.1950")} {draft.version}
        </Button>
      )}
      {[...(draft && writer ? [draft] : []), ...confirmed].map((x) => (
        <details key={x.id} open={x === base} className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            {tt("w28.1872")} {x.version} —{" "}
            {x.status === "confirmed"
              ? tt("w28.1951", {
                  p0: fmt(x.confirmed_at),
                  p1: nm(x.confirmed_by),
                })
              : tt("w28.202")}{" "}
            {tt("w28.1952")} {nm(x.written_by)} {fmt(x.saved_at)}
          </summary>
          {x.change_note && (
            <p className="mt-1 rounded bg-accent p-1">
              {tt("w28.1953")} {x.change_note}
            </p>
          )}
          <ol className="mt-2 list-decimal space-y-1 pe-5">
            {(x.topics as Row[]).map((t, k) => (
              <li key={k}>
                <b>{t.title}</b>
                {t.discussion ? ` — ${t.discussion}` : ""}
              </li>
            ))}
          </ol>
          <p className="mt-1">
            {tt("w28.1954")} {(x.present as string[]).map(nm).join(tt("w28.443")) || "—"}
          </p>
          <p>
            {tt("w28.1955")} {(x.absent as string[]).map(nm).join(tt("w28.443")) || "—"}
          </p>
          {x.notes && <p className="whitespace-pre-wrap">{x.notes}</p>}
        </details>
      ))}
    </section>
  );
}

function Decisions({
  meetingId,
  school,
  cross,
  orgId,
  organizer,
}: {
  meetingId: string;
  school: string;
  cross: boolean;
  orgId: string;
  organizer: boolean;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const [branch, setBranch] = useState(school);
  const branches = useQuery({
    enabled: cross && organizer,
    queryKey: ["org-schools", orgId],
    queryFn: async () =>
      ((await db.from("schools").select("id, name").eq("org_id", orgId).order("name")).data ??
        []) as Row[],
  });
  const q = useQuery({
    queryKey: ["adm-decisions", "meeting", meetingId],
    queryFn: async () =>
      ((
        await db.rpc(
          "adm_decision_list" as never,
          {
            _school: school,
            _scope: "all",
            _meeting: meetingId,
            _q: null,
            _status: null,
            _limit: 100,
            _offset: 0,
          } as never,
        )
      ).data ?? []) as Row[],
  });
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [d, setD] = useState({
    body: "",
    assignee: "",
    due_date: "",
    priority: "normal",
  });
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!d.body.trim() || !d.assignee || !d.due_date) return void toast.error(tt("w28.1956"));
    setBusy(true);
    const { error } = await db.rpc(
      "adm_decision_create" as never,
      {
        _meeting: meetingId,
        _d: { ...d, school_id: branch },
        _client: clientId,
      } as never,
    );
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tt("w28.1957"));
    setD({ body: "", assignee: "", due_date: "", priority: "normal" });
    setClientId(crypto.randomUUID());
    qc.invalidateQueries({ queryKey: ["adm-decisions"] });
    qc.invalidateQueries({ queryKey: ["adm-events", "meeting", meetingId] });
  }
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{tt("w28.1958")}</h2>
      <p className="text-xs text-muted-foreground">{tt("w28.1959")}</p>
      {!q.data?.length ? (
        <p className="text-sm text-muted-foreground">{tt("w28.1960")}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {q.data.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
              <Link
                to="/app/admin/tasks/$id"
                params={{ id: x.task_id }}
                className="font-medium text-primary hover:underline"
              >
                {x.body}
              </Link>
              <span className="text-muted-foreground">
                {x.assignee_name} · {x.due_date} · {PRIORITY[x.priority]}
              </span>
              <Pill tone={x.status === "done" ? "ok" : x.status === "cancelled" ? "muted" : "warn"}>
                {TASK_STATUS[x.status]}
              </Pill>
              {x.overdue && <Pill tone="bad">{tt("w28.545")}</Pill>}
            </li>
          ))}
        </ul>
      )}
      {organizer && (
        <div className="grid gap-2 rounded-lg border p-3 md:grid-cols-4">
          <div className="md:col-span-4">
            <Label htmlFor="dc-b">{tt("w28.1961")}</Label>
            <Textarea
              id="dc-b"
              value={d.body}
              onChange={(e) => setD({ ...d, body: e.target.value })}
            />
          </div>
          {cross && (
            <div>
              <Label htmlFor="dc-s">{tt("w28.1962")}</Label>
              <select
                id="dc-s"
                className={selectCls("w-full")}
                value={branch}
                onChange={(e) => {
                  setBranch(e.target.value);
                  setD({ ...d, assignee: "" });
                }}
              >
                {(branches.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="md:col-span-4">
            <Label>{tt("w28.1963")}</Label>
            <PeoplePicker
              purpose="decision"
              school={branch}
              label={tt("w28.1963")}
              single
              compact
              value={d.assignee ? [d.assignee] : []}
              onChange={(v) => setD({ ...d, assignee: v[0] ?? "" })}
            />
          </div>
          <div>
            <Label htmlFor="dc-d">{tt("w28.1964")}</Label>
            <Input
              id="dc-d"
              type="date"
              min={riyadhToday()}
              value={d.due_date}
              onChange={(e) => setD({ ...d, due_date: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="dc-p">{tt("w28.1362")}</Label>
            <select
              id="dc-p"
              className={selectCls("w-full")}
              value={d.priority}
              onChange={(e) => setD({ ...d, priority: e.target.value })}
            >
              {Object.entries(PRIORITY).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="self-end">
            <Button disabled={busy} onClick={add}>
              {tt("w28.1965")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
