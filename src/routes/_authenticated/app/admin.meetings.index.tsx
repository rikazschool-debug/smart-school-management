import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { db } from "@/components/crud-page";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { ExportButtons } from "@/components/list-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { MeetingForm } from "@/components/admin/meeting-form";
import { MeetingList } from "@/components/admin/meeting-list";
import {
  ADM_PAGE,
  MEETING_STATUS,
  PRIORITY,
  PagerBar,
  Pill,
  RSVP,
  TASK_STATUS,
  fetchAllRows,
  riyadhDate,
  riyadhTime,
} from "@/components/admin/shared";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/admin/meetings/")({
  head: () => ({
    meta: [
      { title: "الاجتماعات والقرارات | ركاز" },
      {
        name: "description",
        content: "الاجتماعات المدرسية والمحاضر والقرارات ومتابعتها",
      },
    ],
  }),
  component: Page,
});

type Ctx = AppContext;
const ORGANIZERS = ["principal", "org_owner"]; // mirrors _adm_can_organize

/** Owners may work at organization level (no branch selected) for their multi-branch meetings. */
function Page() {
  const { active } = useSession();
  if (active?.role === "org_owner" && !active.schoolId) return <Meetings ctx={active} />;
  return <RequireSchool nav="meetings">{(ctx) => <Meetings ctx={ctx} />}</RequireSchool>;
}

function Meetings({ ctx }: { ctx: Ctx }) {
  const t = useT();
  const [tab, setTab] = useState("meetings");
  return (
    <div>
      <PageHeader
        eyebrow={ctx.schoolName || ctx.orgName}
        title={t("w28.1833")}
        desc={t("w28.1966")}
      />
      <div role="tablist" className="mb-4 flex flex-wrap gap-2 border-b pb-2">
        {[
          ["meetings", t("w28.76")],
          ["decisions", t("w28.1958")],
        ].map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k!)}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "meetings" ? (
        <MeetingList ctx={ctx} />
      ) : ctx.schoolId ? (
        <DecisionList ctx={ctx as Ctx & { schoolId: string }} />
      ) : (
        <EmptyState title={t("w28.1967")} />
      )}
    </div>
  );
}

function DecisionList({ ctx }: { ctx: Ctx }) {
  const tt = useT();
  const t = useT();
  const [scope, setScope] = useState("mine");
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const args = (limit: number, offset: number) => ({
    _school: ctx.schoolId,
    _scope: scope,
    _meeting: null,
    _q: q.trim() || null,
    _status: status || null,
    _limit: limit,
    _offset: offset,
  });
  const list = useQuery({
    queryKey: ["adm-decisions", ctx.schoolId, scope, status, q, page],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "adm_decision_list" as never,
        args(ADM_PAGE, page * ADM_PAGE) as never,
      );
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
          aria-label={t("w28.1968")}
          placeholder={t("w28.1969")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          className="h-9 w-56"
        />
        <select
          aria-label={t("w28.60")}
          className={sel}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setPage(0);
          }}
        >
          <option value="mine">{t("w28.311")}</option>
          <option value="all">{t("w28.62")}</option>
        </select>
        <select
          aria-label={t("w28.63")}
          className={sel}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{t("w28.64")}</option>
          <option value="open">{t("w28.356")}</option>
          <option value="overdue">{t("w28.1970")}</option>
          {Object.entries(TASK_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="ms-auto">
          <ExportButtons
            title={t("w28.1958")}
            school={ctx.schoolName}
            headers={[
              t("w28.1971"),
              t("w28.1963"),
              t("w28.1964"),
              t("w28.1362"),
              t("w28.63"),
              t("w28.1972"),
            ]}
            filters={[
              scope === "mine" ? t("w28.311") : t("w28.62"),
              status
                ? t("w28.81", {
                    p0: TASK_STATUS[status] ?? (status === "open" ? tt("w28.356") : tt("w28.1970")),
                  })
                : t("w28.64"),
              ...(q.trim() ? [t("w28.83", { p0: q.trim() })] : []),
              t("w28.1973"),
            ]}
            rows={async () =>
              (
                await fetchAllRows((o) =>
                  db.rpc("adm_decision_list" as never, args(100, o) as never),
                )
              ).map((d) => [
                d.body,
                d.assignee_name,
                d.due_date,
                PRIORITY[d.priority],
                TASK_STATUS[d.status],
                d.meeting_title,
              ])
            }
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("w28.1974")} {total} {t("w28.88")}
      </p>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState title={t("w28.1975")} />
      ) : (
        <ul className="space-y-2">
          {list.data.map((d) => (
            <li key={d.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/app/admin/tasks/$id"
                  params={{ id: d.task_id }}
                  className="font-semibold text-primary hover:underline"
                >
                  {d.body}
                </Link>
                <Pill
                  tone={d.status === "done" ? "ok" : d.status === "cancelled" ? "muted" : "warn"}
                >
                  {TASK_STATUS[d.status]}
                </Pill>
                {d.overdue && <Pill tone="bad">{t("w28.545")}</Pill>}
                {d.priority === "high" && <Pill tone="bad">{t("w28.1852")}</Pill>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("w28.1853")} {d.assignee_name} {t("w28.1976")} {d.due_date} ·{" "}
                {d.can_open_meeting ? (
                  <Link
                    to="/app/admin/meetings/$id"
                    params={{ id: d.meeting_id }}
                    className="text-primary underline"
                  >
                    {d.meeting_title}
                  </Link>
                ) : (
                  d.meeting_title
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      <PagerBar page={page} total={total} setPage={setPage} />
    </div>
  );
}
