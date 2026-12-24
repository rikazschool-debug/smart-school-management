import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Download, FileText, Plus, Search } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { FileList, Uploader } from "@/components/homework/files";
import { Pill, fmt, fetchAllRows } from "@/components/admin/shared";
import { arabicError, type AppContext } from "@/lib/session";
import { ROLE_LABELS, SUPPORT_TAB_LABELS, type Role, type SupportTab } from "@/lib/roles";
import { exportPdf, exportXlsx } from "@/lib/export";
import { InternalPanel, ManagePanel } from "@/components/support/handling";
import { InternalTicket } from "@/components/support/internal-ticket";
import { FollowersPanel } from "@/components/support/followers";
import { SupportHoursPanel } from "@/components/support/hours";
import type { Branch, SupportCaps } from "@/components/support/caps";
import { TicketFields } from "./ticket-fields";
import { contactSchema, EMPTY_CONTACT, topicName } from "./ticket-model";
import { tl, tr } from "@/i18n";
import { arw, trv } from "@/i18n/ws24";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export const STATUS: Record<string, string> = {
  get new() {
    return tr("ws24.support.1024");
  },
  get in_progress() {
    return tr("ws24.support.1025");
  },
  get waiting_requester() {
    return tr("ws24.support.1026");
  },
  get waiting_internal() {
    return tr("ws24.support.1027");
  },
  get resolved() {
    return tr("ws24.support.1028");
  },
  get closed() {
    return tr("ws24.support.1029");
  },
  get cancelled() {
    return tr("ws24.calls.649");
  },
};
export const PRIO: Record<string, string> = {
  get low() {
    return tr("ws24.calls.785");
  },
  get normal() {
    return tr("ws24.calls.786");
  },
  get high() {
    return tr("ws24.calls.787");
  },
  get urgent() {
    return tr("ws24.calls.788");
  },
};
const TONE: Record<string, "muted" | "warn" | "ok" | "bad"> = {
  new: "warn",
  in_progress: "ok",
  waiting_requester: "warn",
  waiting_internal: "warn",
  resolved: "ok",
  closed: "muted",
  cancelled: "muted",
};
const ACT: Record<string, string> = {
  get created() {
    return tr("ws24.support.1030");
  },
  get reply() {
    return tr("ws24.support.1031");
  },
  get reply_edited() {
    return tr("ws24.support.1032");
  },
  get claim() {
    return tr("ws24.support.1033");
  },
  get in_progress() {
    return tr("ws24.support.1025");
  },
  get waiting_requester() {
    return tr("ws24.support.1034");
  },
  get waiting_internal() {
    return tr("ws24.support.1027");
  },
  get priority() {
    return tr("ws24.support.1035");
  },
  get category() {
    return tr("ws24.support.1036");
  },
  get resolve() {
    return tr("ws24.support.1037");
  },
  get confirm() {
    return tr("ws24.support.1038");
  },
  get close() {
    return tr("ws24.platformsubs.612");
  },
  get reopen() {
    return tr("ws24.support.1039");
  },
  get cancel() {
    return tr("ws24.keys.31");
  },
  get file_added() {
    return tr("ws24.support.1040");
  },
  get assign() {
    return tr("ws24.support.1041");
  },
  get department() {
    return tr("ws24.support.1042");
  },
  get transfer() {
    return tr("ws24.handling.924");
  },
  get escalated() {
    return tr("ws24.handling.928");
  },
  get note_private() {
    return tr("ws24.handling.901");
  },
  get note_team() {
    return tr("ws24.handling.902");
  },
  get info_requested() {
    return tr("ws24.support.1043");
  },
  get info_answered() {
    return tr("ws24.support.1044");
  },
  get info_cancelled() {
    return tr("ws24.support.1045");
  },
  get follower_added() {
    return tr("ws24.support.1046");
  },
  get follower_removed() {
    return tr("ws24.support.1047");
  },
  get sla_breach() {
    return tr("ws24.support.1048");
  },
};
export const DEFAULT_SLA: Record<string, { response: number; resolve: number }> = {
  urgent: { response: 2, resolve: 8 },
  high: { response: 4, resolve: 24 },
  normal: { response: 8, resolve: 40 },
  low: { response: 24, resolve: 80 },
};
const days = () => [
  tr("ws24.hours.950"),
  tr("ws24.hours.951"),
  tr("ws24.hours.952"),
  tr("ws24.hours.953"),
  tr("ws24.hours.954"),
  tr("ws24.hours.955"),
  tr("ws24.hours.956"),
];
export const isOverdue = (t: Row) =>
  !["resolved", "closed", "cancelled", "waiting_requester"].includes(t.status) &&
  ((!t.first_response_at && t.response_due && new Date(t.response_due) < new Date()) ||
    (t.resolve_due && new Date(t.resolve_due) < new Date()));
export const TAB_LABEL: Record<SupportTab, string> = SUPPORT_TAB_LABELS;
const roleLabel = (r: string) => ROLE_LABELS[r as Role] ?? r;
const PAGE = 20;

type Ctx = AppContext;

export function useCategories(scope: "school" | "platform", orgId: string | null) {
  return useQuery({
    queryKey: ["support-cats", scope, orgId],
    queryFn: async () => {
      let q = db
        .from("support_categories")
        .select("id, name, is_active, org_id")
        .order("sort")
        .order("name");
      q = scope === "platform" ? q.is("org_id", null) : q.eq("org_id", orgId);
      const { data, error } = await q;
      if (error) throw error;
      return data as Row[];
    },
  });
}

function useSettings(orgId: string | null) {
  return useQuery({
    queryKey: ["support-settings", orgId],
    queryFn: async () => {
      let q = db
        .from("support_settings")
        .select(
          "work_hours, response_note, reopen_days, sla, work_days, work_start, work_end, escalate_to",
        );
      q = orgId ? q.eq("org_id", orgId) : q.is("org_id", null);
      const { data } = await q.maybeSingle();
      return (data ?? {
        work_hours: "الأحد–الخميس، 7:00 ص – 3:00 م",
        response_note: "نرد عادة خلال يوم عمل واحد.",
        reopen_days: 7,
        sla: DEFAULT_SLA,
        work_days: [0, 1, 2, 3, 4],
        work_start: "07:00:00",
        work_end: "15:00:00",
        escalate_to: null,
      }) as Row;
    },
  });
}

