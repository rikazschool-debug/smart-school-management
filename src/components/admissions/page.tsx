import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  BarChart3,
  FileDown,
  Plus,
  Printer,
  Settings2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  InternalTransferDetail,
  InternalTransfers,
} from "@/components/admissions/internal-transfer";
import { db, type Row } from "@/components/crud-page";
import {
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
  EmptyState,
} from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { PageSections } from "@/components/ui/page-sections";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import {
  Field,
  Pager,
  Panel,
  SearchBox,
  Stat,
  StatGrid,
  TableCard,
  Toolbar,
  TD,
  TH,
  TRC,
  TR,
} from "@/components/procurement/ui";
import { exportPdf, exportXlsx } from "@/lib/export";
import { arabicError, useSession } from "@/lib/session";
import { validateAdSearch, type AdSearch } from "@/components/admissions/search";
import { FamilyRequests } from "@/components/family/requests";
export { validateAdSearch, type AdSearch };
import {
  ACTION,
  CHANNEL,
  ENR,
  OUTCOME,
  STATUS,
  hasAdmissions,
  tone,
  useAdMe,
  type AdMe,
  type Sch,
} from "@/components/admissions/shared";
import { academicYearOptions, formatAcademicYear } from "@/lib/academic-year";
import { useT, t as tt, localeOf } from "@/i18n";
import { tw } from "@/i18n/ws28";
import { lo } from "@/i18n/ws28";

