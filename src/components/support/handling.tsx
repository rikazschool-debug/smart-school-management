import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { PeoplePicker } from "@/components/people-picker";
import { RoutePicker, useRouteDepts, type RouteCand } from "@/components/support/route-picker";
import { Pill, fmt } from "@/components/admin/shared";
import { arabicError } from "@/lib/session";
import { tr } from "@/i18n";
import { arw } from "@/i18n/ws24";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const INFO_STATUS: Record<string, string> = {
  get open() {
    return tr("ws24.handling.881");
  },
  get answered() {
    return tr("ws24.handling.882");
  },
  get cancelled() {
    return tr("ws24.handling.883");
  },
};

/** Assignment, branch transfer and escalation (manager / org owner only — the server re-checks every step). */
export function ManagePanel({ d, onChange }: { d: Row; onChange: () => void }) {
  const t = d.ticket,
    can = d.can;
  const open = !["closed", "cancelled"].includes(t.status);
  const [who, setWho] = useState<RouteCand | null>(null);
  const [dept, setDept] = useState<string>(t.department_id ?? "");
  const depts = useRouteDepts(can.assign ? t.school_id : "", t.id);
  const curDept = depts.data?.find((x) => x.id === t.department_id)?.name;
  const [branch, setBranch] = useState("");
  const [xOn, setXOn] = useState(false);
  const [xBranch, setXBranch] = useState("");
  const [xDept, setXDept] = useState("");
  const [xWho, setXWho] = useState<RouteCand | null>(null);
  const [reason, setReason] = useState("");
  const [esc, setEsc] = useState<{ title: string; body: string } | null>(null);
  const escKey = useMemo(() => crypto.randomUUID(), [esc === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const branches = useQuery({
    enabled: !!can.transfer,
    queryKey: ["support-branches", t.org_id],
    queryFn: async () =>
      ((
        await db
          .from("schools")
          .select("id, name")
          .eq("org_id", t.org_id)
          .eq("is_active", true)
          .order("name")
      ).data ?? []) as Row[],
  });
  async function action(a: string, value: string | null, r: string | null) {
    const { error } = await db.rpc("support_action", {
      _ticket: t.id,
      _action: a,
      _rev: t.rev,
      _reason: r,
      _value: value,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.calls.692"));
    setWho(null);
    setXWho(null);
    setXOn(false);
    setBranch("");
    setReason("");
    onChange();
  }
  async function escalate() {
    if (!esc) return;
    const { data, error } = await db.rpc("support_escalate", {
      _ticket: t.id,
      _title: esc.title,
      _body: esc.body,
      _client_key: escKey,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.handling.884"));
    setEsc(null);
    onChange();
    return data;
  }
  if (!open || !(can.assign || can.transfer || can.escalate)) return null;
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <p className="font-semibold">{tr("ws24.handling.912")}</p>
      {can.assign && (
        <div className="space-y-2">
          <Label>
            {tr("ws24.handling.913")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {tr("ws24.handling.914")}
            </span>
          </Label>
          <p className="text-xs text-muted-foreground">
            {tr("ws24.handling.915")} <b>{curDept ?? tr("ws24.handling.885")}</b>{" "}
            {tr("ws24.handling.916")}
          </p>
          <RoutePicker
            school={t.school_id}
            ticket={t.id}
            dept={dept}
            onDept={setDept}
            who={who}
            onWho={setWho}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!who} onClick={() => action("assign", who!.user_id, null)}>
              {tr("ws24.handling.917")}
            </Button>
            {(dept || null) !== (t.department_id ?? null) && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const { error } = await db.rpc(
                    "support_set_department" as never,
                    {
                      _ticket: t.id,
                      _dept: dept || null,
                      _rev: t.rev,
                    } as never,
                  );
                  if (error) return void toast.error(arabicError(error));
                  toast.success(tr("ws24.handling.886"));
                  onChange();
                }}
              >
                {tr("ws24.handling.918")}
              </Button>
            )}
            {t.assignee && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (await ask(tr("ws24.handling.887"))) action("assign", "", null);
                }}
              >
                {tr("ws24.handling.919")}
              </Button>
            )}
          </div>
          {can.transfer && (
            <div className="space-y-2 rounded-lg border border-dashed p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={xOn}
                  onChange={(e) => {
                    setXOn(e.target.checked);
                    setXBranch("");
                    setXWho(null);
                    setXDept("");
                  }}
                />
                {tr("ws24.handling.920")}
              </label>
              {xOn && (
                <>
                  <p className="text-xs text-muted-foreground">{tr("ws24.handling.921")}</p>
                  <select
                    aria-label={tr("ws24.handling.888")}
                    className={selectCls()}
                    value={xBranch}
                    onChange={(e) => {
                      setXBranch(e.target.value);
                      setXWho(null);
                      setXDept("");
                    }}
                  >
                    <option value="">{tr("ws24.handling.922")}</option>
                    {(branches.data ?? [])
                      .filter((s) => s.id !== t.school_id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                  {xBranch && (
                    <RoutePicker
                      school={xBranch}
                      ticket={t.id}
                      dept={xDept}
                      onDept={setXDept}
                      who={xWho}
                      onWho={setXWho}
                    />
                  )}
                  <Button
                    size="sm"
                    disabled={!xWho}
                    onClick={() => action("assign", xWho!.user_id, null)}
                  >
                    {tr("ws24.handling.923")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {can.transfer && (
        <div className="space-y-2 border-t pt-3">
          <Label htmlFor="sp-branch">
            {tr("ws24.handling.924")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {tr("ws24.handling.925")}
            </span>
          </Label>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              id="sp-branch"
              className={selectCls()}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">{tr("ws24.handling.922")}</option>
              {(branches.data ?? [])
                .filter((s) => s.id !== t.school_id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            <Input
              aria-label={tr("ws24.handling.889")}
              placeholder={tr("ws24.handling.890")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={!branch || reason.trim().length < 3}
            onClick={() => action("transfer", branch, reason.trim())}
          >
            {tr("ws24.handling.926")}
          </Button>
        </div>
      )}
      {can.escalate && (
        <div className="space-y-2 border-t pt-3">
          {(t.escalations ?? []).length > 0 && (
            <p className="text-sm">
              {tr("ws24.handling.927")}{" "}
              {t.escalations.map((x: Row) => (
                <Link
                  key={x.id}
                  to="/app/support"
                  search={{ t: x.id }}
                  className="ms-1 font-mono text-primary underline"
                  dir="ltr"
                >
                  {x.ref}
                </Link>
              ))}
            </p>
          )}
          {!esc ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEsc({ title: t.title, body: "" })}
            >
              {tr("ws24.handling.928")}
            </Button>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{tr("ws24.handling.929")}</p>
              <Input
                aria-label={tr("ws24.handling.891")}
                value={esc.title}
                maxLength={200}
                onChange={(e) => setEsc({ ...esc, title: e.target.value })}
              />
              <Textarea
                aria-label={tr("ws24.handling.892")}
                rows={4}
                placeholder={tr("ws24.handling.893")}
                value={esc.body}
                onChange={(e) => setEsc({ ...esc, body: e.target.value })}
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={escalate}>
                  {tr("ws24.handling.930")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEsc(null)}>
                  {tr("ws24.keys.31")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Internal notes (private to one recipient, or shared with the handling team) and information requests. */
export function InternalPanel({
  d,
  userId,
  onChange,
}: {
  d: Row;
  userId: string;
  onChange: () => void;
}) {
  const t = d.ticket;
  const open = !["closed", "cancelled"].includes(t.status);
  const [kind, setKind] = useState<"private" | "team">("team");
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [asked, setAsked] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [qKey, setQKey] = useState(() => crypto.randomUUID());
  const recipients = useMemo(() => {
    const m = new Map<string, string>();
    if (t.assignee && t.assignee !== userId && t.assignee !== t.requester)
      m.set(t.assignee, tr("ws24.handling.894", { v0: t.assignee_name ?? "—" }));
    for (const x of d.managers ?? []) if (!m.has(x.id)) m.set(x.id, x.name ?? "—");
    return [...m.entries()];
  }, [d, t, userId]);

  async function addNote() {
    const { error } = await db.rpc("support_add_note", {
      _ticket: t.id,
      _kind: kind,
      _recipient: kind === "private" ? to || null : null,
      _body: body,
      _client_key: key,
    });
    if (error) return void toast.error(arabicError(error));
    setBody("");
    setKey(crypto.randomUUID());
    toast.success(tr("ws24.handling.895"));
    onChange();
  }
  async function requestInfo() {
    const { error } = await db.rpc("support_request_info", {
      _ticket: t.id,
      _to: asked[0]!,
      _question: question,
      _client_key: qKey,
    });
    if (error) return void toast.error(arabicError(error));
    setAsked([]);
    setQuestion("");
    setQKey(crypto.randomUUID());
    toast.success(tr("ws24.handling.896"));
    onChange();
  }
  async function cancelInfo(id: string) {
    if (!(await ask(tr("ws24.handling.897")))) return;
    const { error } = await db.rpc("support_info_cancel", { _req: id });
    if (error) toast.error(arabicError(error));
    onChange();
  }

  return (
    <div className="space-y-4 rounded-xl border border-dashed border-primary/40 bg-card p-4">
      <div>
        <p className="font-semibold">{tr("ws24.handling.931")}</p>
        <p className="text-xs text-muted-foreground">{tr("ws24.handling.932")}</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">{tr("ws24.handling.933")}</p>
        {!d.info.length && (
          <p className="text-sm text-muted-foreground">{tr("ws24.handling.934")}</p>
        )}
        {d.info.map((r: Row) => (
          <div key={r.id} className="rounded-lg border p-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {tr("ws24.calls.716")} {r.by_name ?? "—"} {tr("ws24.platformnoti.585")}{" "}
                <span className="font-medium text-foreground">{r.to_name ?? "—"}</span> ·{" "}
                {fmt(r.created_at)}
              </span>
              <Pill tone={r.status === "answered" ? "ok" : r.status === "open" ? "warn" : "muted"}>
                {INFO_STATUS[r.status]}
              </Pill>
            </div>
            <p className="mt-1 whitespace-pre-wrap">
              <span className="text-muted-foreground">{tr("ws24.handling.935")} </span>
              {r.question}
            </p>
            {r.answer && (
              <p className="mt-1 whitespace-pre-wrap rounded bg-muted/40 p-2">
                <span className="text-muted-foreground">{tr("ws24.handling.936")} </span>
                {r.answer}
              </p>
            )}
            {r.status === "open" && (
              <Button size="sm" variant="ghost" onClick={() => cancelInfo(r.id)}>
                {tr("ws24.handling.937")}
              </Button>
            )}
          </div>
        ))}
        {open && t.scope === "school" && (
          <div className="space-y-2 rounded-lg bg-muted/30 p-3">
            <Label>
              {tr("ws24.handling.938")}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {tr("ws24.handling.939")}
              </span>
            </Label>
            <PeoplePicker
              purpose="support_info"
              school={t.school_id}
              post={t.id}
              single
              compact
              label={tr("ws24.handling.898")}
              value={asked}
              onChange={setAsked}
              showBranch
            />
            <Textarea
              aria-label={tr("ws24.handling.899")}
              rows={2}
              placeholder={tr("ws24.handling.900")}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!asked[0] || question.trim().length < 3}
              onClick={requestInfo}
            >
              {tr("ws24.handling.940")}
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-2 border-t pt-3">
        <p className="text-sm font-semibold">{tr("ws24.handling.941")}</p>
        {!d.notes.length && (
          <p className="text-sm text-muted-foreground">{tr("ws24.handling.942")}</p>
        )}
        {d.notes.map((n: Row) => (
          <div
            key={n.id}
            className={`rounded-lg border p-2.5 text-sm ${n.kind === "private" ? "border-warning/50 bg-warning/5" : "bg-muted/30"}`}
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                <Pill tone={n.kind === "private" ? "warn" : "muted"}>
                  {n.kind === "private" ? tr("ws24.handling.901") : tr("ws24.handling.902")}
                </Pill>{" "}
                {n.author_name ?? "—"}
                {n.kind === "private" && (
                  <>
                    {" "}
                    {arw()} {n.recipient_name ?? "—"}
                  </>
                )}
              </span>
              <span>{fmt(n.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap">{n.body}</p>
          </div>
        ))}
        {open && (
          <div className="space-y-2 rounded-lg bg-muted/30 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                aria-label={tr("ws24.handling.903")}
                className={selectCls("w-full min-w-0")}
                value={kind}
                onChange={(e) => setKind(e.target.value as "private" | "team")}
              >
                <option value="team">{tr("ws24.handling.943")}</option>
                <option value="private">{tr("ws24.handling.944")}</option>
              </select>
              {kind === "private" && (
                <select
                  aria-label={tr("ws24.handling.904")}
                  className={selectCls("w-full min-w-0")}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                >
                  <option value="">{tr("ws24.handling.945")}</option>
                  {recipients.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <Textarea
              aria-label={tr("ws24.handling.905")}
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {kind === "private" ? tr("ws24.handling.906") : tr("ws24.handling.907")}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={!body.trim() || (kind === "private" && !to)}
              onClick={addNote}
            >
              {tr("ws24.handling.946")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Requests addressed to me: I see only the question, never the ticket. */
export function InfoInbox() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["support-info-inbox"],
    queryFn: async () => {
      const { data, error } = await db.rpc("support_info_inbox");
      if (error) throw error;
      return data as Row[];
    },
  });
  const [ans, setAns] = useState<Record<string, string>>({});
  async function answer(id: string) {
    const { error } = await db.rpc("support_info_answer", {
      _req: id,
      _answer: ans[id] ?? "",
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.handling.908"));
    qc.invalidateQueries({ queryKey: ["support-info-inbox"] });
  }
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data?.length)
    return <EmptyState title={tr("ws24.handling.909")} hint={tr("ws24.handling.910")} />;
  return (
    <ul className="space-y-2">
      {q.data.map((r) => (
        <li key={r.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {tr("ws24.handling.947")} {r.asked_by_name ?? "—"} · {r.school_name} ·{" "}
              <span className="font-mono" dir="ltr">
                {r.ref}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {fmt(r.created_at)}{" "}
              <Pill tone={r.status === "open" ? "warn" : r.status === "answered" ? "ok" : "muted"}>
                {INFO_STATUS[r.status]}
              </Pill>
            </span>
          </div>
          <p className="whitespace-pre-wrap font-medium">{r.question}</p>
          {r.answer && (
            <p className="whitespace-pre-wrap rounded bg-muted/40 p-2">
              <span className="text-muted-foreground">{tr("ws24.handling.948")} </span>
              {r.answer}
            </p>
          )}
          {r.status === "open" && (
            <div className="space-y-2">
              <Textarea
                aria-label={tr("ws24.handling.911")}
                rows={2}
                value={ans[r.id] ?? ""}
                onChange={(e) => setAns({ ...ans, [r.id]: e.target.value })}
              />
              <Button size="sm" disabled={!(ans[r.id] ?? "").trim()} onClick={() => answer(r.id)}>
                {tr("ws24.handling.949")}
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