export function HoursNote({ orgId }: { orgId: string | null }) {
  const s = useSettings(orgId);
  if (!s.data) return null;
  return (
    <div className="rounded-xl border bg-card p-3 text-sm">
      <p>
        {tr("ws24.support.1125")}{" "}
        <span className="text-muted-foreground">
          {tr("ws24.support.1126")} {tl(s.data.work_hours)}.
        </span>
      </p>
      <p className="text-muted-foreground">
        {tl(s.data.response_note)} {tr("ws24.support.1127")}
      </p>
    </div>
  );
}

/* ---------------- list ---------------- */
export { InfoInbox } from "@/components/support/handling";

export function TicketList({
  ctx,
  box,
  onOpen,
  initialStatus,
  caps,
}: {
  ctx: Ctx;
  box: SupportTab;
  onOpen: (id: string) => void;
  initialStatus?: string | undefined;
  caps?: SupportCaps;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus ?? "");
  const [prio, setPrio] = useState("");
  const [cat, setCat] = useState("");
  const [school, setSchool] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [assignee, setAssignee] = useState("");
  const [dept, setDept] = useState("");
  const [page, setPage] = useState(0);
  const platform = ctx.role === "platform_admin";
  // branches come from support.view (support_caps); one branch → fixed, several → a branch filter
  const viewBranches = caps?.view ?? [];
  const owner = box === "manage" && !platform && viewBranches.length > 1;
  const scopeSchool =
    box === "manage" && !platform && !owner ? (viewBranches[0]?.id ?? ctx.schoolId) : null;
  const branches = { data: viewBranches as Row[] };
  const exportNames = new Set((caps?.export ?? []).map((b) => b.name));
  const canExport = box === "manage" && (platform || exportNames.size > 0);
  const cats = useCategories(ctx.role === "platform_admin" ? "platform" : "school", ctx.orgId);
  const assignees = useQuery({
    enabled: box === "manage",
    queryKey: ["support-assignees", ctx.key, scopeSchool],
    queryFn: async () =>
      ((await db.rpc("support_assignees", { _school: scopeSchool })).data ?? []) as Row[],
  });
  const depts = useQuery({
    enabled: box === "manage",
    queryKey: ["support-dept-options", ctx.key, school || scopeSchool],
    queryFn: async () =>
      ((
        await db.rpc(
          "support_dept_options" as never,
          { _school: school || scopeSchool || null } as never,
        )
      ).data ?? []) as unknown as Row[],
  });
  useEffect(() => setPage(0), [q, status, prio, cat, school, from, to, box, assignee, dept]);
  const args = (offset: number, limit = PAGE) => ({
    _box: box,
    _school: school || scopeSchool || null,
    _q: q.trim() || null,
    _status: status || null,
    _priority: prio || null,
    _category: cat || null,
    _from: from || null,
    _to: to || null,
    _limit: limit,
    _offset: offset,
    _assignee: assignee || null,
    _dept: dept || null,
  });
  const list = useQuery({
    queryKey: [
      "support-list",
      box,
      ctx.key,
      q,
      status,
      prio,
      cat,
      school,
      from,
      to,
      assignee,
      dept,
      page,
    ],
    queryFn: async () => {
      const { data, error } = await db.rpc("support_list_details", {
        _args: args(page * PAGE),
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const rows = list.data ?? [];
  const total = Number(rows[0]?.total ?? 0);

  async function doExport(kind: "xlsx" | "pdf") {
    try {
      const all = (
        await fetchAllRows((o) => db.rpc("support_list_details", { _args: args(o, 100) }))
      ).filter((r) => platform || caps?.owner || exportNames.has(r.school_name));
      const headers = [
        tr("ws24.calls.674"),
        tr("ws24.platformnoti.583"),
        tr("ws24.panels.226"),
        tr("ws24.calls.695"),
        tr("ws24.calls.847"),
        tr("ws24.calls.666"),
        tr("ws24.resources.288"),
        tr("ws24.support.1051"),
        tr("ws24.support.1052"),
        tr("ws24.support.1053"),
        tr("ws24.support.1054"),
        tr("ws24.support.1055"),
        tr("ws24.support.1056"),
        tr("ws24.calls.801"),
        tr("ws24.support.1057"),
        tr("ws24.support.1058"),
        tr("ws24.support.1059"),
        tr("ws24.support.1060"),
      ];
      const data = all.map((r) => [
        r.ref,
        r.title,
        STATUS[r.status],
        PRIO[r.priority],
        r.category,
        r.school_name,
        r.department_name ?? "",
        r.requester_name,
        roleLabel(r.requester_role),
        r.assignee_name,
        fmt(r.created_at),
        fmt(r.updated_at),
        r.resolve_due ? fmt(r.resolve_due) : "",
        r.overdue ? tr("ws24.support.1061") : "",
        topicName(r.topic ?? ""),
        r.subtopic ?? "",
        r.contact_name ?? "",
        r.contact_phone ?? "",
      ]);
      const filters = [
        q && tr("ws24.support.1062", { q }),
        status &&
          tr("ws24.support.1063", {
            v0: STATUS[status] ?? tr("ws24.calls.800"),
          }),
        prio && tr("ws24.support.1064", { v0: PRIO[prio] ?? "" }),
        from && tr("ws24.calls.709", { from }),
        to && tr("ws24.calls.710", { to }),
      ].filter(Boolean) as string[];
      const meta = {
        title: tr("ws24.support.1065", { v0: TAB_LABEL[box] }),
        school: ctx.schoolName,
        filters,
      };
      if (kind === "xlsx") exportXlsx(meta, headers, data);
      else await exportPdf(meta, headers, data);
    } catch (e) {
      toast.error(arabicError(e));
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={tr("ws24.calls.670")}
            className="ps-9"
            placeholder={tr("ws24.support.1066")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          aria-label={tr("ws24.panels.226")}
          className={selectCls()}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{tr("ws24.calls.757")}</option>
          <option value="open">{tr("ws24.support.1128")}</option>
          {box !== "mine" && (
            <>
              <option value="overdue">{tr("ws24.support.1129")}</option>
              <option value="unassigned">{tr("ws24.calls.706")}</option>
              <option value="waiting">{tr("ws24.summary.1019")}</option>
              <option value="done">{tr("ws24.support.1130")}</option>
            </>
          )}
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("ws24.calls.695")}
          className={selectCls()}
          value={prio}
          onChange={(e) => setPrio(e.target.value)}
        >
          <option value="">{tr("ws24.support.1131")}</option>
          {Object.entries(PRIO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("ws24.calls.847")}
          className={selectCls()}
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        >
          <option value="">{tr("ws24.support.1132")}</option>
          {(cats.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {owner && (
          <select
            aria-label={tr("ws24.calls.666")}
            className={selectCls()}
            value={school}
            onChange={(e) => {
              setSchool(e.target.value);
              setDept("");
            }}
          >
            <option value="">{tr("ws24.calls.754")}</option>
            {(branches.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {box === "manage" && (
          <select
            aria-label={tr("ws24.support.1053")}
            className={selectCls()}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">{tr("ws24.support.1133")}</option>
            {(assignees.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name ?? "—"}
              </option>
            ))}
          </select>
        )}
        {box === "manage" && (
          <select
            aria-label={tr("ws24.resources.288")}
            className={selectCls()}
            value={dept}
            onChange={(e) => setDept(e.target.value)}
          >
            <option value="">{tr("ws24.platformsubs.601")}</option>
            {(depts.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {owner && !school ? ` — ${d.school_name}` : ""}
              </option>
            ))}
          </select>
        )}
        <Input
          type="date"
          aria-label={tr("ws24.calls.668")}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          type="date"
          aria-label={tr("ws24.calls.669")}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {canExport && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => doExport("xlsx")}>
            <Download className="size-4" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => doExport("pdf")}>
            <FileText className="size-4" /> PDF
          </Button>
        </div>
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          title={tr("ws24.support.1067")}
          hint={box === "mine" ? tr("ws24.support.1068") : tr("ws24.support.1069")}
        />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => onOpen(r.id)}
                className="flex w-full flex-col gap-1 p-3 text-start hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                    {r.ref}
                  </span>
                  <span className="font-semibold">{r.title}</span>
                  <Pill tone={TONE[r.status] ?? "muted"}>{STATUS[r.status]}</Pill>
                  {(r.priority === "high" || r.priority === "urgent") && (
                    <Pill tone="bad">{PRIO[r.priority]}</Pill>
                  )}
                  {r.scope === "platform" && <Pill>{tr("ws24.support.1134")}</Pill>}
                  {r.overdue && <Pill tone="bad">{tr("ws24.calls.801")}</Pill>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {box !== "mine" && (
                    <>
                      {r.requester_name ?? "—"} ({roleLabel(r.requester_role)}) · {r.school_name}{" "}
                      ·{" "}
                    </>
                  )}
                  {r.department_name ? (
                    <>
                      {tr("ws24.support.1135")} {r.department_name} ·{" "}
                    </>
                  ) : null}
                  {r.topic
                    ? `${topicName(r.topic)} — ${trv(r.subtopic)}`
                    : (r.category ?? tr("ws24.support.1070"))}{" "}
                  {tr("ws24.support.1136")} {r.assignee_name ?? tr("ws24.support.1071")}{" "}
                  {tr("ws24.support.1137")} {fmt(r.updated_at)}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
      {total > PAGE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} {tr("ws24.calls.716")} {total}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              {tr("ws24.calls.763")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={(page + 1) * PAGE >= total}
              onClick={() => setPage(page + 1)}
            >
              {tr("ws24.calls.764")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- create ---------------- */
export function NewTicket({
  ctx,
  onDone,
  onCancel,
  internal = false,
  branches = [],
  assignable = [],
}: {
  ctx: Ctx;
  onDone: (id: string) => void;
  onCancel: () => void;
  internal?: boolean;
  branches?: Branch[];
  assignable?: Branch[];
}) {
  // «دعم منصة ركاز» stays the default path (تذاكري); owners / support.create holders may also open an internal branch ticket with assignment.
  const [mode, setMode] = useState<"own" | "internal">("own");
  if (internal && mode === "internal")
    return (
      <InternalTicket
        ctx={ctx as never}
        branches={branches}
        assignable={assignable}
        onDone={onDone}
        onCancel={onCancel}
        onOwn={() => setMode("own")}
      />
    );
  return (
    <OwnTicket
      ctx={ctx}
      onDone={onDone}
      onCancel={onCancel}
      onInternal={internal ? () => setMode("internal") : undefined}
    />
  );
}

function OwnTicket({
  ctx,
  onDone,
  onCancel,
  onInternal,
}: {
  ctx: Ctx;
  onDone: (id: string) => void;
  onCancel: () => void;
  onInternal?: (() => void) | undefined;
}) {
  const canPlatform = ctx.role === "org_owner" || ctx.role === "principal";
  const [scope, setScope] = useState<"school" | "platform">(
    ctx.role === "org_owner" ? "platform" : "school",
  );
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [prio, setPrio] = useState("normal");
  const [cat, setCat] = useState("");
  const [student, setStudent] = useState("");
  const [contact, setContact] = useState({ ...EMPTY_CONTACT });
  const [busy, setBusy] = useState(false);
  const key = useMemo(() => crypto.randomUUID(), []);
  const cats = useCategories(scope, ctx.orgId);
  const kids = useQuery({
    enabled: ctx.role === "guardian",
    queryKey: ["support-kids", ctx.schoolId],
    queryFn: async () =>
      ((await db.rpc("support_my_children", { _school: ctx.schoolId })).data ?? []) as Row[],
  });
  async function submit() {
    if (!ctx.schoolId) return void toast.error(tr("ws24.support.1072"));
    const checked = contactSchema.safeParse(contact);
    if (!checked.success) return void toast.error(checked.error.issues[0]?.message);
    if (title.trim().length < 3 || body.trim().length < 5)
      return void toast.error(tr("ws24.support.1073"));
    setBusy(true);
    const { data, error } = await db.rpc("support_submit", {
      _data: {
        mode: "own",
        scope,
        school: ctx.schoolId,
        title,
        body,
        priority: prio,
        category: cat || null,
        student: student || null,
        client_key: key,
        ...checked.data,
      },
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.support.1074"));
    onDone(data as string);
  }
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 font-semibold">{tr("ws24.support.1138")}</p>
        {onInternal && (
          <Button size="sm" variant="outline" onClick={onInternal}>
            {tr("ws24.support.1139")}
          </Button>
        )}
      </div>
      {canPlatform && (
        <div className="space-y-1">
          <Label htmlFor="sp-scope">{tr("ws24.support.1140")}</Label>
          <select
            id="sp-scope"
            className={selectCls()}
            value={scope}
            onChange={(e) => {
              setScope(e.target.value as "school" | "platform");
              setCat("");
            }}
          >
            {ctx.role !== "org_owner" && <option value="school">{tr("ws24.support.1141")}</option>}
            <option value="platform">{tr("ws24.support.1142")}</option>
          </select>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="sp-title">{tr("ws24.platformnoti.583")}</Label>
        <Input
          id="sp-title"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="sp-body">{tr("ws24.keys.92")}</Label>
        <Textarea
          id="sp-body"
          rows={5}
          maxLength={8000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>
      <TicketFields prefix="sp" value={contact} onChange={setContact} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="sp-cat">{tr("ws24.calls.847")}</Label>
          <select
            id="sp-cat"
            className={selectCls()}
            value={cat}
            onChange={(e) => setCat(e.target.value)}
          >
            <option value="">{tr("ws24.calls.848")}</option>
            {(cats.data ?? [])
              .filter((c) => c.is_active)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="sp-prio">{tr("ws24.calls.695")}</Label>
          <select
            id="sp-prio"
            className={selectCls()}
            value={prio}
            onChange={(e) => setPrio(e.target.value)}
          >
            {Object.entries(PRIO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>
      {ctx.role === "guardian" && (
        <div className="space-y-1">
          <Label htmlFor="sp-kid">{tr("ws24.support.1143")}</Label>
          <select
            id="sp-kid"
            className={selectCls()}
            value={student}
            onChange={(e) => setStudent(e.target.value)}
          >
            <option value="">{tr("ws24.support.1144")}</option>
            {(kids.data ?? []).map((k) => (
              <option key={k.id} value={k.id}>
                {k.full_name}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{tr("ws24.support.1145")}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={submit}>
          {tr("ws24.support.1146")}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {tr("ws24.keys.31")}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- detail ---------------- */
export function TicketDetail({
  id,
  ctx,
  userId,
  onBack,
}: {
  id: string;
  ctx: Ctx;
  userId: string;
  onBack: () => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["support-ticket", id],
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("support_get", { _ticket: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const files = useQuery({
    queryKey: ["support-files", id],
    queryFn: async () => ((await db.rpc("support_files", { _ticket: id })).data ?? []) as Row[],
  });
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const cats = useCategories(q.data?.ticket?.scope ?? "school", q.data?.ticket?.org_id ?? null);
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (
      <div className="space-y-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowRight className="size-4 ltr:rotate-180" /> {tr("ws24.support.1147")}
        </Button>
        <ErrorState message={arabicError(q.error)} />
      </div>
    );
  const d = q.data,
    t = d.ticket,
    can = d.can;
  const open = !["closed", "cancelled"].includes(t.status);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["support-ticket", id] });
    qc.invalidateQueries({ queryKey: ["support-list"] });
    files.refetch();
  };

  async function act(
    action: string,
    opts: {
      reason?: string;
      reasonPrompt?: string;
      value?: string;
      confirm?: string;
    } = {},
  ) {
    let reason = opts.reason ?? null;
    if (opts.reasonPrompt) {
      reason = await askText(opts.reasonPrompt, { required: true });
      if (!reason) return;
    }
    if (opts.confirm && !(await ask(opts.confirm))) return;
    const { error } = await db.rpc("support_action", {
      _ticket: id,
      _action: action,
      _rev: t.rev,
      _reason: reason,
      _value: opts.value || null,
    });
    if (error) toast.error(arabicError(error));
    else toast.success(tr("ws24.calls.692"));
    refresh();
  }
  async function send() {
    setBusy(true);
    const { error } = await db.rpc("support_reply", {
      _ticket: id,
      _body: reply,
      _client_key: key,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    setReply("");
    setKey(crypto.randomUUID());
    refresh();
  }
  async function edit(m: Row) {
    const body = await askText(tr("ws24.support.1075"), { required: true });
    if (!body) return;
    const reason = await askText(tr("ws24.support.1076"), { required: true });
    if (!reason) return;
    const { error } = await db.rpc("support_edit_message", {
      _message: m.id,
      _body: body,
      _reason: reason,
    });
    if (error) toast.error(arabicError(error));
    refresh();
  }
  async function history(m: Row) {
    const { data } = await db.rpc("support_message_history", {
      _message: m.id,
    });
    const lines = ((data ?? []) as Row[])
      .map((r) =>
        tr("ws24.support.1077", {
          v0: fmt(r.created_at),
          reason: r.reason,
          old_body: r.old_body,
        }),
      )
      .join("\n\n");
    await ask(lines || tr("ws24.support.1078"), {
      ok: tr("ws24.support.1079"),
    });
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={onBack}>
        <ArrowRight className="size-4 ltr:rotate-180" /> {tr("ws24.ownerportal.409")}
      </Button>
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground" dir="ltr">
            {t.ref}
          </span>
          <CallLinkState id={t.id} />
          <h2 className="text-lg font-bold">{t.title}</h2>
          <Pill tone={TONE[t.status] ?? "muted"}>{STATUS[t.status]}</Pill>
          <Pill tone={t.priority === "urgent" || t.priority === "high" ? "bad" : "muted"}>
            {PRIO[t.priority]}
          </Pill>
          {t.scope === "platform" && <Pill>{tr("ws24.support.1134")}</Pill>}
          {can.handle && isOverdue(t) && <Pill tone="bad">{tr("ws24.calls.801")}</Pill>}
        </div>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1148")} </dt>
            <dd className="inline">
              {t.requester_name ?? "—"} ({roleLabel(t.requester_role)})
            </dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.internaltick.995")} </dt>
            <dd className="inline">{t.school_name}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.internaltick.996")} </dt>
            <dd className="inline">{t.category ?? tr("ws24.support.1070")}</dd>
          </div>
          {t.topic && (
            <div className="sm:col-span-2">
              <dt className="inline text-muted-foreground">{tr("ws24.support.1149")} </dt>
              <dd className="inline">
                {topicName(t.topic)} — {trv(t.subtopic)}
              </dd>
            </div>
          )}
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1150")} </dt>
            <dd className="inline font-medium">{t.contact_name || "—"}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1151")} </dt>
            <dd className="inline" dir="ltr">
              {t.contact_phone || "—"}
            </dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1152")} </dt>
            <dd className="inline">{t.assignee_name ?? tr("ws24.support.1071")}</dd>
          </div>
          {t.linked && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1153")} </dt>
              <dd className="inline font-mono" dir="ltr">
                {t.linked.ref}
              </dd>
            </div>
          )}
          {t.student_name && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1154")} </dt>
              <dd className="inline">{t.student_name}</dd>
            </div>
          )}
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1155")} </dt>
            <dd className="inline">{fmt(t.created_at)}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">{tr("ws24.support.1156")} </dt>
            <dd className="inline">{fmt(t.updated_at)}</dd>
          </div>
          {t.resolved_at && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1157")} </dt>
              <dd className="inline">{fmt(t.resolved_at)}</dd>
            </div>
          )}
          {t.closed_at && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1158")} </dt>
              <dd className="inline">{fmt(t.closed_at)}</dd>
            </div>
          )}
          {can.handle && t.response_due && !t.first_response_at && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1159")} </dt>
              <dd className="inline">{fmt(t.response_due)}</dd>
            </div>
          )}
          {can.handle &&
            t.resolve_due &&
            !["resolved", "closed", "cancelled"].includes(t.status) && (
              <div>
                <dt className="inline text-muted-foreground">{tr("ws24.support.1160")} </dt>
                <dd className="inline">{fmt(t.resolve_due)}</dd>
              </div>
            )}
          {t.rating && (
            <div>
              <dt className="inline text-muted-foreground">{tr("ws24.support.1161")} </dt>
              <dd className="inline">{t.rating} / 5</dd>
            </div>
          )}
        </dl>
        {t.status === "waiting_requester" && (
          <p
            className="rounded-lg border border-accent bg-accent/40 p-3 text-sm"
            data-testid="pause-reason"
          >
            <span className="font-semibold">
              {tr("ws24.support.1162")}
              {t.paused_at ? tr("ws24.support.1080", { v0: fmt(t.paused_at) }) : ""}:{" "}
            </span>
            {t.pause_reason ?? "—"}
          </p>
        )}
        <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">{t.body}</p>
        {t.resolution && (
          <p className="rounded-lg border border-primary/30 p-3 text-sm">
            <span className="font-semibold">{tr("ws24.support.1163")} </span>
            {t.resolution}
          </p>
        )}
      </div>

      {/* actions */}
      <div className="flex flex-wrap gap-2">
        {can.assign &&
          ["new", "waiting_internal", "in_progress"].includes(t.status) &&
          t.assignee !== userId && (
            <Button size="sm" onClick={() => act("claim")}>
              {tr("ws24.support.1164")}
            </Button>
          )}
        {can.handle && open && t.status !== "resolved" && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                act("waiting_requester", {
                  reasonPrompt: tr("ws24.support.1081"),
                })
              }
            >
              {tr("ws24.support.1165")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => act("waiting_internal")}>
              {tr("ws24.support.1027")}
            </Button>
            <Button
              size="sm"
              onClick={() => act("resolve", { reasonPrompt: tr("ws24.support.1082") })}
            >
              {tr("ws24.support.1166")}
            </Button>
          </>
        )}
        {can.requester && t.status === "resolved" && (
          <Button
            size="sm"
            onClick={async () => {
              const r = await askText(tr("ws24.support.1083"));
              act("confirm", {
                ...(r && /^[1-5]$/.test(r.trim()) ? { value: r.trim() } : {}),
              });
            }}
          >
            {tr("ws24.support.1167")}
          </Button>
        )}
        {can.manage && t.status === "resolved" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => act("close", { confirm: tr("ws24.support.1084") })}
          >
            {tr("ws24.platformsubs.612")}
          </Button>
        )}
        {(can.requester || can.manage) && ["resolved", "closed"].includes(t.status) && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              act("reopen", {
                reasonPrompt: tr("ws24.support.1085", {
                  reopen_days: d.reopen_days,
                }),
              })
            }
          >
            {tr("ws24.support.1039")}
          </Button>
        )}
        {open && t.status !== "resolved" && (can.requester || can.manage) && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={() =>
              can.manage && !can.requester
                ? act("cancel", { reasonPrompt: tr("ws24.support.1086") })
                : act("cancel", { confirm: tr("ws24.support.1087") })
            }
          >
            {tr("ws24.support.1168")}
          </Button>
        )}
      </div>
      {can.manage && open && (
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            aria-label={tr("ws24.support.1035")}
            className={selectCls()}
            value={t.priority}
            onChange={(e) => act("priority", { value: e.target.value })}
          >
            {Object.entries(PRIO).map(([k, v]) => (
              <option key={k} value={k}>
                {tr("ws24.support.1169")} {v}
              </option>
            ))}
          </select>
          <select
            aria-label={tr("ws24.support.1036")}
            className={selectCls()}
            value={t.category_id ?? ""}
            onChange={(e) => act("category", { value: e.target.value })}
          >
            <option value="">{tr("ws24.support.1070")}</option>
            {(cats.data ?? [])
              .filter((c) => c.is_active || c.id === t.category_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {tr("ws24.internaltick.996")} {c.name}
                </option>
              ))}
          </select>
        </div>
      )}

      {(can.assign || can.transfer || can.escalate) && <ManagePanel d={d} onChange={refresh} />}
      <FollowersPanel d={d} userId={userId} onChange={refresh} />

      {/* conversation */}
      <div className="space-y-2">
        <p className="font-semibold">{tr("ws24.support.1170")}</p>
        {!d.messages.length && (
          <p className="text-sm text-muted-foreground">{tr("ws24.support.1171")}</p>
        )}
        {d.messages.map((m: Row) => (
          <div
            key={m.id}
            className={`rounded-xl border p-3 text-sm ${m.is_requester ? "bg-card" : "bg-primary/5"}`}
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {m.author_name ?? "—"}
                {m.is_requester ? tr("ws24.support.1088") : tr("ws24.support.1089")}
              </span>
              <span>
                {fmt(m.created_at)}
                {m.edited_at && tr("ws24.support.1090")}
              </span>
            </div>
            <p className="whitespace-pre-wrap">{m.body}</p>
            <div className="mt-1 flex gap-2">
              {m.author === userId && open && (
                <Button variant="ghost" size="sm" onClick={() => edit(m)}>
                  {tr("ws24.support.1172")}
                </Button>
              )}
              {m.revisions > 0 && (
                <Button variant="ghost" size="sm" onClick={() => history(m)}>
                  {tr("ws24.support.1173")}
                  {m.revisions})
                </Button>
              )}
            </div>
          </div>
        ))}
        {open && !can.reply ? (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            {tr("ws24.support.1174")}{" "}
            {can.following ? tr("ws24.support.1091") : tr("ws24.support.1092")}
            {tr("ws24.support.1175")}
          </p>
        ) : open ? (
          <div className="space-y-2 rounded-xl border bg-card p-3">
            <Label htmlFor="sp-reply">
              {tr("ws24.support.1176")}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {tr("ws24.support.1177")}
              </span>
            </Label>
            <Textarea
              id="sp-reply"
              rows={3}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <Button disabled={busy || !reply.trim()} onClick={send}>
              {tr("ws24.support.1178")}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tr("ws24.support.1179")} {STATUS[t.status]}
            {tr("ws24.support.1180")}
          </p>
        )}
      </div>

      {can.handle && <InternalPanel d={d} userId={userId} onChange={refresh} />}

      <div className="space-y-2 rounded-xl border bg-card p-4">
        <p className="font-semibold">{tr("ws24.draftfiles.860")}</p>
        {!files.data?.length && (
          <p className="text-sm text-muted-foreground">{tr("ws24.support.1181")}</p>
        )}
        <FileList files={files.data ?? []} />
        {open && can.attach && (
          <Uploader
            create={async (f) => {
              const { data, error } = await db.rpc("create_support_file", {
                _ticket: id,
                _name: f.name,
                _mime: f.type || "application/octet-stream",
                _size: f.size,
              });
              if (error) throw error;
              return (data as { id: string; storage_path: string }[])[0]!;
            }}
            release={(fid) => db.rpc("support_release_file", { _file: fid })}
            onDone={refresh}
          />
        )}
      </div>

      <div className="space-y-2">
        <p className="font-semibold">{tr("ws24.support.1182")}</p>
        <ol className="space-y-1.5">
          {d.events.map((e: Row, i: number) => (
            <li key={i} className="rounded-lg border bg-card p-2.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{ACT[e.action] ?? e.action}</span> —{" "}
                  {e.actor_name ?? tr("ws24.keys.72")}
                  {e.to &&
                    (e.from
                      ? ` · ${STATUS[e.from]} ${arw()} ${STATUS[e.to]}`
                      : ` · ${STATUS[e.to]}`)}
                </span>
                <span className="text-xs text-muted-foreground">{fmt(e.created_at)}</span>
              </div>
              {e.details?.reason && (
                <p className="mt-0.5 text-muted-foreground">{e.details.reason}</p>
              )}
              {e.action === "priority" && (
                <p className="mt-0.5 text-muted-foreground">
                  {PRIO[e.details.from]} {arw()} {PRIO[e.details.to]}
                </p>
              )}
              {e.details?.name && <p className="mt-0.5 text-muted-foreground">{e.details.name}</p>}
              {e.action === "transfer" && (
                <p className="mt-0.5 text-muted-foreground">
                  {e.details.from_school} {arw()} {e.details.to_school}
                </p>
              )}
              {e.action === "department" && (
                <p className="mt-0.5 text-muted-foreground">
                  {e.details.from ?? tr("ws24.handling.885")} {arw()}{" "}
                  {e.details.to ?? tr("ws24.handling.885")}
                </p>
              )}
              {e.action === "assign" && (
                <p className="mt-0.5 text-muted-foreground">
                  {e.details.from ?? tr("ws24.calls.706")} {arw()}{" "}
                  {e.details.to ?? tr("ws24.calls.706")}
                  {e.details.cross_branch
                    ? tr("ws24.support.1093", {
                        v0: e.details.to_school ?? "—",
                      })
                    : ""}
                </p>
              )}
              {e.action === "info_requested" && e.details?.to && (
                <p className="mt-0.5 text-muted-foreground">
                  {tr("ws24.platformnoti.585")} {e.details.to}
                </p>
              )}
              {e.action === "sla_breach" && (
                <p className="mt-0.5 text-muted-foreground">
                  {e.details.kind === "response"
                    ? tr("ws24.support.1094")
                    : tr("ws24.support.1095")}
                  {e.details.to
                    ? tr("ws24.support.1096", { to: e.details.to })
                    : tr("ws24.support.1097")}
                </p>
              )}
              {e.action === "escalated" && (
                <p className="mt-0.5 font-mono text-muted-foreground" dir="ltr">
                  {e.details.ref}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ---------------- settings (owner / platform admin) ---------------- */
export function SupportSettings({ ctx }: { ctx: Ctx }) {
  const orgId = ctx.role === "platform_admin" ? null : ctx.orgId;
  const s = useSettings(orgId);
  const cats = useCategories(orgId ? "school" : "platform", orgId);
  const [form, setForm] = useState<Row | null>(null);
  const [name, setName] = useState("");
  const staff = useQuery({
    enabled: !!orgId,
    queryKey: ["support-esc-cands", orgId],
    queryFn: async () =>
      ((await db.rpc("support_escalate_candidates", { _org: orgId })).data ?? []) as Row[],
  });
  useEffect(() => {
    if (s.data && !form)
      setForm({
        ...s.data,
        sla: { ...DEFAULT_SLA, ...(s.data.sla ?? {}) },
        work_start: String(s.data.work_start).slice(0, 5),
        work_end: String(s.data.work_end).slice(0, 5),
      });
  }, [s.data, form]);
  async function save() {
    const { error } = await db.rpc("support_save_settings", {
      _org: orgId,
      _note: form.response_note,
      _reopen: Number(form.reopen_days),
      _days: form.work_days,
      _start: form.work_start,
      _end: form.work_end,
      _sla: Object.fromEntries(
        Object.entries(form.sla as Record<string, Row>).map(([k, v]) => [
          k,
          { response: Number(v.response), resolve: Number(v.resolve) },
        ]),
      ),
      _escalate: form.escalate_to || null,
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tr("ws24.support.1098"));
      setForm(null);
      s.refetch();
    }
  }
  async function saveCat(id: string | null, n: string, active: boolean) {
    const { error } = await db.rpc("support_save_category", {
      _org: orgId,
      _id: id,
      _name: n,
      _active: active,
    });
    if (error) toast.error(arabicError(error));
    else {
      setName("");
      cats.refetch();
    }
  }
  if (!form) return <LoadingState />;
  const setSla = (k: string, f: "response" | "resolve", v: string) =>
    setForm({ ...form, sla: { ...form.sla, [k]: { ...form.sla[k], [f]: v } } });
  const toggleDay = (d: number) =>
    setForm({
      ...form,
      work_days: form.work_days.includes(d)
        ? form.work_days.filter((x: number) => x !== d)
        : [...form.work_days, d].sort(),
    });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <p className="font-semibold">{tr("ws24.support.1183")}</p>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">{tr("ws24.support.1184")}</legend>
          <div className="flex flex-wrap gap-2">
            {days().map((d, i) => (
              <label
                key={d}
                className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
              >
                <input
                  type="checkbox"
                  checked={form.work_days.includes(i)}
                  onChange={() => toggleDay(i)}
                />{" "}
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="ss-s">{tr("ws24.hours.971")}</Label>
            <Input
              id="ss-s"
              type="time"
              value={form.work_start}
              onChange={(e) => setForm({ ...form, work_start: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ss-e">{tr("ws24.hours.972")}</Label>
            <Input
              id="ss-e"
              type="time"
              value={form.work_end}
              onChange={(e) => setForm({ ...form, work_end: e.target.value })}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ss-n">{tr("ws24.support.1185")}</Label>
          <Input
            id="ss-n"
            value={form.response_note}
            onChange={(e) => setForm({ ...form, response_note: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ss-r">{tr("ws24.support.1186")}</Label>
          <Input
            id="ss-r"
            type="number"
            min={0}
            max={90}
            value={form.reopen_days}
            onChange={(e) => setForm({ ...form, reopen_days: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium">{tr("ws24.support.1187")}</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 text-start font-normal">{tr("ws24.calls.695")}</th>
                <th className="font-normal">{tr("ws24.support.1188")}</th>
                <th className="font-normal">{tr("ws24.support.1189")}</th>
              </tr>
            </thead>
            <tbody>
              {(["urgent", "high", "normal", "low"] as const).map((k) => (
                <tr key={k}>
                  <td className="py-1">{PRIO[k]}</td>
                  <td className="px-1">
                    <Input
                      aria-label={tr("ws24.support.1099", {
                        v0: PRIO[k] ?? "",
                      })}
                      type="number"
                      min={1}
                      value={form.sla[k]?.response ?? ""}
                      onChange={(e) => setSla(k, "response", e.target.value)}
                    />
                  </td>
                  <td className="px-1">
                    <Input
                      aria-label={tr("ws24.support.1100", {
                        v0: PRIO[k] ?? "",
                      })}
                      type="number"
                      min={1}
                      value={form.sla[k]?.resolve ?? ""}
                      onChange={(e) => setSla(k, "resolve", e.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">{tr("ws24.support.1190")}</p>
        </div>
        {orgId && (
          <div className="space-y-1">
            <Label htmlFor="ss-esc">{tr("ws24.support.1191")}</Label>
            <select
              id="ss-esc"
              className={selectCls()}
              value={form.escalate_to ?? ""}
              onChange={(e) => setForm({ ...form, escalate_to: e.target.value })}
            >
              <option value="">{tr("ws24.support.1192")}</option>
              {(staff.data ?? []).map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.full_name} — {p.school_name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button onClick={save}>{tr("ws24.panels.235")}</Button>
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <p className="font-semibold">{tr("ws24.support.1193")}</p>
        <ul className="space-y-1">
          {(cats.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
              <span className={c.is_active ? "" : "text-muted-foreground line-through"}>
                {c.name}
              </span>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    const n = await askText(tr("ws24.support.1101"), {
                      required: true,
                    });
                    if (n) saveCat(c.id, n, c.is_active);
                  }}
                >
                  {tr("ws24.keys.27")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => saveCat(c.id, c.name, !c.is_active)}
                >
                  {c.is_active ? tr("ws24.keys.29") : tr("ws24.keys.30")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input
            aria-label={tr("ws24.support.1102")}
            placeholder={tr("ws24.support.1102")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={name.trim().length < 2}
            onClick={() => saveCat(null, name, true)}
          >
            <Plus className="size-4" /> {tr("ws24.panels.199")}
          </Button>
        </div>
      </div>
      {orgId && <SupportHoursPanel orgId={orgId} />}
    </div>
  );
}

/* ---------------- reports (managers, own scope only) ---------------- */
const hrs = (v: Row) => (v == null ? "—" : tr("ws24.support.1103", { v }));
const pct = (v: Row) => (v == null ? "—" : `${v}%`);
export function SupportReports({ ctx }: { ctx: Ctx }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [school, setSchool] = useState("");
  const owner = ctx.role === "org_owner";
  const scopeSchool = ctx.role === "principal" ? ctx.schoolId : school || null;
  const branches = useQuery({
    enabled: owner && !!ctx.orgId,
    queryKey: ["support-branches", ctx.orgId],
    queryFn: async () =>
      ((await db.from("schools").select("id, name").eq("org_id", ctx.orgId).order("name")).data ??
        []) as Row[],
  });
  const st = useQuery({
    queryKey: ["support-stats", ctx.key, scopeSchool, from, to],
    queryFn: async () => {
      const { data, error } = await db.rpc("support_stats", {
        _school: scopeSchool,
        _from: from || null,
        _to: to || null,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  async function doExport(kind: "xlsx" | "pdf") {
    const d = st.data;
    if (!d) return;
    const headers = [
      tr("ws24.support.1104"),
      tr("ws24.summary.1018"),
      tr("ws24.summary.1020"),
      tr("ws24.support.1105"),
      tr("ws24.support.1106"),
      tr("ws24.support.1107"),
    ];
    const rows = [
      ...d.by_branch.map((b: Row) => [
        tr("ws24.support.1108", { name: b.name }),
        b.open,
        b.overdue,
        b.total,
        "",
        b.avg_rating ?? "",
      ]),
      ...d.by_assignee.map((a: Row) => [
        tr("ws24.support.1109", { name: a.name }),
        a.open,
        a.overdue,
        a.resolved,
        a.avg_resolution_h ?? "",
        "",
      ]),
    ];
    const filters = [
      from && tr("ws24.calls.709", { from }),
      to && tr("ws24.calls.710", { to }),
      tr("ws24.support.1110", { v0: hrs(d.avg_first_response_h) }),
      tr("ws24.support.1111", { v0: hrs(d.avg_resolution_h) }),
      tr("ws24.support.1112", { v0: d.avg_rating ?? "—" }),
    ].filter(Boolean) as string[];
    const meta = {
      title: tr("ws24.support.1113"),
      school: ctx.schoolName,
      filters,
    };
    try {
      if (kind === "xlsx") exportXlsx(meta, headers, rows);
      else await exportPdf(meta, headers, rows);
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  const d = st.data;
  const cards: [string, string | number][] = d
    ? [
        [tr("ws24.summary.1018"), d.open],
        [tr("ws24.summary.1020"), d.overdue],
        [tr("ws24.calls.706"), d.unassigned],
        [tr("ws24.support.1114"), d.created],
        [tr("ws24.support.1115"), d.resolved],
        [tr("ws24.support.1116"), hrs(d.avg_first_response_h)],
        [tr("ws24.support.1117"), hrs(d.avg_resolution_h)],
        [tr("ws24.support.1118"), pct(d.response_on_time_pct)],
        [tr("ws24.support.1119"), pct(d.resolve_on_time_pct)],
        [tr("ws24.support.1120"), d.avg_rating ? `${d.avg_rating} / 5 (${d.ratings})` : "—"],
      ]
    : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {owner && (
          <select
            aria-label={tr("ws24.calls.666")}
            className={selectCls()}
            value={school}
            onChange={(e) => setSchool(e.target.value)}
          >
            <option value="">{tr("ws24.calls.754")}</option>
            {(branches.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <Input
          type="date"
          aria-label={tr("ws24.calls.668")}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          type="date"
          aria-label={tr("ws24.calls.669")}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => doExport("xlsx")}>
            <Download className="size-4" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => doExport("pdf")}>
            <FileText className="size-4" /> PDF
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{tr("ws24.support.1194")}</p>
      {st.isLoading ? (
        <LoadingState />
      ) : st.error ? (
        <ErrorState message={arabicError(st.error)} onRetry={() => st.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {cards.map(([k, v]) => (
              <div key={k} className="rounded-xl border bg-card p-3">
                <p className="text-xs text-muted-foreground">{k}</p>
                <p
                  className={`text-xl font-bold ${k === tr("ws24.summary.1020") && Number(v) > 0 ? "text-destructive" : ""}`}
                >
                  {v}
                </p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <StatTable
              title={tr("ws24.support.1121")}
              head={[
                tr("ws24.calls.666"),
                tr("ws24.summary.1018"),
                tr("ws24.summary.1020"),
                tr("ws24.support.1122"),
                tr("ws24.support.1107"),
              ]}
              rows={d.by_branch.map((b: Row) => [
                b.name,
                b.open,
                b.overdue,
                b.total,
                b.avg_rating ?? "—",
              ])}
            />
            <StatTable
              title={tr("ws24.support.1123")}
              head={[
                tr("ws24.support.1053"),
                tr("ws24.summary.1018"),
                tr("ws24.summary.1020"),
                tr("ws24.support.1124"),
                tr("ws24.support.1106"),
              ]}
              rows={d.by_assignee.map((a: Row) => [
                a.name,
                a.open,
                a.overdue,
                a.resolved,
                hrs(a.avg_resolution_h),
              ])}
            />
          </div>
        </>
      )}
    </div>
  );
}
function StatTable({
  title,
  head,
  rows,
}: {
  title: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card p-3">
      <p className="mb-2 font-semibold">{title}</p>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground">{tr("ws24.support.1195")}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              {head.map((h) => (
                <th key={h} className="py-1.5 text-start font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0">
                {r.map((c, j) => (
                  <td key={j} className="py-1.5">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// «بانتظار ربط المكالمة» for tickets opened during a live Maqsam call before the call id was synced.
function CallLinkState({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["mq", "tstate", id],
    queryFn: async () =>
      (await db.rpc("mq_ticket_call_state" as never, { _ticket: id } as never)).data as unknown as
        string | null,
  });
  if (q.data === "pending")
    return (
      <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">
        {tr("ws24.calls.840")}
      </span>
    );
  if (q.data === "linked")
    return (
      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
        {tr("ws24.support.1196")}
      </span>
    );
  return null;
}
