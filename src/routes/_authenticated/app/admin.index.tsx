import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { PeoplePicker } from "@/components/people-picker";
import { useSchoolPerms } from "@/lib/school-perms";
import { anyPermission, workspacePages } from "@/lib/workspace-perms";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { ExportButtons } from "@/components/list-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import {
  FIELD_TYPES,
  FORM_STATUS,
  PRIORITY,
  REQ_STATUS,
  STAFF_ROLES,
  TASK_STATUS,
  isLead,
  Pill,
  useStaff,
  type Field,
} from "@/components/admin/shared";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/admin/")({
  head: () => ({
    meta: [
      { title: "الإدارة المدرسية | ركاز" },
      {
        name: "description",
        content: "التكليفات والنماذج والمناوبات والاجتماعات في المدرسة",
      },
      { property: "og:title", content: "الإدارة المدرسية | ركاز" },
      {
        property: "og:description",
        content: "التكليفات والنماذج والمناوبات والاجتماعات في المدرسة",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Ctx = AppContext & { schoolId: string };

function Page() {
  const { active } = useSession();
  if (active?.role === "org_owner" && !active.schoolId) return <OrgSummary orgId={active.orgId!} />;
  return (
    <RequireSchool nav="admin" extra={(p) => workspacePages(p).includes("admin")}>
      {(ctx) => <Admin ctx={ctx} />}
    </RequireSchool>
  );
}

function OrgSummary({ orgId }: { orgId: string }) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["adm-org", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("adm_org_summary", { _org: orgId });
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div>
      <PageHeader title={tt("w28.1812")} desc={tt("w28.1813")} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tt("w28.1814")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-start">
              <tr>
                {[
                  tt("w28.307"),
                  tt("w28.1815"),
                  tt("w28.1384"),
                  tt("w28.1816"),
                  tt("w28.1817"),
                  tt("w28.1818"),
                  tt("w28.1819"),
                  tt("w28.1820"),
                  tt("w28.1821"),
                  tt("w28.1822"),
                ].map((h) => (
                  <th key={h} className="p-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.school_id} className="border-t">
                  <td className="p-3 font-medium">{r.school}</td>
                  <td className="p-3">{r.tasks_open}</td>
                  <td className="p-3">{r.tasks_overdue}</td>
                  <td className="p-3">{r.tasks_done_30d}</td>
                  <td className="p-3">{r.requests_open}</td>
                  <td className="p-3">{r.requests_closed_30d}</td>
                  <td className="p-3">{r.duties_week}</td>
                  <td className="p-3">{r.duty_gaps_week}</td>
                  <td className="p-3">{r.meetings_upcoming}</td>
                  <td className="p-3">{r.decisions_open}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Admin({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const permissions = useSchoolPerms(ctx.schoolId);
  const formView = anyPermission(permissions, ["admin_forms.view", "admin_forms.edit"]);
  const tabs = [
    ...(anyPermission(permissions, ["admin_tasks.view", "admin_tasks.create", "admin_tasks.manage"])
      ? [["tasks", tt("w28.548")]]
      : []),
    ...(anyPermission(permissions, [
      "admin_requests.view",
      "admin_requests.submit",
      "admin_requests.manage",
    ])
      ? [["requests", tt("w28.552")]]
      : []),
    ...(permissions?.["admin_requests.submit"] ? [["new", tt("w28.1823")]] : []),
    ...(formView ? [["forms", tt("w28.1824")]] : []),
  ];
  const [tab, setTab] = useState<string>("tasks");
  const selected = tabs.some(([key]) => key === tab) ? tab : tabs[0]?.[0];
  return (
    <div>
      <PageHeader eyebrow={ctx.schoolName} title={tt("w28.1812")} desc={tt("w28.1825")} />
      <Summary school={ctx.schoolId} onPick={setTab} />
      <SectionLinks school={ctx.schoolId} lead={isLead(ctx.role)} />
      <div role="tablist" className="mb-4 flex flex-wrap gap-2 border-b pb-2">
        {tabs.map(([k, l]) => (
          <Button
            key={k}
            role="tab"
            aria-selected={selected === k}
            onClick={() => setTab(k ?? "tasks")}
            variant={selected === k ? "default" : "ghost"}
          >
            {l}
          </Button>
        ))}
      </div>
      {selected === "tasks" && <Tasks ctx={ctx} />}
      {selected === "requests" && <Requests ctx={ctx} />}
      {selected === "new" && <NewRequest ctx={ctx} />}
      {selected === "forms" && formView && (
        <Forms ctx={ctx} canWrite={!!permissions?.["admin_forms.edit"]} />
      )}
    </div>
  );
}

function Summary({ school, onPick }: { school: string; onPick: (t: string) => void }) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["adm-summary", school],
    queryFn: async () => {
      const { data, error } = await db.rpc("adm_summary", { _school: school });
      if (error) throw error;
      return (data ?? {}) as Row;
    },
  });
  const s = q.data ?? {};
  const cards: [string, number | undefined, string][] = [
    [tt("w28.1826"), s.tasks_today, "tasks"],
    [tt("w28.1827"), s.tasks_overdue, "tasks"],
    [tt("w28.1828"), s.tasks_needs_action, "tasks"],
    [tt("w28.1829"), s.requests_new, "requests"],
    [tt("w28.1830"), s.requests_open_mine, "requests"],
  ];
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
      {cards.map(([l, v, t]) => (
        <button
          key={l}
          onClick={() => onPick(t)}
          className="rounded-xl border bg-card p-4 text-start hover:border-primary"
        >
          <p className="text-xs text-muted-foreground">{l}</p>
          <p className="mt-1 text-2xl font-bold">{q.isLoading ? "…" : (v ?? 0)}</p>
        </button>
      ))}
    </div>
  );
}

function SectionLinks({ school, lead }: { school: string; lead: boolean }) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["adm-summary", school],
    queryFn: async () => ((await db.rpc("adm_summary", { _school: school })).data ?? {}) as Row,
  });
  const s = q.data ?? {};
  const links = [
    {
      to: "/app/admin/duties",
      label: tt("w28.1764"),
      hint: lead
        ? tt("w28.1831", {
            p0: s.duty_gaps_week ?? 0,
            p1: s.duty_changes_open ?? 0,
          })
        : tt("w28.1832", { p0: s.duties_today_mine ?? 0 }),
    },
    {
      to: "/app/admin/meetings",
      label: tt("w28.1833"),
      hint: tt("w28.1834", {
        p0: s.meetings_upcoming_mine ?? 0,
        p1: s.decisions_open_mine ?? 0,
      }),
    },
    { to: "/app/events", label: tt("w28.1835"), hint: tt("w28.1836") },
  ] as const;
  return (
    <div className="mb-6 grid gap-3 md:grid-cols-3">
      {links.map((l) =>
        l.to === "/app/events" ? (
          <Link
            key={l.to}
            to="/app/events"
            search={{ tab: "summary" }}
            className="rounded-xl border bg-card p-4 hover:border-primary"
          >
            <p className="font-semibold">{l.label}</p>
            <p className="mt-1 text-xs text-muted-foreground">{l.hint}</p>
          </Link>
        ) : (
          <Link key={l.to} to={l.to} className="rounded-xl border bg-card p-4 hover:border-primary">
            <p className="font-semibold">{l.label}</p>
            <p className="mt-1 text-xs text-muted-foreground">{q.isLoading ? "…" : l.hint}</p>
          </Link>
        ),
      )}
    </div>
  );
}

const PAGE = 25;
/** Exports cover every matching row: page through the list RPC (capped at 100 per call) until exhausted. */
async function fetchAll(
  call: (offset: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let o = 0; o < 20000; o += 100) {
    const { data, error } = await call(o);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

function Tasks({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const permissions = useSchoolPerms(ctx.schoolId);
  const create = !!permissions?.["admin_tasks.create"];
  const lead = isLead(ctx.role);
  const [scope, setScope] = useState(lead ? "all" : "mine");
  const [status, setStatus] = useState("open");
  const [priority, setPriority] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const list = useQuery({
    queryKey: ["adm-tasks", ctx.schoolId, scope, status, priority, q, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("adm_task_list", {
        _school: ctx.schoolId,
        _scope: scope,
        _q: q.trim() || null,
        _status: status || null,
        _priority: priority || null,
        _assignee: null,
        _dept: null,
        _from: null,
        _to: null,
        _limit: PAGE,
        _offset: page * PAGE,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const total = Number(list.data?.[0]?.total ?? 0);
  const sel = selectCls("", true);
  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          aria-label={tt("w28.1837")}
          placeholder={tt("w28.1838")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          className="h-9 w-56"
        />
        <select
          aria-label={tt("w28.60")}
          className={sel}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setPage(0);
          }}
        >
          <option value="mine">{tt("w28.311")}</option>
          {lead && <option value="created">{tt("w28.1839")}</option>}
          <option value="all">{tt("w28.62")}</option>
        </select>
        <select
          aria-label={tt("w28.63")}
          className={sel}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tt("w28.64")}</option>
          <option value="open">{tt("w28.356")}</option>
          <option value="needs_action">{tt("w28.1840")}</option>
          <option value="today">{tt("w28.1841")}</option>
          <option value="overdue">{tt("w28.1384")}</option>
          {Object.entries(TASK_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label={tt("w28.1362")}
          className={sel}
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tt("w28.1842")}</option>
          {Object.entries(PRIORITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="ms-auto flex gap-2">
          <ExportButtons
            title={tt("w28.548")}
            school={ctx.schoolName}
            headers={[
              tt("w28.9"),
              tt("w28.364"),
              tt("w28.1361"),
              tt("w28.63"),
              tt("w28.1362"),
              tt("w28.1843"),
              tt("w28.1844"),
            ]}
            filters={[
              scope === "all" ? tt("w28.62") : scope === "mine" ? tt("w28.311") : tt("w28.1839"),
              status
                ? tt("w28.81", {
                    p0: TASK_STATUS[status] ?? (status === "open" ? tt("w28.356") : status),
                  })
                : tt("w28.64"),
              ...(priority ? [tt("w28.1845", { p0: PRIORITY[priority] ?? priority })] : []),
              ...(q.trim() ? [tt("w28.83", { p0: q.trim() })] : []),
              tt("w28.1846"),
            ]}
            rows={async () => {
              const data = await fetchAll((o) =>
                db.rpc("adm_task_list", {
                  _school: ctx.schoolId,
                  _scope: scope,
                  _q: q.trim() || null,
                  _status: status || null,
                  _priority: priority || null,
                  _assignee: null,
                  _dept: null,
                  _from: null,
                  _to: null,
                  _limit: 100,
                  _offset: o,
                }),
              );
              return data.map((t) => [
                t.title,
                t.assignee_name,
                t.assigner_name,
                TASK_STATUS[t.status],
                PRIORITY[t.priority],
                t.start_date,
                `${t.progress}%`,
              ]);
            }}
          />
          {create && (
            <Button size="sm" onClick={() => setCreating((v) => !v)}>
              {creating ? tt("w28.86") : tt("w28.1847")}
            </Button>
          )}
        </div>
      </div>
      {creating && <NewTask ctx={ctx} onDone={() => setCreating(false)} />}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState title={tt("w28.1848")} hint={create ? tt("w28.1849") : tt("w28.1850")} />
      ) : (
        <ul className="space-y-2">
          {list.data.map((t) => (
            <li key={t.id}>
              <Link
                to="/app/admin/tasks/$id"
                params={{ id: t.id }}
                className="block rounded-xl border bg-card p-4 hover:border-primary"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{t.title}</span>
                  <Pill
                    tone={t.status === "done" ? "ok" : t.status === "cancelled" ? "muted" : "warn"}
                  >
                    {TASK_STATUS[t.status]}
                  </Pill>
                  {t.overdue && <Pill tone="bad">{tt("w28.545")}</Pill>}
                  {t.needs_me && <Pill tone="warn">{tt("w28.1851")}</Pill>}
                  {t.blocked && <Pill tone="bad">{tt("w28.246")}</Pill>}
                  {t.priority === "high" && <Pill tone="bad">{tt("w28.1852")}</Pill>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tt("w28.1853")} {t.assignee_name} {tt("w28.1854")} {t.assigner_name}
                  {t.department ? ` · ${t.department}` : ""} {tt("w28.1855")}{" "}
                  <bdi>{t.start_date}</bdi> {tt("w28.1856")} {t.progress}%
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} setPage={setPage} />
    </div>
  );
}

function Pager({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (n: number) => void;
}) {
  const tt = useT();
  if (total <= PAGE) return null;
  const last = Math.ceil(total / PAGE) - 1;
  return (
    <div className="flex items-center justify-center gap-2 text-sm">
      <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
        {tt("w28.282")}
      </Button>
      <span>
        {tt("w28.283")} {page + 1} {tt("w28.73")} {last + 1} ({total})
      </span>
      <Button size="sm" variant="outline" disabled={page >= last} onClick={() => setPage(page + 1)}>
        {tt("w28.284")}
      </Button>
    </div>
  );
}

function NewTask({ ctx, onDone }: { ctx: Ctx; onDone: () => void }) {
  const tt = useT();
  const qc = useQueryClient();
  const [clientId] = useState(() => crypto.randomUUID());
  const [d, setD] = useState({
    title: "",
    description: "",
    assignee: "",
    start_date: "",
    priority: "normal",
    proof_required: "",
    needs_confirmation: false,
    participants: [] as string[],
  });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!d.title.trim() || !d.assignee || !d.start_date) return void toast.error(tt("w28.1857"));
    setBusy(true);
    const { error } = await db.rpc("adm_create_task", {
      _school: ctx.schoolId,
      _d: { ...d, due_date: d.start_date },
      _client: clientId,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tt("w28.1858"));
    qc.invalidateQueries({ queryKey: ["adm-tasks"] });
    qc.invalidateQueries({ queryKey: ["adm-summary"] });
    onDone();
  }
  const sel = selectCls("w-full");
  return (
    <div className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2">
      <div className="md:col-span-2">
        <Label htmlFor="t-title">{tt("w28.9")}</Label>
        <Input
          id="t-title"
          value={d.title}
          onChange={(e) => setD({ ...d, title: e.target.value })}
        />
      </div>
      <div className="md:col-span-2">
        <Label htmlFor="t-desc">{tt("w28.1859")}</Label>
        <Textarea
          id="t-desc"
          value={d.description}
          onChange={(e) => setD({ ...d, description: e.target.value })}
        />
      </div>
      <div className="md:col-span-2">
        <Label>{tt("w28.1860")}</Label>
        <PeoplePicker
          purpose="task"
          school={ctx.schoolId}
          label={tt("w28.1860")}
          single
          compact
          value={d.assignee ? [d.assignee] : []}
          onChange={(v) =>
            setD({
              ...d,
              assignee: v[0] ?? "",
              participants: d.participants.filter((x) => x !== v[0]),
            })
          }
        />
      </div>
      <div>
        <Label htmlFor="t-start">{tt("w28.1843")}</Label>
        <Input
          id="t-start"
          type="date"
          value={d.start_date}
          onChange={(e) => setD({ ...d, start_date: e.target.value })}
        />
      </div>
      <div>
        <Label htmlFor="t-pr">{tt("w28.1362")}</Label>
        <select
          id="t-pr"
          className={sel}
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
      <div>
        <Label htmlFor="t-proof">{tt("w28.1861")}</Label>
        <Input
          id="t-proof"
          value={d.proof_required}
          onChange={(e) => setD({ ...d, proof_required: e.target.value })}
        />
      </div>
      <div className="md:col-span-2">
        <Label>{tt("w28.1862")}</Label>
        <PeoplePicker
          purpose="task"
          school={ctx.schoolId}
          label={tt("w28.148")}
          compact
          exclude={d.assignee ? [d.assignee] : []}
          value={d.participants}
          onChange={(v) => setD({ ...d, participants: v })}
        />
      </div>
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input
          type="checkbox"
          checked={d.needs_confirmation}
          onChange={(e) => setD({ ...d, needs_confirmation: e.target.checked })}
        />
        {tt("w28.1863")}
      </label>
      <div className="md:col-span-2">
        <Button onClick={save} disabled={busy}>
          {busy ? tt("w28.1530") : tt("w28.1864")}
        </Button>
      </div>
    </div>
  );
}

function Requests({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const [scope, setScope] = useState(ctx.role === "principal" ? "all" : "mine");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: ["adm-requests", ctx.schoolId, scope, status, q, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("adm_request_list", {
        _school: ctx.schoolId,
        _scope: scope,
        _q: q.trim() || null,
        _status: status || null,
        _form: null,
        _limit: PAGE,
        _offset: page * PAGE,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const total = Number(list.data?.[0]?.total ?? 0);
  const sel = selectCls("", true);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          aria-label={tt("w28.1865")}
          placeholder={tt("w28.1866")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          className="h-9 w-56"
        />
        <select
          aria-label={tt("w28.60")}
          className={sel}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setPage(0);
          }}
        >
          <option value="mine">{tt("w28.1867")}</option>
          <option value="handling">{tt("w28.1868")}</option>
          <option value="all">{tt("w28.355")}</option>
        </select>
        <select
          aria-label={tt("w28.63")}
          className={sel}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tt("w28.64")}</option>
          <option value="open">{tt("w28.356")}</option>
          {Object.entries(REQ_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="ms-auto">
          <ExportButtons
            title={tt("w28.1869")}
            school={ctx.schoolName}
            headers={[
              tt("w28.1368"),
              tt("w28.972"),
              tt("w28.1369"),
              tt("w28.364"),
              tt("w28.63"),
              tt("w28.391"),
            ]}
            filters={[
              scope === "all" ? tt("w28.355") : scope === "mine" ? tt("w28.1867") : tt("w28.1868"),
              status ? tt("w28.81", { p0: REQ_STATUS[status] ?? tt("w28.356") }) : tt("w28.64"),
              ...(q.trim() ? [tt("w28.83", { p0: q.trim() })] : []),
              tt("w28.1870"),
            ]}
            rows={async () => {
              const data = await fetchAll((o) =>
                db.rpc("adm_request_list", {
                  _school: ctx.schoolId,
                  _scope: scope,
                  _q: q.trim() || null,
                  _status: status || null,
                  _form: null,
                  _limit: 100,
                  _offset: o,
                }),
              );
              return data.map((r) => [
                r.form_name,
                tt("w28.1871", { form_version: r.form_version }),
                r.submitted_by,
                r.handler,
                REQ_STATUS[r.status],
                r.submitted_at
                  ? new Date(r.submitted_at).toLocaleDateString("en-CA", {
                      timeZone: "Asia/Riyadh",
                    })
                  : "",
              ]);
            }}
          />
        </div>
      </div>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState title={tt("w28.1786")} />
      ) : (
        <ul className="space-y-2">
          {list.data.map((r) => (
            <li key={r.id}>
              <Link
                to="/app/admin/requests/$id"
                params={{ id: r.id }}
                className="block rounded-xl border bg-card p-4 hover:border-primary"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{r.form_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {tt("w28.1872")} {r.form_version}
                  </span>
                  <Pill
                    tone={
                      r.status === "completed" ? "ok" : r.status === "rejected" ? "bad" : "warn"
                    }
                  >
                    {REQ_STATUS[r.status]}
                  </Pill>
                  {r.handling && ["submitted", "in_progress"].includes(r.status) && (
                    <Pill tone="warn">{tt("w28.1873")}</Pill>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tt("w28.1874")} {r.submitted_by} {tt("w28.1875")} {r.handler}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} setPage={setPage} />
    </div>
  );
}

function NewRequest({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const forms = useQuery({
    queryKey: ["adm-forms-active", ctx.schoolId, ctx.role],
    queryFn: async () => {
      const { data, error } = await db
        .from("adm_forms")
        .select("id, name, description, version, audience")
        .eq("school_id", ctx.schoolId)
        .eq("status", "active")
        .order("name");
      if (error) throw error;
      return (data as Row[]).filter((f) => f.audience.includes(ctx.role));
    },
  });
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  async function start(id: string) {
    setBusy(id);
    const { data, error } = await db.rpc("adm_save_request", {
      _id: null,
      _form: id,
      _answers: {},
      _rev: null,
    });
    setBusy(null);
    if (error) return void toast.error(arabicError(error));
    qc.invalidateQueries({ queryKey: ["adm-requests"] });
    window.location.assign(`/app/admin/requests/${data.id}`);
  }
  if (forms.isLoading) return <LoadingState />;
  if (forms.error) return <ErrorState message={arabicError(forms.error)} />;
  if (!forms.data?.length) return <EmptyState title={tt("w28.1876")} hint={tt("w28.1877")} />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {forms.data.map((f) => (
        <div key={f.id} className="rounded-xl border bg-card p-4">
          <p className="font-semibold">{f.name}</p>
          {f.description && <p className="mt-1 text-sm text-muted-foreground">{f.description}</p>}
          <Button size="sm" className="mt-3" disabled={busy === f.id} onClick={() => start(f.id)}>
            {tt("w28.1878")}
          </Button>
        </div>
      ))}
    </div>
  );
}

function Forms({ ctx, canWrite }: { ctx: Ctx; canWrite: boolean }) {
  const tt = useT();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Row | null>(null);
  const list = useQuery({
    queryKey: ["adm-forms", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("adm_forms")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .order("name")
        .order("version", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  async function setStatus(id: string, s: string) {
    const { error } = await db.rpc("adm_set_form_status", {
      _id: id,
      _status: s,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(s === "active" ? tt("w28.1879") : tt("w28.1880"));
    qc.invalidateQueries({ queryKey: ["adm-forms"] });
  }
  if (editing) return <FormEditor ctx={ctx} form={editing} onClose={() => setEditing(null)} />;
  return (
    <div className="space-y-3">
      {canWrite && (
        <Button size="sm" onClick={() => setEditing({})}>
          {tt("w28.1881")}
        </Button>
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : !list.data?.length ? (
        <EmptyState title={tt("w28.1882")} hint={tt("w28.1883")} />
      ) : (
        <ul className="space-y-2">
          {list.data.map((f) => (
            <li
              key={f.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-4"
            >
              <span className="font-semibold">{f.name}</span>
              <span className="text-xs text-muted-foreground">
                {tt("w28.1872")} {f.version}
              </span>
              <Pill tone={f.status === "active" ? "ok" : "muted"}>{FORM_STATUS[f.status]}</Pill>
              <span className="text-xs text-muted-foreground">
                {(f.audience as string[]).map((a) => STAFF_ROLES[a] ?? a).join(tt("w28.443"))}
              </span>
              {canWrite && (
                <div className="ms-auto flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(f)}>
                    {f.status === "draft" ? tt("w28.249") : tt("w28.235")}
                  </Button>
                  {f.status !== "active" && (
                    <Button size="sm" variant="outline" onClick={() => setStatus(f.id, "active")}>
                      {tt("w28.485")}
                    </Button>
                  )}
                  {f.status === "active" && (
                    <Button size="sm" variant="outline" onClick={() => setStatus(f.id, "archived")}>
                      {tt("w28.1884")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormEditor({ ctx, form, onClose }: { ctx: Ctx; form: Row; onClose: () => void }) {
  const tt = useT();
  const qc = useQueryClient();
  const [d, setD] = useState({
    name: form.name ?? "",
    description: form.description ?? "",
    purpose: form.purpose ?? "",
    handler_user: form.handler_user ?? "",
    audience: (form.audience as string[]) ?? ["teacher"],
    allow_files: (form.allow_files as boolean | undefined) ?? true,
    fields: (
      (form.fields as Field[]) ?? [{ label: "", type: "text", required: true, options: [] }]
    ).map((f) => ({ ...f, options: f.options ?? [] })),
  });
  const [busy, setBusy] = useState(false);
  const setField = (i: number, p: Partial<Field>) =>
    setD({
      ...d,
      fields: d.fields.map((f, j) => (j === i ? { ...f, ...p } : f)),
    });
  async function save() {
    setBusy(true);
    const { error } = await db.rpc("adm_save_form", {
      _id: form.id ?? null,
      _school: ctx.schoolId,
      _d: d,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(form.id && form.status !== "draft" ? tt("w28.1885") : tt("w28.1886"));
    qc.invalidateQueries({ queryKey: ["adm-forms"] });
    onClose();
  }
  const sel = selectCls("w-full");
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      {form.id && form.status !== "draft" && (
        <p className="rounded-lg bg-accent p-2 text-sm">{tt("w28.1887")}</p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <Label htmlFor="f-name">{tt("w28.1888")}</Label>
          <Input
            id="f-name"
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="f-h">{tt("w28.1889")}</Label>
          <PeoplePicker
            purpose="admin_form_handler"
            school={ctx.schoolId}
            single
            compact
            label={tt("w28.1889")}
            value={d.handler_user ? [d.handler_user] : []}
            onChange={(ids) => setD({ ...d, handler_user: ids[0] ?? "" })}
          />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="f-d">{tt("w28.1859")}</Label>
          <Textarea
            id="f-d"
            value={d.description}
            onChange={(e) => setD({ ...d, description: e.target.value })}
          />
        </div>
      </div>
      <div>
        <Label>{tt("w28.1890")}</Label>
        <div className="mt-1 flex flex-wrap gap-2">
          {Object.entries(STAFF_ROLES).map(([k, v]) => (
            <label key={k} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
              <input
                type="checkbox"
                checked={d.audience.includes(k)}
                onChange={(e) =>
                  setD({
                    ...d,
                    audience: e.target.checked
                      ? [...d.audience, k]
                      : d.audience.filter((x) => x !== k),
                  })
                }
              />
              {v}
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={d.allow_files}
          onChange={(e) => setD({ ...d, allow_files: e.target.checked })}
        />
        {tt("w28.1891")}
      </label>
      <div className="space-y-2">
        <Label>{tt("w28.1892")}</Label>
        {d.fields.map((f, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
            <Input
              aria-label={tt("w28.1893", { p0: i + 1 })}
              placeholder={tt("w28.1894")}
              value={f.label}
              onChange={(e) => setField(i, { label: e.target.value })}
              className="h-9 w-48"
            />
            <select
              aria-label={tt("w28.1895")}
              className={selectCls("", true)}
              value={f.type}
              onChange={(e) => setField(i, { type: e.target.value })}
            >
              {Object.entries(FIELD_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {f.type === "choice" && (
              <Input
                aria-label={tt("w28.1896")}
                placeholder={tt("w28.1897")}
                value={f.options.join("،")}
                onChange={(e) =>
                  setField(i, {
                    options: e.target.value
                      .split(/[,،]/)
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                }
                className="h-9 w-56"
              />
            )}
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={f.required}
                onChange={(e) => setField(i, { required: e.target.checked })}
              />
              {tt("w28.1898")}
            </label>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setD({ ...d, fields: d.fields.filter((_, j) => j !== i) })}
            >
              {tt("w28.955")}
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setD({
              ...d,
              fields: [...d.fields, { label: "", type: "text", required: false, options: [] }],
            })
          }
        >
          {tt("w28.1899")}
        </Button>
      </div>
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy}>
          {tt("w28.985")}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {tt("w28.57")}
        </Button>
      </div>
    </div>
  );
}