const fmt = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString(lo("ar-SA-u-ca-gregory-nu-latn"), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const day = (v: unknown) => (v ? String(v).slice(0, 10) : "—");
const Pill = ({ s }: { s: string }) => (
  <span className={"inline-flex rounded-full px-2 py-0.5 text-xs font-semibold " + tone(s)}>
    {STATUS[s] ?? s}
  </span>
);
const uniq = (a: Sch[][]) => [...new Map(a.flat().map((s) => [s.id, s])).values()];

export function AdmissionsPage({ sp, go }: { sp: AdSearch; go: (s: AdSearch) => void }) {
  const tt = useT();
  const { active } = useSession();
  const me = useAdMe(active?.orgId ?? null);
  if (!active) return null;
  if (me.isLoading) return <LoadingState />;
  if (me.error)
    return <ErrorState message={arabicError(me.error)} onRetry={() => void me.refetch()} />;
  if (!me.data?.enabled)
    return (
      <>
        <PageHeader title={tt("w28.301")} />
        <SectionLocked />
      </>
    );
  const c = me.data.caps!;
  const canSettings = !!me.data.org_level || c.settings.length > 0;
  // «الطلاب الحاليون» tab removed (prompt-389): without admissions rights there is nothing left to open here
  if (!hasAdmissions(me.data) && !me.data.owner) return <ForbiddenState />;
  const tabs: [NonNullable<AdSearch["tab"]>, string, typeof Users][] = [
    ["summary", tt("w28.302"), BarChart3],
    ["apps", tt("w28.303"), UserPlus],
    ["transfers", "النقل الداخلي", ArrowLeftRight],
    ["family_requests", tt("w28.304"), Users],
    ...(canSettings
      ? [
          ["settings", tt("w28.305"), Settings2] as [
            NonNullable<AdSearch["tab"]>,
            string,
            typeof Users,
          ],
        ]
      : []),
  ];
  const tab =
    sp.r || sp.new
      ? "apps"
      : sp.tr
        ? "transfers"
        : sp.tab && tabs.some((t) => t[0] === sp.tab)
          ? sp.tab
          : "apps";
  const orgId = active.orgId!;
  let body: React.ReactNode;
  if (sp.tr)
    body = (
      <InternalTransferDetail
        id={sp.tr}
        direction={sp.dir === "incoming" ? "incoming" : "outgoing"}
        back={() =>
          go({
            tab: "transfers",
            dir: sp.dir === "incoming" ? "incoming" : "outgoing",
          })
        }
      />
    );
  else if (sp.r) body = <AppDetail id={sp.r} back={() => go({ tab: "apps" })} />;
  else if (sp.new)
    body = (
      <NewApp
        orgId={orgId}
        schools={c.create}
        done={(id) => go({ r: id })}
        cancel={() => go({ tab: "apps" })}
      />
    );
  else if (tab === "summary") body = <Summary orgId={orgId} me={me.data} go={go} />;
  else if (tab === "apps")
    body = (
      <AppList
        key={JSON.stringify(sp)}
        orgId={orgId}
        orgName={active.orgName ?? ""}
        me={me.data}
        sp={sp}
        go={go}
      />
    );
  else if (tab === "transfers") body = <InternalTransfers orgId={orgId} sp={sp} go={go} />;
  else if (tab === "students")
    body = <Students orgId={orgId} orgName={active.orgName ?? ""} me={me.data} />;
  else if (tab === "family_requests") body = <FamilyRequests staff />;
  else body = <SettingsTab orgId={orgId} />;
  const requestTab = tab === "apps" || tab === "transfers";
  return (
    <div className="space-y-5">
      {tab !== "family_requests" && (
        <PageHeader
          title={
            tab === "apps" ? tt("w28.306") : (tabs.find(([k]) => k === tab)?.[1] ?? tt("w28.301"))
          }
        />
      )}
      {requestTab && (
        <PageSections
          label="طلبات القبول"
          value={tab}
          items={[
            { value: "apps", label: "طلبات القبول الخارجية", icon: UserPlus },
            {
              value: "transfers",
              label: "طلبات القبول الداخلية",
              icon: ArrowLeftRight,
            },
          ]}
          onValueChange={(value) =>
            go(value === "transfers" ? { tab: "transfers", dir: "outgoing" } : { tab: "apps" })
          }
        />
      )}
      {body}
    </div>
  );
}

function Summary({ orgId, me, go }: { orgId: string; me: AdMe; go: (s: AdSearch) => void }) {
  const tt = useT();
  const [school, setSchool] = useState("");
  const schools = uniq([me.caps!.view, me.caps!.view_branch, me.caps!.students]);
  const q = useQuery({
    queryKey: ["ad-summary", orgId, school],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_summary", {
        _org: orgId,
        _school: school || null,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  const open = (s: AdSearch) => go({ tab: "apps", ...s });
  const K = ({ l, v, s, t }: { l: string; v: unknown; s: AdSearch; t?: "warn" | "danger" }) => (
    <button className="text-start" onClick={() => open(s)}>
      <Stat
        label={l}
        value={Number(v ?? 0)}
        tone={t === "danger" ? "bad" : t === "warn" ? "warn" : "default"}
      />
    </button>
  );
  const st = d["students"] as Row | null;
  return (
    <div className="space-y-4">
      {schools.length > 1 && (
        <Toolbar>
          <Field label={tt("w28.307")}>
            <select
              className={selectCls("w-56", true)}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              <option value="">{tt("w28.308")}</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        </Toolbar>
      )}
      <StatGrid cols={4}>
        <K l={tt("w28.309")} v={d["new"]} s={{ status: "new" }} />
        <K l={tt("w28.310")} v={d["unassigned"]} s={{ assignee: "none" }} t="warn" />
        <K l={tt("w28.311")} v={d["mine"]} s={{ assignee: "me" }} />
        <K l={tt("w28.312")} v={d["following"]} s={{ status: "following" }} />
        <K l={tt("w28.313")} v={d["incomplete"]} s={{ status: "incomplete" }} t="warn" />
        <K l={tt("w28.314")} v={d["evaluating"]} s={{ status: "evaluating" }} />
        <K l={tt("w28.315")} v={d["waitlist"]} s={{ status: "waitlist" }} />
        <K l={tt("w28.316")} v={d["accepted"]} s={{ status: "accepted" }} />
        <K l={tt("w28.317")} v={d["rejected"]} s={{ status: "rejected" }} />
        <K l={tt("w28.318")} v={d["due"]} s={{ due: "due" }} t="warn" />
        <K l={tt("w28.319")} v={d["overdue"]} s={{ due: "overdue" }} t="danger" />
        <K l={tt("w28.320")} v={d["linked"]} s={{ linked: "1" }} />
        {me.org_level && (
          <K l={tt("w28.321")} v={d["pending_branch"]} s={{ pending: "1" }} t="warn" />
        )}
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-3">
        {(["by_branch", "by_stage", "by_source"] as const).map((k) => (
          <Panel
            key={k}
            title={
              {
                by_branch: tt("w28.322"),
                by_stage: tt("w28.323"),
                by_source: tt("w28.324"),
              }[k]
            }
          >
            <ul className="space-y-1 text-sm">
              {(d[k] as Row[]).length ? (
                (d[k] as Row[]).map((r) => (
                  <li key={r["name"]} className="flex justify-between">
                    <span>
                      {r["name"] === "manual"
                        ? tt("w28.325")
                        : r["name"] === "wordpress"
                          ? tt("w28.326")
                          : r["name"]}
                    </span>
                    <b className="tabular-nums">{r["n"]}</b>
                  </li>
                ))
              ) : (
                <li className="text-muted-foreground">{tt("w28.327")}</li>
              )}
            </ul>
          </Panel>
        ))}
      </div>
      <Panel title={tt("w28.328")}>
        <p className="text-sm">
          {tt("w28.329")} <b>{d["avg_take_h"] ?? "—"}</b> {tt("w28.330")}{" "}
          <b>{d["avg_contact_h"] ?? "—"}</b> {tt("w28.331")} <b>{d["avg_decide_d"] ?? "—"}</b>{" "}
          {tt("w28.332")}
        </p>
      </Panel>
      {st && (
        <Panel title={tt("w28.333")}>
          <p className="mb-2 text-xs text-muted-foreground">{tt("w28.334")}</p>
          <StatGrid cols={4}>
            <Stat label={tt("w28.335")} value={Number(st["total"] ?? 0)} />
            <Stat label={tt("w28.336")} value={Number(st["enrolled"] ?? 0)} />
            <Stat
              label={tt("w28.337")}
              value={
                Number(st["missing_capacity"]) > 0 ? tw("غير مكتملة") : Number(st["capacity"] ?? 0)
              }
              hint={
                Number(st["missing_capacity"]) > 0
                  ? tt("w28.338", { p0: st["missing_capacity"] })
                  : undefined
              }
            />
            <Stat
              label={tt("w28.339")}
              value={
                Number(st["missing_capacity"]) > 0
                  ? "—"
                  : Math.max(0, Number(st["capacity"]) - Number(st["enrolled"]))
              }
            />
          </StatGrid>
        </Panel>
      )}
    </div>
  );
}

const HEAD = [
  "رقم الطلب",
  "الطالب",
  "ولي الأمر",
  "الجوال",
  "الفرع",
  "المرحلة",
  "الصف",
  "الحالة",
  "المسؤول",
  "المتابعة",
  "تاريخ التقديم",
  "المصدر",
  "مرتبط بطالب",
];
const rowCells = (r: Row) => [
  r["ref"],
  r["student_name"],
  r["guardian_name"],
  r["guardian_phone"],
  r["school_name"] ?? tt("w28.321"),
  r["stage"] ?? tt("w28.340"),
  r["grade"] ?? tt("w28.340"),
  STATUS[r["status"]] ?? r["status"],
  r["assignee_name"] ?? tt("w28.341"),
  day(r["next_follow"]),
  day(r["submitted_at"]),
  r["source"] === "manual" ? tt("w28.342") : tt("w28.343"),
  r["student_id"] ? tt("w28.344") : tt("w28.345"),
];

function AppList({
  orgId,
  orgName,
  me,
  sp,
  go,
}: {
  orgId: string;
  orgName: string;
  me: AdMe;
  sp: AdSearch;
  go: (s: AdSearch) => void;
}) {
  const tt = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(sp.status ?? "");
  const [school, setSchool] = useState("");
  const [page, setPage] = useState(1);
  const schools = uniq([me.caps!.view, me.caps!.view_branch]);
  const f: Row = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(school ? { school } : {}),
    ...(sp.assignee ? { assignee: sp.assignee } : {}),
    ...(sp.due ? { due: sp.due } : {}),
    ...(sp.pending ? { pending: "1" } : {}),
    ...(sp.linked ? { linked: sp.linked } : {}),
  };
  const list = useQuery({
    queryKey: ["ad-list", orgId, f, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_list", {
        _org: orgId,
        _f: f,
        _limit: 25,
        _offset: (page - 1) * 25,
      });
      if (error) throw error;
      return data as { total: number; rows: Row[] };
    },
  });
  const canExport = me.caps!.export.length > 0 || !!me.org_level;
  async function doExport(kind: "x" | "p") {
    const { data, error } = await db.rpc("ad_list", {
      _org: orgId,
      _f: { ...f, export: true },
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const rows = (data as { rows: Row[] }).rows.map(rowCells);
    const meta = {
      title: tt("w28.346"),
      school: orgName,
      filters: [
        status && tt("w28.81", { p0: STATUS[status] ?? status }),
        school &&
          tt("w28.347", {
            name: schools.find((s) => s.id === school)?.name ?? "",
          }),
        q && tt("w28.348", { q }),
        sp.assignee && tt("w28.349"),
        sp.due && tt("w28.350"),
      ].filter(Boolean) as string[],
    };
    if (kind === "x") exportXlsx(meta, HEAD.map(tw), rows);
    else await exportPdf(meta, HEAD.map(tw), rows);
  }
  const chips = [
    sp.assignee === "me" && tt("w28.311"),
    sp.assignee === "none" && tt("w28.310"),
    sp.due === "due" && tt("w28.351"),
    sp.due === "overdue" && tt("w28.319"),
    sp.pending && tt("w28.321"),
    sp.linked === "1" && tt("w28.352"),
  ].filter(Boolean) as string[];
  return (
    <div className="space-y-3">
      <Toolbar
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => void doExport("x")}>
                  <FileDown className="size-4" />
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => void doExport("p")}>
                  <Printer className="size-4" />
                  PDF
                </Button>
              </>
            )}
            {me.caps!.create.length > 0 && (
              <Button size="sm" onClick={() => go({ new: "1" })}>
                <Plus className="size-4" />
                {tt("w28.353")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder={tt("w28.354")}
        />
        <Field label={tt("w28.63")}>
          <select
            className={selectCls("w-44", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{tt("w28.355")}</option>
            <option value="open">{tt("w28.356")}</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {schools.length > 1 && (
          <Field label={tt("w28.307")}>
            <select
              className={selectCls("w-44", true)}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{tt("w28.355")}</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {chips.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            {chips.map((c) => (
              <span key={c} className="rounded-full bg-primary/10 px-2 py-1 text-primary">
                {c}
              </span>
            ))}
            <button className="underline" onClick={() => go({ tab: "apps" })}>
              {tt("w28.170")}
            </button>
          </div>
        )}
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data!.rows.length ? (
        <EmptyState title={tt("w28.357")} hint={tt("w28.358")} />
      ) : (
        <TableCard caption={tt("w28.359", { total: list.data!.total })}>
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  tt("w28.360"),
                  tt("w28.361"),
                  tt("w28.362"),
                  tt("w28.307"),
                  tt("w28.363"),
                  tt("w28.63"),
                  tt("w28.364"),
                  tt("w28.365"),
                ].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.data!.rows.map((r) => (
                <tr key={r["id"]} className={TRC} onClick={() => go({ r: r["id"] })}>
                  <td className={TD}>
                    <bdi dir="ltr">{r["ref"]}</bdi>
                  </td>
                  <td className={TD + " font-semibold"}>
                    {r["student_name"]}
                    {r["student_id"] && (
                      <span className="ms-1 text-[11px] text-success">{tt("w28.366")}</span>
                    )}
                  </td>
                  <td className={TD}>
                    {r["guardian_name"] ?? "—"}
                    <div className="text-xs text-muted-foreground">
                      <bdi dir="ltr">{r["guardian_phone"]}</bdi>
                    </div>
                  </td>
                  <td className={TD}>
                    {r["school_name"] ?? (
                      <span className="text-warning-foreground">{tt("w28.321")}</span>
                    )}
                  </td>
                  <td className={TD}>{r["stage"] ?? tt("w28.340")}</td>
                  <td className={TD}>
                    <Pill s={r["status"]} />
                  </td>
                  <td className={TD}>
                    {r["assignee_name"] ?? (
                      <span className="text-muted-foreground">{tt("w28.341")}</span>
                    )}
                  </td>
                  <td className={TD + (r["overdue"] ? " font-semibold text-destructive" : "")}>
                    {day(r["next_follow"])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} total={list.data!.total} size={25} setPage={setPage} />
        </TableCard>
      )}
    </div>
  );
}

const omit = (d: Row, keys: string[], add: Row): Row => ({
  ...Object.fromEntries(Object.entries(d).filter(([k]) => !keys.includes(k))),
  ...add,
});

function NewApp({
  orgId,
  schools,
  done,
  cancel,
}: {
  orgId: string;
  schools: Sch[];
  done: (id: string) => void;
  cancel: () => void;
}) {
  const tt = useT();
  const [key] = useState(() => crypto.randomUUID());
  const [d, setD] = useState<Row>({ school: schools[0]?.id ?? "" });
  const school = d["school"] as string;
  // stages, grades and the current year come from the branch's academic structure (only available entries)
  const academic = useQuery({
    queryKey: ["ad-academic", school],
    enabled: !!school,
    staleTime: 60_000,
    queryFn: async () => {
      const [st, gr, yr] = await Promise.all([
        db
          .from("stages")
          .select("id, name")
          .eq("school_id", school)
          .eq("available", true)
          .order("sort_order"),
        db
          .from("grades")
          .select("id, name, stage_id")
          .eq("school_id", school)
          .eq("available", true)
          .order("sort_order"),
        db
          .from("academic_years")
          .select("name, is_current, start_date")
          .eq("school_id", school)
          .order("start_date", { ascending: false }),
      ]);
      if (st.error) throw st.error;
      if (gr.error) throw gr.error;
      if (yr.error) throw yr.error;
      const cur =
        (yr.data ?? []).find((y: { is_current: boolean | null }) => y.is_current) ??
        (yr.data ?? [])[0];
      return {
        stages: (st.data ?? []) as Row[],
        grades: (gr.data ?? []) as Row[],
        years: academicYearOptions(cur?.name),
      };
    },
  });
  const a = academic.data;
  const years = a?.years ?? [];
  const stageId = a?.stages.find((x) => x["name"] === d["stage"])?.["id"];
  const grades = (a?.grades ?? []).filter((g) => !stageId || g["stage_id"] === stageId);
  const year = (d["year_label"] as string | undefined) ?? years[0] ?? "";
  const m = useMutation({
    mutationFn: async () => {
      const { school: s, ...rest } = d;
      const body = { ...rest, ...(year ? { year_label: year } : {}) };
      const { data, error } = await db.rpc("ad_create", {
        _org: orgId,
        _school: s,
        _d: body,
        _key: key,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      toast.success(tt("w28.367"));
      done(id);
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const F = (k: string, l: string, ph?: string) => (
    <Field label={l}>
      <Input
        value={d[k] ?? ""}
        placeholder={ph}
        onChange={(e) => setD({ ...d, [k]: e.target.value })}
      />
    </Field>
  );
  return (
    <Panel title={tt("w28.368")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt("w28.307")}>
          <select
            className={selectCls()}
            value={school}
            onChange={(e) =>
              setD(
                omit(d, ["stage", "grade", "year_label"], {
                  school: e.target.value,
                }),
              )
            }
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {F("student_name", tt("w28.369"))}
        {F("guardian_name", tt("w28.370"))}
        {F("guardian_phone", tt("w28.371"), "05xxxxxxxx")}
        {F("email", tt("w28.372"))}
        <Field label={tt("w28.363")}>
          <select
            aria-label={tt("w28.363")}
            className={selectCls()}
            disabled={!a}
            value={d["stage"] ?? ""}
            onChange={(e) => setD(omit(d, ["grade"], { stage: e.target.value || undefined }))}
          >
            <option value="">
              {academic.isLoading
                ? tt("w28.373")
                : a?.stages.length
                  ? tt("w28.374")
                  : tt("w28.375")}
            </option>
            {a?.stages.map((x) => (
              <option key={x["id"]} value={x["name"]}>
                {x["name"]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tt("w28.376")}>
          <select
            aria-label={tt("w28.376")}
            className={selectCls()}
            disabled={!a || !d["stage"]}
            value={d["grade"] ?? ""}
            onChange={(e) => setD({ ...d, grade: e.target.value || undefined })}
          >
            <option value="">
              {!d["stage"] ? tt("w28.377") : grades.length ? tt("w28.378") : tt("w28.379")}
            </option>
            {grades.map((g) => (
              <option key={g["id"]} value={g["name"]}>
                {g["name"]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tt("w28.380")}>
          <select
            aria-label={tt("w28.380")}
            className={selectCls()}
            disabled={!years.length}
            value={year}
            onChange={(e) => setD({ ...d, year_label: e.target.value })}
          >
            {!years.length && <option value="">{tt("w28.381")}</option>}
            {years.map((y, i) => (
              <option key={y} value={y}>
                {y}
                {i === 0 ? tt("w28.382") : ""}
              </option>
            ))}
          </select>
        </Field>
        {academic.error && (
          <p className="text-sm text-destructive sm:col-span-2">{arabicError(academic.error)}</p>
        )}
        <Field label={tt("w28.383")} className="sm:col-span-2">
          <Textarea
            value={d["notes"] ?? ""}
            onChange={(e) => setD({ ...d, notes: e.target.value })}
          />
        </Field>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{tt("w28.384")}</p>
      <div className="mt-3 flex gap-2">
        <Button disabled={m.isPending} onClick={() => m.mutate()}>
          {tt("w28.385")}
        </Button>
        <Button variant="outline" onClick={cancel}>
          {tt("w28.57")}
        </Button>
      </div>
    </Panel>
  );
}

function AppDetail({ id, back }: { id: string; back: () => void }) {
  const tt = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["ad-get", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const [contact, setContact] = useState<Row>({
    channel: "call",
    outcome: "reached",
  });
  const [linkQ, setLinkQ] = useState("");
  const act = useMutation({
    mutationFn: async ({ action, p }: { action: string; p: Row }) => {
      const { data, error } = await db.rpc("ad_act", {
        _id: id,
        _rev: q.data!["app"]["rev"],
        _action: action,
        _p: p,
        _key: crypto.randomUUID(),
      });
      if (error) throw error;
      return data as Row;
    },
    onSuccess: (data) => {
      qc.setQueryData(["ad-get", id], data);
      void qc.invalidateQueries({ queryKey: ["ad-list"] });
      void qc.invalidateQueries({ queryKey: ["ad-summary"] });
      toast.success(tt("w28.386"));
    },
    onError: (e) => {
      toast.error(arabicError(e));
      void q.refetch();
    },
  });
  const cands = useQuery({
    queryKey: ["ad-cand", id, linkQ],
    enabled: linkQ.trim().length >= 2 && !!q.data?.["caps"]?.["link"],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_link_candidates", {
        _id: id,
        _q: linkQ,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={back} />;
  const a = q.data!["app"] as Row;
  const c = q.data!["caps"] as Record<string, boolean>;
  const ev = q.data!["events"] as Row[];
  const closed = ["accepted", "rejected", "withdrawn", "closed"].includes(a["status"]);
  const run = (action: string, p: Row = {}) => act.mutate({ action, p });
  const withReason = async (action: string, msg: string, p: Row = {}) => {
    const r = await askText(msg, { required: true });
    if (r) run(action, { ...p, reason: r });
  };
  const info: [string, React.ReactNode][] = [
    [tt("w28.361"), a["student_name"]],
    [tt("w28.362"), a["guardian_name"] ?? "—"],
    [
      tt("w28.387"),
      <bdi dir="ltr" key="p">
        {a["guardian_phone"] ?? "—"}
      </bdi>,
    ],
    [tt("w28.388"), a["email"] ?? "—"],
    [tt("w28.307"), a["school_name"] ?? tt("w28.389", { p0: a["raw_school"] ?? "—" })],
    [tt("w28.363"), a["stage"] ?? tt("w28.340")],
    [tt("w28.376"), a["grade"] ?? tt("w28.340")],
    [tt("w28.380"), a["year_label"] ? formatAcademicYear(a["year_label"]) : tt("w28.340")],
    [tt("w28.390"), a["source"] === "manual" ? tt("w28.325") : tt("w28.326")],
    [tt("w28.391"), fmt(a["submitted_at"])],
    [tt("w28.392"), fmt(a["received_at"])],
    [tt("w28.364"), a["assignee_name"] ?? tt("w28.341")],
    [tt("w28.393"), day(a["next_follow"])],
    [tt("w28.394"), a["student_label"] ?? tt("w28.395")],
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
        <Button variant="ghost" size="sm" onClick={back}>
          {tt("w28.396")}
        </Button>
        <h2 className="text-lg font-bold">{a["student_name"]}</h2>
        <bdi dir="ltr" className="text-sm text-muted-foreground">
          {a["ref"]}
        </bdi>
        <Pill s={a["status"]} />
        {a["missing"] && (
          <span className="text-sm text-warning-foreground">
            {tt("w28.397")} {a["missing"]}
          </span>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={tt("w28.398")} className="lg:col-span-2">
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
            {info.map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="w-28 shrink-0 text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {a["notes"] && (
            <p className="mt-3 rounded-lg bg-muted/50 p-2 text-sm">
              {tt("w28.399")} {a["notes"]}
            </p>
          )}
          {a["decision_note"] && (
            <p className="mt-2 text-sm">
              {tt("w28.400")} {a["decision_note"]}
            </p>
          )}
        </Panel>
        <Panel title={tt("w28.401")}>
          <div className="flex flex-col gap-2">
            {a["status"] === "new" && c["contact"] && (
              <Button size="sm" onClick={() => run("receive")}>
                {tt("w28.402")}
              </Button>
            )}
            {!a["assignee"] && c["contact"] && a["school_id"] && (
              <Button size="sm" variant="outline" onClick={() => run("claim")}>
                {tt("w28.403")}
              </Button>
            )}
            {c["edit"] && !closed && (
              <>
                <select
                  aria-label={tt("w28.404")}
                  className={selectCls("", true)}
                  value=""
                  onChange={async (e) => {
                    const s = e.target.value;
                    if (!s) return;
                    if (s === "incomplete") {
                      const m = await askText(tt("w28.405"), {
                        required: true,
                      });
                      if (m) run("status", { status: s, missing: m });
                    } else if (s === "withdrawn" || s === "closed")
                      void withReason("status", tt("w28.406") + STATUS[s], {
                        status: s,
                      });
                    else run("status", { status: s });
                  }}
                >
                  <option value="">{tt("w28.407")}</option>
                  {["following", "incomplete", "evaluating", "waitlist", "withdrawn", "closed"].map(
                    (s) => (
                      <option key={s} value={s}>
                        {STATUS[s]}
                      </option>
                    ),
                  )}
                </select>
              </>
            )}
            {c["decide"] && !closed && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={async () => {
                    const n = await askText(tt("w28.408"));
                    if (n !== null) run("decide", { decision: "accepted", note: n });
                  }}
                >
                  {tt("w28.409")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() =>
                    void withReason("decide", tt("w28.410"), {
                      decision: "rejected",
                    })
                  }
                >
                  {tt("w28.411")}
                </Button>
              </div>
            )}
            {closed && (c["edit"] || c["decide"]) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void withReason("reopen", tt("w28.412"))}
              >
                {tt("w28.413")}
              </Button>
            )}
            {c["assign"] && (
              <select
                aria-label={tt("w28.414")}
                className={selectCls("", true)}
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    run("assign", {
                      user: e.target.value === "-" ? null : e.target.value,
                    });
                }}
              >
                <option value="">{tt("w28.415")}</option>
                {(q.data!["assignees"] as Row[]).map((u) => (
                  <option key={u["id"]} value={u["id"]}>
                    {u["name"]}
                  </option>
                ))}
                <option value="-">{tt("w28.416")}</option>
              </select>
            )}
            {c["transfer"] && (
              <select
                aria-label={tt("w28.417")}
                className={selectCls("", true)}
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    void withReason("transfer", tt("w28.418"), {
                      school: e.target.value,
                    });
                }}
              >
                <option value="">{tt("w28.419")}</option>
                {(q.data!["branches"] as Row[]).map((s) => (
                  <option key={s["id"]} value={s["id"]}>
                    {s["name"]}
                  </option>
                ))}
              </select>
            )}
            {c["set_branch"] && (
              <select
                aria-label={tt("w28.420")}
                className={selectCls("", true)}
                value=""
                onChange={(e) => {
                  if (e.target.value) run("set_branch", { school: e.target.value });
                }}
              >
                <option value="">{tt("w28.421")}</option>
                {(q.data!["branches"] as Row[]).map((s) => (
                  <option key={s["id"]} value={s["id"]}>
                    {s["name"]}
                  </option>
                ))}
              </select>
            )}
            {c["edit"] && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const g = await askText(tt("w28.422"));
                  if (g === null) return;
                  const y = await askText(tt("w28.380"));
                  if (y === null) return;
                  run("edit", { grade: g, year_label: y });
                }}
              >
                {tt("w28.423")}
              </Button>
            )}
          </div>
        </Panel>
      </div>
      {c["contact"] && (
        <Panel title={tt("w28.424")}>
          <div className="grid gap-2 sm:grid-cols-4">
            <Field label={tt("w28.425")}>
              <select
                className={selectCls("", true)}
                value={contact["channel"]}
                onChange={(e) => setContact({ ...contact, channel: e.target.value })}
              >
                {Object.entries(CHANNEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tt("w28.426")}>
              <select
                className={selectCls("", true)}
                value={contact["outcome"]}
                onChange={(e) => setContact({ ...contact, outcome: e.target.value })}
              >
                {Object.entries(OUTCOME).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tt("w28.427")}>
              <Input
                type="date"
                className="h-9"
                value={contact["next_follow"] ?? ""}
                onChange={(e) => setContact({ ...contact, next_follow: e.target.value })}
              />
            </Field>
            <Field label={tt("w28.428")}>
              <Input
                className="h-9"
                value={contact["note"] ?? ""}
                onChange={(e) => setContact({ ...contact, note: e.target.value })}
              />
            </Field>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={act.isPending}
              onClick={() => {
                run("contact", contact);
                setContact({ channel: "call", outcome: "reached" });
              }}
            >
              {tt("w28.429")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const n = await askText(tt("w28.430"), { required: true });
                if (n) run("note", { note: n });
              }}
            >
              {tt("w28.431")}
            </Button>
          </div>
        </Panel>
      )}
      {c["link"] && (
        <Panel title={tt("w28.432")}>
          <p className="mb-2 text-xs text-muted-foreground">{tt("w28.433")}</p>
          <div className="flex flex-wrap gap-2">
            <Input
              className="h-9 w-64"
              placeholder={tt("w28.434")}
              value={linkQ}
              onChange={(e) => setLinkQ(e.target.value)}
            />
            {a["student_id"] && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void withReason("unlink", tt("w28.435"))}
              >
                {tt("w28.436")}
              </Button>
            )}
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {(cands.data ?? []).map((s) => (
              <li key={s["id"]} className="flex items-center gap-2">
                {s["name"]}{" "}
                {s["national_id"] && (
                  <span className="text-xs text-muted-foreground">{s["national_id"]}</span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    if (a["student_id"])
                      void withReason("link", tt("w28.437"), {
                        student: s["id"],
                      });
                    else run("link", { student: s["id"] });
                  }}
                >
                  {tt("w28.438")}
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title={tt("w28.439")} count={ev.length}>
        <ol className="space-y-2 text-sm">
          {ev.map((e) => (
            <li key={e["id"]} className="border-s-2 border-primary/30 ps-3">
              <div className="flex flex-wrap gap-2">
                <b>{ACTION[e["action"]] ?? e["action"]}</b>
                {e["channel"] && (
                  <span>
                    {CHANNEL[e["channel"]]} · {OUTCOME[e["outcome"]]}
                  </span>
                )}
                {e["after"]?.["status"] && (
                  <span>
                    <i className="not-italic ltr:hidden">← </i>
                    <i className="not-italic rtl:hidden">→ </i>
                    {STATUS[e["after"]["status"]]}
                  </span>
                )}
                {e["after"]?.["assignee"] !== undefined && (
                  <span>
                    <i className="not-italic ltr:hidden">← </i>
                    <i className="not-italic rtl:hidden">→ </i>
                    {e["after"]["assignee"] ?? tt("w28.341")}
                  </span>
                )}
                {e["after"]?.["school"] && (
                  <span>
                    <i className="not-italic ltr:hidden">← </i>
                    <i className="not-italic rtl:hidden">→ </i>
                    {e["after"]["school"]}
                  </span>
                )}
                {e["after"]?.["student"] && (
                  <span>
                    <i className="not-italic ltr:hidden">← </i>
                    <i className="not-italic rtl:hidden">→ </i>
                    {e["after"]["student"]}
                  </span>
                )}
                {e["after"]?.["next_follow"] && (
                  <span>
                    {tt("w28.440")} {e["after"]["next_follow"]}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {e["actor"] ?? tt("w28.441")} · {fmt(e["at"])}
                </span>
              </div>
              {e["body"] && <p className="text-muted-foreground">{e["body"]}</p>}
              {e["action"] === "edit" && e["before"] && (
                <p className="text-xs text-muted-foreground">
                  {tt("w28.442")}{" "}
                  {Object.entries(e["before"] as Row)
                    .filter(([k, v]) => v !== (e["after"] as Row)?.[k])
                    .map(([k, v]) => `${k}=${v ?? "—"}`)
                    .join(tt("w28.443")) || "—"}
                </p>
              )}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

function Students({ orgId, orgName, me }: { orgId: string; orgName: string; me: AdMe }) {
  const tt = useT();
  const [q, setQ] = useState("");
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const f: Row = {
    ...(q ? { q } : {}),
    ...(school ? { school } : {}),
    ...(status ? { status } : {}),
  };
  const l = useQuery({
    queryKey: ["ad-students", orgId, f, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_students", {
        _org: orgId,
        _f: f,
        _limit: 25,
        _offset: (page - 1) * 25,
      });
      if (error) throw error;
      return data as { total: number; rows: Row[] };
    },
  });
  const H = [
    tt("w28.361"),
    tt("w28.307"),
    tt("w28.444"),
    tt("w28.363"),
    tt("w28.376"),
    tt("w28.445"),
    tt("w28.446"),
    tt("w28.447"),
    tt("w28.448"),
  ];
  const cells = (r: Row) => [
    r["full_name"],
    r["school_name"],
    r["year_name"] ? formatAcademicYear(r["year_name"]) : "—",
    r["stage_name"] ?? "—",
    r["grade_name"] ?? "—",
    r["section_name"] ?? "—",
    ENR[r["enr_status"] ?? "none"] ?? r["enr_status"],
    r["has_login"] ? tt("w28.449") : tt("w28.450"),
    r["app_ref"] ?? "—",
  ];
  async function exp(kind: "x" | "p") {
    const { data, error } = await db.rpc("ad_students", {
      _org: orgId,
      _f: { ...f, export: true },
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const meta = {
      title: tt("w28.451"),
      school: orgName,
      filters: [
        q && tt("w28.348", { q }),
        status && tt("w28.452", { p0: ENR[status] ?? status }),
      ].filter(Boolean) as string[],
    };
    const rows = (data as { rows: Row[] }).rows.map(cells);
    if (kind === "x") exportXlsx(meta, H, rows);
    else await exportPdf(meta, H, rows);
  }
  const canExp = me.caps!.export.length > 0 || !!me.owner;
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{tt("w28.453")}</p>
      <Toolbar
        actions={
          canExp ? (
            <>
              <Button variant="outline" size="sm" onClick={() => void exp("x")}>
                <FileDown className="size-4" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={() => void exp("p")}>
                <Printer className="size-4" />
                PDF
              </Button>
            </>
          ) : undefined
        }
      >
        <SearchBox
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder={tt("w28.454")}
        />
        {me.caps!.students.length > 1 && (
          <Field label={tt("w28.307")}>
            <select
              className={selectCls("w-44", true)}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{tt("w28.355")}</option>
              {me.caps!.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={tt("w28.446")}>
          <select
            className={selectCls("w-40", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{tt("w28.355")}</option>
            {Object.entries(ENR).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </Toolbar>
      {l.isLoading ? (
        <LoadingState />
      ) : l.error ? (
        <ErrorState message={arabicError(l.error)} />
      ) : !l.data!.rows.length ? (
        <EmptyState title={tt("w28.455")} />
      ) : (
        <TableCard caption={tt("w28.456", { total: l.data!.total })}>
          <table className="w-full text-sm">
            <thead>
              <tr>
                {H.map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {l.data!.rows.map((r) => (
                <tr key={r["id"]} className={TR}>
                  {cells(r).map((v, i) => (
                    <td key={i} className={TD}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} total={l.data!.total} size={25} setPage={setPage} />
        </TableCard>
      )}
    </div>
  );
}

const PUBLISHED_ORIGIN = "https://project--45bfe8fb-92a3-482f-bb8a-47942fa599de.lovable.app";
const FORM_SCHOOLS = ["قناديل الشرق", "أجيال المعالي", "الضاحية (بنات)", "الضاحية (بنين)"];
function SettingsTab({ orgId }: { orgId: string }) {
  const tt = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["ad-settings", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_settings_get", { _org: orgId });
      if (error) throw error;
      return data as Row;
    },
  });
  const [defs, setDefs] = useState<Row | null>(null);
  const [map, setMap] = useState<Row | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const org = q.data!["org_level"];
      const { error } = await db.rpc("ad_settings_save", {
        _org: orgId,
        _defaults: defs ?? {},
        _school_map: org ? (map ?? cur["school_map"] ?? {}) : null,
        _stage_map: null,
        _year: org ? (year ?? cur["year_label"] ?? "") : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tt("w28.457"));
      void qc.invalidateQueries({ queryKey: ["ad-settings", orgId] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const cur = (q.data!["settings"] ?? {}) as Row;
  const schools = q.data!["schools"] as Row[];
  const d = defs ?? cur["defaults"] ?? {};
  const m = map ?? cur["school_map"] ?? {};
  return (
    <div className="space-y-4">
      <Panel title={tt("w28.458")}>
        <p className="mb-2 text-xs text-muted-foreground">{tt("w28.459")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {schools.map((s) => (
            <Field key={s["id"]} label={s["name"]}>
              <select
                disabled={!s["editable"]}
                className={selectCls("", true)}
                value={d[s["id"]] ?? ""}
                onChange={(e) => setDefs({ ...d, [s["id"]]: e.target.value })}
              >
                <option value="">{tt("w28.460")}</option>
                {(s["staff"] as Row[]).map((u) => (
                  <option key={u["id"]} value={u["id"]}>
                    {u["name"]}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </Panel>
      {q.data!["org_level"] && (
        <Panel title={tt("w28.461")}>
          <p className="mb-2 text-xs text-muted-foreground">{tt("w28.462")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {FORM_SCHOOLS.map((k) => (
              <Field key={k} label={`«${tw(k)}»`}>
                <select
                  className={selectCls("", true)}
                  value={m[k] ?? ""}
                  onChange={(e) => setMap({ ...m, [k]: e.target.value })}
                >
                  <option value="">{tt("w28.463")}</option>
                  {schools.map((s) => (
                    <option key={s["id"]} value={s["id"]}>
                      {s["name"]}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
            <Field label={tt("w28.464")}>
              <Input
                className="h-9"
                placeholder={tt("w28.465")}
                value={year ?? cur["year_label"] ?? ""}
                onChange={(e) => setYear(e.target.value)}
              />
            </Field>
          </div>
        </Panel>
      )}
      <Button disabled={save.isPending} onClick={() => save.mutate()}>
        {tt("w28.466")}
      </Button>
      {q.data!["org_level"] && <Connections orgId={orgId} />}
    </div>
  );
}

/** Website connections: the signing key is shown once (create/rotate) and never again; the owner pastes it into the WordPress plugin. */
function Connections({ orgId }: { orgId: string }) {
  const tt = useT();
  const l = useQuery({
    queryKey: ["ad-sources", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_source_list", { _org: orgId });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [shown, setShown] = useState<{ id: string; secret: string } | null>(null);
  // WordPress must call the published app (the preview is private), so show the stable published address.
  const host = typeof window === "undefined" ? "" : window.location.origin;
  const isPreview = !host || /localhost|id-preview--|lovableproject\.com/.test(host);
  const endpoint = `${isPreview ? PUBLISHED_ORIGIN : host}/api/public/admissions/wordpress`;
  async function create() {
    const n = await askText(tt("w28.467"), { required: true });
    if (!n) return;
    const { data, error } = await db.rpc("ad_source_create", {
      _org: orgId,
      _name: n,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    setShown(data as { id: string; secret: string });
    void l.refetch();
  }
  async function rotate(id: string) {
    const { data, error } = await db.rpc("ad_source_rotate", { _id: id });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    setShown(data as { id: string; secret: string });
    void l.refetch();
  }
  async function toggle(id: string, on: boolean) {
    const { error } = await db.rpc("ad_source_set_active", {
      _id: id,
      _active: on,
    });
    if (error) toast.error(arabicError(error));
    void l.refetch();
  }
  return (
    <Panel
      title={tt("w28.468")}
      actions={
        <Button size="sm" variant="outline" onClick={() => void create()}>
          <Plus className="size-4" />
          {tt("w28.469")}
        </Button>
      }
    >
      <div className="mb-3 space-y-1 rounded-xl border bg-muted/40 p-3 text-sm">
        <p className="font-semibold">{tt("w28.470")}</p>
        <p className="flex flex-wrap items-center gap-2">
          <bdi dir="ltr" className="select-all break-all font-mono text-xs">
            {endpoint}
          </bdi>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void navigator.clipboard.writeText(endpoint).then(() => toast.success(tt("w28.471")))
            }
          >
            {tt("w28.472")}
          </Button>
        </p>
        <p className="text-xs text-muted-foreground">{tt("w28.473")}</p>
      </div>
      {shown && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm"
        >
          <p className="font-bold">{tt("w28.474")}</p>
          <p>
            {tt("w28.475")}{" "}
            <bdi dir="ltr" className="select-all font-mono">
              {shown.id}
            </bdi>
          </p>
          <p className="break-all">
            {tt("w28.476")}{" "}
            <bdi dir="ltr" className="select-all font-mono">
              {shown.secret}
            </bdi>
          </p>
          <Button size="sm" variant="ghost" onClick={() => setShown(null)}>
            {tt("w28.477")}
          </Button>
        </div>
      )}
      {l.isLoading ? (
        <LoadingState />
      ) : !l.data?.length ? (
        <p className="text-sm text-muted-foreground">{tt("w28.478")}</p>
      ) : (
        <ul className="divide-y text-sm">
          {l.data.map((s) => (
            <li key={s["id"]} className="flex flex-wrap items-center gap-2 py-2">
              <b>{s["name"]}</b>
              <span className={s["is_active"] ? "text-success" : "text-muted-foreground"}>
                {s["is_active"] ? tt("w28.449") : tt("w28.479")}
              </span>
              <span className="text-muted-foreground">
                {tt("w28.480")} {s["secret_hint"]} {tt("w28.481")} {s["received"]} {tt("w28.482")}{" "}
                {fmt(s["last_seen_at"])}
              </span>
              {s["last_error"] && <span className="text-destructive">{s["last_error"]}</span>}
              <span className="ms-auto flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => void rotate(s["id"])}>
                  {tt("w28.483")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void toggle(s["id"], !s["is_active"])}
                >
                  {s["is_active"] ? tt("w28.484") : tt("w28.485")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
