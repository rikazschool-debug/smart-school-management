import type React from "react";
import { AddressCard } from "@/components/hr/p10";
import { EmpOpenAssets } from "@/components/hr/assets";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Download,
  FileText,
  Search,
  SlidersHorizontal,
  Plus,
  Printer,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { arabicError, useSession } from "@/lib/session";
import { exportPdf, exportXlsx } from "@/lib/export";
import { HrImport } from "@/components/hr/import";
import {
  HR_FIELDS,
  HR_GROUPS,
  HR_OPTIONS,
  ID_TYPES,
  NAME_EN_MAX,
  cleanValue,
  hasIqamaProfession,
  type HrGroup,
} from "@/lib/hr-fields";
import { bi } from "@/lib/hr-bilingual";
import { EnHint } from "@/components/hr/en-hint";
import {
  ProfileFields,
  profileForm,
  profilePayload,
  type Prof,
} from "@/components/hr/profile-fields";
import { HrPageTop } from "@/components/hr/navigation";
import { HrEmployeeList } from "@/components/hr/employee-list";
import { HrIdReadiness } from "@/components/hr/id-readiness";
import { PersonCardButton } from "@/components/people/person-card";
import { HrCategories } from "@/components/hr/categories";
import { EmployeePrintDialog, EmployeeSheetView } from "@/components/hr/employee-sheet";
import type { SheetAccount } from "@/lib/hr-sheet";
import { useServerFn } from "@tanstack/react-start";
import { createHrEmployeeLogin } from "@/lib/accounts.functions";
import { HrBulkActions, EmpChildren } from "@/components/hr/bulk-actions";
import {
  CENTRAL,
  GENDER,
  HR_DIRECTOR,
  STATUS,
  roleLabel,
  rpc,
  useHrMe,
  type HrAssign,
  type HrEmp,
  type HrMe,
} from "@/components/hr/shared";
import { employeeSchoolDefault } from "@/lib/staff-context";
import { assignmentChange, refreshStaffAssignment } from "@/lib/staff-assignment";
import { db } from "@/components/crud-page";
import { fmtDate, getLang, tl, useT } from "@/i18n";
import { lab } from "@/i18n/ws17";

export const Route = createFileRoute("/_authenticated/app/hr")({
  validateSearch: (s: Record<string, unknown>): { emp?: string; add?: string; imp?: string } => ({
    ...(typeof s["emp"] === "string" ? { emp: s["emp"] as string } : {}),
    ...(s["add"] ? { add: "1" } : {}),
    ...(s["imp"] ? { imp: "1" } : {}),
  }),
  head: () => ({
    meta: [
      { title: "الموارد البشرية — ركاز" },
      {
        name: "description",
        content: "ملفات الموظفين وتعييناتهم في مدارس المؤسسة.",
      },
      { property: "og:title", content: "الموارد البشرية — ركاز" },
      {
        property: "og:description",
        content: "ملفات الموظفين والدوام والخدمات الوظيفية والتقارير في ركاز.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const me = useHrMe(org);
  if (!active) return null;
  if (me.isLoading) return <LoadingState />;
  if (me.error) return <ErrorState message={arabicError(me.error)} onRetry={() => me.refetch()} />;
  const m = me.data;
  if (!m || !org) return null;
  return (
    <>
      <HrPageTop
        title={tl("الموارد البشرية")}
        desc={t("hr.home.desc")}
        nav={m.enabled}
        home={m.owner}
      />
      {!m.enabled ? (
        <SectionLocked />
      ) : !m.caps.view ? (
        <ForbiddenState />
      ) : (
        <Workspace org={org} m={m} />
      )}
    </>
  );
}

function Workspace({ org, m }: { org: string; m: HrMe }) {
  const t = useT();
  const { emp, add, imp } = Route.useSearch();
  const qc = useQueryClient();
  const all = useQuery({
    enabled: !!imp,
    queryKey: ["hr-list-all", org],
    queryFn: () =>
      rpc<HrEmp[]>("hr_employee_list", {
        _org: org,
        _school: null,
        _q: null,
        _status: null,
      }),
  });
  const nav = useNavigate({ from: "/app/hr" });
  const [q, setQ] = useState(""),
    [school, setSchool] = useState(""),
    [status, setStatus] = useState("active");
  const list = useQuery({
    queryKey: ["hr-list", org, school, q, status],
    queryFn: () =>
      rpc<HrEmp[]>("hr_employee_list", {
        _org: org,
        _school: school || null,
        _q: q || null,
        _status: status || null,
      }),
  });
  const rows = (list.data ?? []).filter((r) => status || r.status !== "archived");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [toolsOpen, setToolsOpen] = useState(false);
  const [printIds, setPrintIds] = useState<string[] | null>(null);
  const canPrint = !!m.caps.print;
  const toggleSel = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const exp = (kind: "xlsx" | "pdf") => {
    const sens = rows.some((r) => r.sensitive);
    const headers = [
      t("hr.f.employee_no"),
      t("hr.f.full_name"),
      t("hr.f.job_title"),
      t("hr.home.thSchools"),
      t("hr.c.status"),
      t("hr.home.thLogin"),
      ...(sens ? [t("hr.f.national_id")] : []),
    ];
    const data = rows.map((r) => [
      r.employee_no,
      r.full_name,
      r.job_title ?? "",
      (r.assignments ?? []).map((a) => a.school).join("، "),
      lab(t, "hr.sh.st." + r.status, STATUS[r.status] ?? r.status),
      r.has_login ? t("hr.c.yes") : t("hr.c.no"),
      ...(sens ? [r.sensitive ? (r.national_id ?? "") : t("hr.home.noPerm")] : []),
    ]);
    const meta = {
      title: t("hr.home.expTitle"),
      filters: [
        school
          ? (m.schools.find((s) => s.id === school)?.name ?? "")
          : t("hr.home.filterAllSchools"),
        status ? lab(t, "hr.sh.st." + status, STATUS[status]!) : t("hr.home.allStatuses"),
        q ? t("hr.home.filterSearch", { q }) : "",
      ].filter(Boolean),
    };
    return kind === "xlsx" ? exportXlsx(meta, headers, data) : exportPdf(meta, headers, data);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            {t("hr.home.filesTitle")}{" "}
            <span className="ms-2 text-sm font-normal text-muted-foreground">
              {list.isLoading ? "…" : rows.length}
            </span>
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {m.org_wide ? t("hr.home.scopeAll") : t("hr.home.scopeMine")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {m.caps.create && (
            <Button size="sm" onClick={() => nav({ search: { add: "1" } })}>
              <Plus className="size-4" />
              {t("hr.home.addEmp")}
            </Button>
          )}
          {m.caps.create && (
            <Button size="sm" variant="outline" onClick={() => nav({ search: { imp: "1" } })}>
              <Upload className="size-4" />
              {t("hr.home.importXlsx")}
            </Button>
          )}
          {m.caps.export && rows.length > 0 && (
            <>
              <Button variant="outline" size="sm" onClick={() => exp("xlsx")}>
                <Download className="size-4" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={() => exp("pdf")}>
                <FileText className="size-4" />
                PDF
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-y py-3">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-64">
          <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label={t("hr.home.searchAria")}
            placeholder={t("hr.home.searchPh")}
            className="ps-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          aria-label={t("hr.c.school")}
          className={selectCls("min-w-0 w-full sm:w-52")}
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        >
          <option value="">{t("hr.home.allSchools")}</option>
          {m.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("hr.c.status")}
          className={selectCls("w-full sm:w-44")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t("hr.home.allStatuses")}</option>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {lab(t, "hr.sh.st." + k, v)}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant={toolsOpen ? "secondary" : "ghost"}
          aria-expanded={toolsOpen}
          aria-controls="hr-file-tools"
          onClick={() => setToolsOpen(!toolsOpen)}
        >
          <SlidersHorizontal className="size-4" />
          {t("hr.home.tools")}
        </Button>
      </div>
      {add && m.caps.create && (
        <AddEmployee
          org={org}
          m={m}
          onClose={() => nav({ search: {} })}
          onDone={(id) => nav({ search: { emp: id } })}
        />
      )}
      {imp && m.caps.create && all.data && (
        <HrImport
          org={org}
          m={m}
          existing={all.data}
          onClose={() => nav({ search: {} })}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["hr-list"] });
            qc.invalidateQueries({ queryKey: ["hr-list-all"] });
          }}
        />
      )}
      {toolsOpen && (
        <div id="hr-file-tools" className="space-y-3 border-b pb-4">
          {m.org_wide && m.caps.edit && <HrCategories org={org} />}
          <HrIdReadiness org={org} school={school} onOpen={(id) => nav({ search: { emp: id } })} />
        </div>
      )}
      {emp && (
        <EmployeePanel
          key={emp}
          id={emp}
          org={org}
          m={m}
          onClose={() => nav({ search: {} })}
          onPrint={() => setPrintIds([emp])}
        />
      )}
      {printIds && (
        <EmployeePrintDialog org={org} ids={printIds} onClose={() => setPrintIds(null)} />
      )}
      {(canPrint || m.caps.edit) && rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={t("hr.home.selectAllAria")}
              checked={allSel}
              onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.id)))}
            />
            {t("hr.home.selectAll")}
          </label>
          <span className="text-muted-foreground">{t("hr.home.selectedN", { n: sel.size })}</span>
          {m.caps.edit && sel.size > 0 && (
            <HrBulkActions
              org={org}
              m={m}
              ids={[...sel]}
              archived={status === "archived"}
              onDone={() => {
                setSel(new Set());
                qc.invalidateQueries({ queryKey: ["hr-list"] });
              }}
            />
          )}
          {canPrint && (
            <Button
              size="sm"
              variant="outline"
              disabled={!sel.size}
              onClick={() =>
                setPrintIds(
                  rows
                    .filter((r) => sel.has(r.id))
                    .map((r) => r.id)
                    .concat([...sel].filter((id) => !rows.some((r) => r.id === id))),
                )
              }
            >
              <Printer className="size-4" />
              {t("hr.home.printSel")}
            </Button>
          )}
          {sel.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>
              {t("hr.home.clearSel")}
            </Button>
          )}
        </div>
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          title={t("hr.home.emptyTitle")}
          hint={m.caps.create ? t("hr.home.emptyHintCreate") : t("hr.home.emptyHintNo")}
        />
      ) : (
        <HrEmployeeList
          rows={rows}
          selected={sel}
          current={emp}
          selectable={canPrint || m.caps.edit}
          onSelect={toggleSel}
          onOpen={(id) => nav({ search: { emp: id } })}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {m.org_wide ? t("hr.home.scopeNoteAll") : t("hr.home.scopeNoteSome")}{" "}
        {m.caps.sensitive ? "" : t("hr.home.sensNote")}
      </p>
    </div>
  );
}

type Cand = {
  accounts: {
    user_id: string;
    name: string;
    roles: string[];
    schools: { id: string; name: string }[] | null;
  }[];
  teachers: {
    teacher_id: string;
    name: string;
    school_id: string;
    school: string;
    user_id: string | null;
    specialization: string | null;
  }[];
};
/** Login role label: base roles, or «tpl:<template>» = operations staff with that permission template. */
/** same phone rule as the Excel import (05 / 9665 / +9665 → +9665…) */
function fixPhone<T extends Record<string, unknown>>(p: T): T {
  const v = String(p["phone"] ?? "");
  if (!v) return p;
  const c = cleanValue(
    HR_FIELDS.find((f) => f.key === "phone")!,
    v,
  );
  if (c.err) throw new Error(c.err);
  return { ...p, phone: c.v };
}
const EMPTY = {
  employee_no: "",
  full_name: "",
  display_name: "",
  user_id: "",
  school_id: "",
  teacher_id: "",
  job_title: "",
  department: "",
  hire_date: "",
  phone: "",
  email: "",
  gender: "",
  national_id: "",
  nationality: "",
  birth_date: "",
};

function AddEmployee({
  org,
  m,
  onClose,
  onDone,
}: {
  org: string;
  m: HrMe;
  onClose: () => void;
  onDone: (id: string) => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const { active } = useSession();
  const cand = useQuery({
    queryKey: ["hr-cand", org],
    queryFn: () => rpc<Cand>("hr_candidates", { _org: org }),
  });
  const [f, setF] = useState({
    ...EMPTY,
    school_id: employeeSchoolDefault(m.schools, active?.schoolId ?? null),
  });
  const set = (k: keyof typeof EMPTY, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [px, setPx] = useState<Record<string, string>>(() =>
    profileForm({ sensitive: m.caps.sensitive }),
  );
  const extra = () => {
    const r = profilePayload(px, m.caps.sensitive);
    if (r.err) throw new Error(r.err);
    return r.p;
  };
  const saveExtra = async (id: string, p: Record<string, string>) => {
    const q = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== ""));
    if (Object.keys(q).length)
      await rpc("hr_employee_profile_save", {
        _org: org,
        _emp: id,
        _p: q,
        _mode: "set",
        _reason: null,
      });
  };
  const schools = m.schools.filter((s) => s.create);
  const teachers = (cand.data?.teachers ?? []).filter(
    (x) => x.school_id === f.school_id && (!x.user_id || x.user_id === f.user_id),
  );
  const [mode, setMode] = useState<"new" | "link">("new");
  const [base, setBase] = useState("");
  const [conflicts, setConflicts] = useState<{ kind: string; employee_id?: string }[]>([]);
  const createLogin = useServerFn(createHrEmployeeLogin);
  const central = f.school_id === CENTRAL;
  const stages = useQuery({
    enabled: !!f.school_id && !central,
    queryKey: ["employee-school-stages", f.school_id],
    queryFn: async () => {
      const { data, error } = await db
        .from("stages")
        .select("name")
        .eq("school_id", f.school_id)
        .eq("available", true)
        .order("sort_order");
      if (error) throw error;
      return ((data ?? []) as { name: string }[]).map((stage) => stage.name).join("، ");
    },
  });
  const roles = useQuery({
    enabled: !!f.school_id,
    queryKey: ["hr-login-roles", org, f.school_id],
    queryFn: () =>
      central
        ? rpc<string[]>("hr_login_central_roles", { _org: org })
        : rpc<string[]>("hr_login_roles", { _org: org, _school: f.school_id }),
  });
  const done = (id: string) => {
    for (const key of [
      "hr-list",
      "hr-cand",
      "staff-directory",
      "staff-extra",
      "staff-hr-identity",
      "teacher-id-status",
    ])
      void qc.invalidateQueries({ queryKey: [key] });
    onDone(id);
  };
  const save = useMutation({
    mutationFn: async () => {
      const ex = extra();
      const id = await rpc<string>("hr_employee_save", {
        _org: org,
        _id: null,
        _p: fixPhone(Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ""))),
        _reason: null,
      });
      await saveExtra(id, ex);
      return id;
    },
    onSuccess: (id) => {
      toast.success(t("hr.home.addedToast"));
      done(id);
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const create = useMutation({
    mutationFn: async () => {
      const ex = extra();
      const r = await createLogin({
        data: {
          orgId: org,
          base,
          p: Object.fromEntries(
            Object.entries({
              ...f,
              user_id: "",
              teacher_id: "",
              school_id: central ? "" : f.school_id,
            }).filter(([, v]) => v !== ""),
          ),
        },
      });
      if (!("conflicts" in r && r.conflicts))
        await saveExtra((r as { employeeId: string }).employeeId, ex);
      return r;
    },
    onSuccess: (r) => {
      if ("conflicts" in r && r.conflicts) {
        setConflicts(r.conflicts);
        return;
      }
      toast.success(t("hr.home.createdToast"));
      done((r as { employeeId: string }).employeeId);
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const schoolName = central
    ? t("hr.imp.central")
    : (schools.find((s) => s.id === f.school_id)?.name ?? "");
  const pickAccount = (uid: string) => {
    const a = cand.data?.accounts.find((x) => x.user_id === uid);
    const tc = (cand.data?.teachers ?? []).find((x) => x.user_id === uid);
    const sch =
      tc?.school_id ??
      a?.schools?.find((s) => schools.some((x) => x.id === s.id))?.id ??
      f.school_id;
    setF((x) => ({
      ...x,
      user_id: uid,
      full_name: a?.name && a.name !== "—" ? a.name : x.full_name,
      school_id: sch,
      teacher_id: tc && tc.school_id === sch ? tc.teacher_id : "",
      job_title:
        x.job_title || (tc ? (tc.specialization ? `معلم ${tc.specialization}` : "معلم") : ""),
    }));
  };
  const pickTeacher = (tid: string) => {
    const tc = (cand.data?.teachers ?? []).find((x) => x.teacher_id === tid);
    setF((x) => ({
      ...x,
      teacher_id: tid,
      ...(tc
        ? {
            school_id: tc.school_id,
            full_name: x.full_name || tc.name,
            job_title: x.job_title || (tc.specialization ? `معلم ${tc.specialization}` : "معلم"),
            ...(tc.user_id ? { user_id: tc.user_id } : {}),
          }
        : {}),
    }));
  };
  const sens = m.caps.sensitive;
  const noId = px["id_type"] === "none";
  const pErr = (() => {
    try {
      extra();
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  })();
  const phoneErr = (() => {
    try {
      fixPhone({ phone: f.phone });
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  })();
  // required fields per tab (same rules the server enforces); each item jumps to its tab
  const missing: { t: number; msg: string }[] = [
    ...(!f.full_name.trim() ? [{ t: 0, msg: t("hr.home.reqNameAr") }] : []),
    ...((px["name_en"] ?? "").length > NAME_EN_MAX
      ? [{ t: 0, msg: t("hr.home.nameEnMax", { n: NAME_EN_MAX }) }]
      : []),
    ...(pErr ? [{ t: 1, msg: pErr }] : []),
    ...(!f.school_id ? [{ t: 2, msg: t("hr.f.school") }] : []),
    ...(phoneErr ? [{ t: 4, msg: phoneErr }] : []),
    ...(mode === "new" && !noId
      ? [
          ...(!sens ? [{ t: 6, msg: t("hr.home.reqSens") }] : []),
          ...(sens && !/^[12]\d{9}$/.test(f.national_id.replace(/\D/g, ""))
            ? [{ t: 1, msg: t("hr.home.nidFmt") }]
            : []),
          ...(!localPhone(f.phone) ? [{ t: 4, msg: t("hr.home.loginPhoneFmt") }] : []),
          ...(!base ? [{ t: 6, msg: t("hr.home.roleReq") }] : []),
        ]
      : []),
    ...(mode === "new" && noId && central ? [{ t: 2, msg: t("hr.home.centralNoId") }] : []),
  ];
  const TABS = [
    ...HR_GROUPS.map((g) => lab(t, "hr.sheet.g." + g.key, g.label)),
    t("hr.home.tabAcc"),
    t("hr.home.tabReview"),
  ];
  const [tab, setTab] = useState(0);
  const go = (n: number) => {
    setTab(n);
    setConflicts([]);
  };
  const nid = f.national_id.replace(/\D/g, "");
  const dup = useQuery({
    enabled: tab === 7 && (!!f.employee_no.trim() || !!nid),
    queryKey: ["hr-dup", org, f.employee_no.trim(), nid],
    retry: false,
    queryFn: () =>
      rpc<{
        no_used: boolean;
        no_emp: string | null;
        nid_used: boolean;
        nid_emp: string | null;
      }>("hr_employee_dupcheck", {
        _org: org,
        _no: f.employee_no.trim() || null,
        _nid: nid || null,
      }),
  });
  const dupBad = !!(dup.data?.no_used || dup.data?.nid_used);
  const ready = !missing.length && !dupBad && !dup.isFetching && !dup.error;
  const accName = cand.data?.accounts.find((x) => x.user_id === f.user_id)?.name;
  const Sum = ({ rows }: { rows: [string, React.ReactNode][] }) => (
    <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([k, v]) => (
        <div key={k} className="rounded-lg bg-secondary/40 p-2">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="font-medium">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
  const mgrLabel = (() => {
    const v = px["manager_id"] ?? "";
    return !v
      ? t("hr.imp.hrDefault")
      : v === "@owner"
        ? tl("مدير النظام")
        : v.startsWith("@owner:")
          ? t("hr.home.ownerAcc")
          : t("hr.home.specificEmp");
  })();
  const setP = (k: string, v: string) => setPx((x) => ({ ...x, [k]: v }));
  return (
    <section className="rounded-xl border bg-card p-4" aria-label={t("hr.home.addAria")}>
      <div className="mb-3 flex items-center gap-2">
        <p className="flex-1 font-bold">{t("hr.home.addAria")}</p>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("hr.c.close")}>
          <X className="size-4" />
        </Button>
      </div>
      {cand.isLoading ? (
        <LoadingState rows={1} />
      ) : cand.error ? (
        <ErrorState message={arabicError(cand.error)} />
      ) : (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label={t("hr.home.tablistAria")}
            className="flex flex-wrap gap-1 border-b pb-2"
          >
            {TABS.map((label, i) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={tab === i}
                onClick={() => go(i)}
                className={
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm " +
                  (tab === i ? "bg-primary text-primary-foreground" : "hover:bg-secondary")
                }
              >
                <span
                  className={
                    "grid size-5 place-items-center rounded-full text-xs " +
                    (tab === i
                      ? "bg-primary-foreground/20"
                      : missing.some((x) => x.t === i)
                        ? "bg-warning/20 text-warning-foreground"
                        : "bg-secondary")
                  }
                >
                  {i + 1}
                </span>
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={TABS[tab]} className="min-h-40">
            {tab === 0 && (
              <div className="space-y-3">
                <EmpFields
                  only="personal"
                  f={f}
                  set={(k: never, v: string) => set(k, v)}
                  sensitive={sens}
                />
                <ProfileFields only="personal" f={px} set={setP} sensitive={sens} org={org} />
              </div>
            )}
            {tab === 1 && (
              <div className="space-y-3">
                <EmpFields
                  only="docs"
                  f={f}
                  set={(k: never, v: string) => set(k, v)}
                  sensitive={sens}
                  px={px}
                  setPx={setP}
                />
                <ProfileFields only="docs" f={px} set={setP} sensitive={sens} org={org} />
              </div>
            )}
            {tab === 2 && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <Label htmlFor="hr-sch">{bi("school", "الفرع")}</Label>
                    <select
                      id="hr-sch"
                      className={selectCls("mt-1 w-full")}
                      value={f.school_id}
                      onChange={(e) => {
                        setF((x) => ({
                          ...x,
                          school_id: e.target.value,
                          teacher_id: "",
                        }));
                        setBase("");
                      }}
                    >
                      <option value="">{t("hr.home.chooseBranch")}</option>
                      {schools.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                      {m.owner && mode === "new" && (
                        <option value={CENTRAL}>{t("hr.imp.centralNoSchool")}</option>
                      )}
                    </select>
                    {central && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("hr.home.centralRoleNote")}
                      </p>
                    )}
                  </div>
                  <div>
                    <Label>{t("hr.home.stageLbl")}</Label>
                    <p className="mt-2 text-sm">
                      {central
                        ? "—"
                        : stages.isFetching
                          ? "…"
                          : stages.error
                            ? arabicError(stages.error)
                            : stages.data || t("hr.home.stageUnset")}
                    </p>
                  </div>
                </div>
                <EmpFields
                  only="job"
                  withNo
                  f={f}
                  set={(k: never, v: string) => set(k, v)}
                  sensitive={sens}
                />
                <ProfileFields only="job" f={px} set={setP} sensitive={sens} org={org} />
              </div>
            )}
            {tab === 3 && (
              <ProfileFields only="qual" f={px} set={setP} sensitive={sens} org={org} />
            )}
            {tab === 4 && (
              <EmpFields
                only="contact"
                f={f}
                set={(k: never, v: string) => set(k, v)}
                sensitive={sens}
                loginPhone={mode === "new"}
              />
            )}
            {tab === 5 && <ProfileFields only="pay" f={px} set={setP} sensitive={sens} org={org} />}
            {tab === 6 && (
              <div className="space-y-3">
                <div
                  role="radiogroup"
                  aria-label={t("hr.home.accTypeAria")}
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {(
                    [
                      ["new", "hr.home.modeNew", "hr.home.modeNewDesc"],
                      ["link", "hr.home.modeLink", "hr.home.modeLinkDesc"],
                    ] as const
                  ).map(([k, lbl, dsc]) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={mode === k}
                      onClick={() => {
                        setMode(k);
                        setConflicts([]);
                        setBase("");
                        setF((x) => ({
                          ...x,
                          user_id: "",
                          teacher_id: "",
                          school_id: k === "link" && x.school_id === CENTRAL ? "" : x.school_id,
                        }));
                      }}
                      className={
                        "rounded-lg border p-3 text-start " +
                        (mode === k ? "border-primary bg-primary/5" : "hover:border-primary")
                      }
                    >
                      <span className="block font-semibold">{t(lbl)}</span>
                      <span className="block text-xs text-muted-foreground">{t(dsc)}</span>
                    </button>
                  ))}
                </div>
                {mode === "new" ? (
                  <>
                    {!sens && (
                      <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-sm">
                        {t("hr.home.sensWarn")}
                      </p>
                    )}
                    {noId && (
                      <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-sm">
                        {t("hr.home.noIdWarn")}
                      </p>
                    )}
                    <div className="max-w-sm">
                      <Label htmlFor="hr-role">{bi("login_role", "دور المستخدم")}</Label>
                      <select
                        id="hr-role"
                        className={selectCls("mt-1 w-full")}
                        value={base}
                        disabled={!f.school_id || noId}
                        onChange={(e) => {
                          setBase(e.target.value);
                          if (!f.job_title) set("job_title", roleLabel(e.target.value));
                        }}
                      >
                        <option value="">
                          {f.school_id ? t("hr.imp.pickRole") : t("hr.home.pickBranchFirst")}
                        </option>
                        {(roles.data ?? []).map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-muted-foreground">{t("hr.home.rolesNote")}</p>
                    </div>
                  </>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <Label htmlFor="hr-acc">{bi("account", "الحساب الموجود")}</Label>
                      <select
                        id="hr-acc"
                        className={selectCls("mt-1 w-full")}
                        value={f.user_id}
                        onChange={(e) =>
                          e.target.value ? pickAccount(e.target.value) : set("user_id", "")
                        }
                      >
                        <option value="">{t("hr.home.noAcc")}</option>
                        {cand.data!.accounts.map((a) => (
                          <option key={a.user_id} value={a.user_id}>
                            {a.name} — {(a.schools ?? []).map((s) => s.name).join("، ")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="hr-t">
                        {bi("teacher", "ربط بسجل معلم موجود في الفرع (اختياري)")}
                      </Label>
                      <select
                        id="hr-t"
                        className={selectCls("mt-1 w-full")}
                        value={f.teacher_id}
                        disabled={!f.school_id}
                        onChange={(e) =>
                          e.target.value ? pickTeacher(e.target.value) : set("teacher_id", "")
                        }
                      >
                        <option value="">{t("hr.home.notTeacher")}</option>
                        {teachers.map((x) => (
                          <option key={x.teacher_id} value={x.teacher_id}>
                            {x.name}
                            {x.specialization ? ` — ${x.specialization}` : ""}
                            {x.user_id ? t("hr.home.hasAcc") : ""}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("hr.home.teacherNote")}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
            {tab === 7 && (
              <div className="space-y-4" aria-label={t("hr.home.confirmAria")}>
                <div>
                  <p className="mb-1 text-sm font-semibold">{t("hr.home.sumPersonal")}</p>
                  <Sum
                    rows={[
                      [t("hr.home.reqNameAr"), f.full_name],
                      [t("hr.home.nameEn"), px["name_en"]],
                      [t("hr.f.display_name"), f.display_name],
                      [
                        t("hr.f.gender"),
                        f.gender
                          ? lab(
                              t,
                              "hr.sh.gender." + f.gender,
                              GENDER[f.gender as keyof typeof GENDER],
                            )
                          : "",
                      ],
                      ...(sens
                        ? ([
                            [t("hr.f.nationality"), f.nationality],
                            [t("hr.f.birth_date"), f.birth_date],
                          ] as [string, string][])
                        : []),
                      [t("hr.f.marital_status"), px["marital_status"]],
                      [t("hr.f.religion"), px["religion"]],
                    ]}
                  />
                </div>
                <div>
                  <p className="mb-1 text-sm font-semibold">{t("hr.home.sumJob")}</p>
                  <Sum
                    rows={[
                      [t("hr.f.school"), <span className="font-semibold">{schoolName}</span>],
                      [
                        t("hr.home.stageLbl"),
                        central ? "—" : stages.data || t("hr.home.stageUnset"),
                      ],
                      [t("hr.f.job_title"), f.job_title],
                      [t("hr.f.employee_no"), f.employee_no || t("hr.home.autoGen")],
                      [t("hr.f.hire_date"), f.hire_date],
                      [t("hr.imp.thManager"), mgrLabel],
                      [
                        t("hr.home.accType"),
                        mode === "new"
                          ? noId
                            ? t("hr.home.noAccNoId")
                            : t("hr.home.newAcc")
                          : f.user_id
                            ? t("hr.home.linkAcc", { name: accName ?? "" })
                            : t("hr.home.noAcc"),
                      ],
                      ...(mode === "new" && !noId
                        ? ([
                            [t("hr.home.roleReq"), base ? roleLabel(base) : ""],
                            [
                              t("hr.home.approvedPhone"),
                              <bdi dir="ltr">{localPhone(f.phone)}</bdi>,
                            ],
                          ] as [string, React.ReactNode][])
                        : []),
                    ]}
                  />
                </div>
                <div className="rounded-lg border p-3 text-sm">
                  <p className="mb-1 font-semibold">{t("hr.home.reqTitle")}</p>
                  {missing.length ? (
                    <ul className="list-disc space-y-0.5 ps-5">
                      {missing.map((x, i) => (
                        <li key={i}>
                          {x.msg} —{" "}
                          <button
                            type="button"
                            className="text-primary underline"
                            onClick={() => go(x.t)}
                          >
                            {TABS[x.t]}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-success">{t("hr.home.reqOk")}</p>
                  )}
                  <p className="mb-1 mt-3 font-semibold">{t("hr.home.dupTitle")}</p>
                  {!f.employee_no.trim() && !nid ? (
                    <p className="text-muted-foreground">{t("hr.home.dupNone")}</p>
                  ) : dup.isFetching ? (
                    <p className="text-muted-foreground">{t("hr.home.checking")}</p>
                  ) : dup.error ? (
                    <p className="text-destructive">{arabicError(dup.error)}</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {f.employee_no.trim() && (
                        <li className={dup.data?.no_used ? "text-destructive" : "text-success"}>
                          {dup.data?.no_used ? (
                            <>
                              {t("hr.home.noUsed")}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => onDone(dup.data!.no_emp!)}
                              >
                                {t("hr.home.openExisting")}
                              </button>
                            </>
                          ) : (
                            t("hr.home.noOk")
                          )}
                        </li>
                      )}
                      {nid && (
                        <li className={dup.data?.nid_used ? "text-destructive" : "text-success"}>
                          {dup.data?.nid_used ? (
                            <>
                              {t("hr.home.nidUsed")}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => onDone(dup.data!.nid_emp!)}
                              >
                                {t("hr.home.openExisting")}
                              </button>
                            </>
                          ) : (
                            t("hr.home.nidOk")
                          )}
                        </li>
                      )}
                    </ul>
                  )}
                </div>
                {mode === "new" && !noId && base && (
                  <p className="text-xs text-muted-foreground">
                    {t("hr.home.permsLbl")}
                    {base === HR_DIRECTOR
                      ? t("hr.home.permHdr")
                      : base === "tpl:مساعد إداري"
                        ? t("hr.home.permTpl")
                        : t("hr.home.permGeneric", { role: roleLabel(base) })}
                    {base === "teacher" ? t("hr.home.teacherSuffix") : ""}
                    {t("hr.home.loginLater")}
                  </p>
                )}
                {conflicts.length > 0 && (
                  <div
                    role="alert"
                    className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
                  >
                    <p className="font-semibold">{t("hr.home.confTitle")}</p>
                    <ul className="mt-1 list-disc ps-5">
                      {conflicts.map((c, i) => (
                        <li key={i}>
                          {t(CONFLICT[c.kind] ?? c.kind)}
                          {c.employee_id && (
                            <>
                              {" "}
                              —{" "}
                              <button
                                type="button"
                                className="text-primary underline"
                                onClick={() => onDone(c.employee_id!)}
                              >
                                {t("hr.home.openExisting")}
                              </button>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-muted-foreground">{t("hr.home.confNote")}</p>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            {tab > 0 && (
              <Button variant="outline" onClick={() => go(tab - 1)}>
                {t("hr.adm.prev")}
              </Button>
            )}
            {tab < 7 ? (
              <Button onClick={() => go(tab + 1)}>{t("hr.adm.next")}</Button>
            ) : mode === "new" && !noId ? (
              <Button disabled={!ready || create.isPending} onClick={() => create.mutate()}>
                <UserCheck className="size-4" />
                {create.isPending ? t("hr.imp.saving") : t("hr.home.saveCreate")}
              </Button>
            ) : (
              <Button disabled={!ready || save.isPending} onClick={() => save.mutate()}>
                <UserCheck className="size-4" />
                {save.isPending
                  ? "…"
                  : noId && mode === "new"
                    ? t("hr.home.saveNoAcc")
                    : t("hr.home.saveEmp")}
              </Button>
            )}
            <span className="flex-1" />
            <Button variant="ghost" onClick={onClose}>
              {t("hr.c.cancel")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

const CONFLICT: Record<string, string> = {
  bad_id: "hr.home.conf.bad_id",
  bad_phone: "hr.home.conf.bad_phone",
  hr_file: "hr.home.conf.hr_file",
  teacher: "hr.home.conf.teacher",
  guardian: "hr.home.conf.guardian",
  owner: "hr.home.conf.owner",
  other_org: "hr.home.conf.other_org",
  phone_used: "hr.home.conf.phone_used",
};
/** Local display of a Saudi mobile (05xxxxxxxx); null when not a valid mobile. Stored server-side as +9665xxxxxxxx. */
function localPhone(s: string) {
  let d = (s ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^9665\d{8}$/.test(d)) d = "0" + d.slice(3);
  else if (/^5\d{8}$/.test(d)) d = "0" + d;
  return /^05\d{8}$/.test(d) ? d : null;
}

function EmpFields({
  f,
  set,
  sensitive,
  withStatus,
  loginPhone,
  px,
  setPx,
  only,
  withNo,
}: {
  f: Record<string, string>;
  set: (k: never, v: string) => void;
  sensitive: boolean;
  withStatus?: boolean;
  loginPhone?: boolean;
  px?: Record<string, string>;
  setPx?: (k: string, v: string) => void;
  only?: HrGroup;
  withNo?: boolean;
}) {
  const t = useT();
  const raw = set as (k: string, v: string) => void;
  const on = (g: HrGroup) => !only || only === g;
  // display name follows first + last word of the full name until the user types their own
  const auto = (n: string) => {
    const w = n.trim().split(/\s+/).filter(Boolean);
    return w.length > 1 ? `${w[0]} ${w[w.length - 1]}` : (w[0] ?? "");
  };
  const s = (k: string, v: string) => {
    raw(k, v);
    if (
      k === "full_name" &&
      (!f["display_name"] || f["display_name"] === auto(f["full_name"] ?? ""))
    )
      raw("display_name", auto(v));
  };
  const F = (k: string, label: string, type = "text", extra: Record<string, string> = {}) => (
    <div>
      <Label htmlFor={`hr-${k}`}>
        {bi(k === "phone" && loginPhone ? "login_phone" : k, label)}
      </Label>
      <Input
        id={`hr-${k}`}
        type={type}
        className="mt-1"
        value={f[k] ?? ""}
        onChange={(e) => s(k, e.target.value)}
        {...extra}
      />
      <EnHint k={k} v={f[k]} />
    </div>
  );
  const nat = HR_OPTIONS["nationality"]!;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {on("personal") && (
        <>
          {F("full_name", only ? "الاسم باللغة العربية" : "الاسم الرسمي الكامل")}
          {F("display_name", "الاسم المعروض", "text", {
            placeholder: t("hr.home.displayNamePh"),
          })}
          <div>
            <Label htmlFor="hr-gender">{bi("gender", "الجنس")}</Label>
            <select
              id="hr-gender"
              className={selectCls("mt-1 w-full")}
              value={f["gender"] ?? ""}
              onChange={(e) => s("gender", e.target.value)}
            >
              <option value="">—</option>
              {Object.entries(GENDER).map(([k, v]) => (
                <option key={k} value={k}>
                  {lab(t, "hr.sh.gender." + k, v)}
                </option>
              ))}
            </select>
            <EnHint k="gender" v={GENDER[f["gender"] as keyof typeof GENDER]} />
          </div>
          {sensitive ? (
            <>
              {F("birth_date", "تاريخ الميلاد", "date")}
              <div>
                <Label htmlFor="hr-nationality">{bi("nationality", "الجنسية")}</Label>
                <select
                  id="hr-nationality"
                  className={selectCls("mt-1 w-full")}
                  value={f["nationality"] ?? ""}
                  onChange={(e) => s("nationality", e.target.value)}
                >
                  <option value="">—</option>
                  {nat.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                  {f["nationality"] && !nat.includes(f["nationality"]) && (
                    <option value={f["nationality"]}>{f["nationality"]}</option>
                  )}
                </select>
                <EnHint k="nationality" v={f["nationality"]} />
              </div>
            </>
          ) : (
            <p className="self-end text-xs text-muted-foreground">{t("hr.home.natSens")}</p>
          )}
        </>
      )}
      {on("docs") &&
        (sensitive ? (
          <>
            {px && setPx && (
              <div>
                <Label htmlFor="hr-id_type">{bi("id_type", "نوع الهوية")}</Label>
                <select
                  id="hr-id_type"
                  className={selectCls("mt-1 w-full")}
                  value={px["id_type"] ?? ""}
                  onChange={(e) => {
                    setPx("id_type", e.target.value);
                    if (e.target.value === "none") {
                      raw("national_id", "");
                      setPx("id_version", "");
                    }
                  }}
                >
                  <option value="">—</option>
                  {Object.entries(ID_TYPES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {lab(t, "hr.sh.idtype." + k, v)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {F("national_id", "رقم الهوية / الإقامة", "text", {
              dir: "ltr",
              inputMode: "numeric",
              ...(px?.["id_type"] === "none"
                ? { disabled: "true", placeholder: t("hr.sh.idtype.none") }
                : {}),
            })}
            {px && setPx && (
              <div>
                <Label htmlFor="hr-id_version">{bi("id_version", "رقم النسخة")}</Label>
                <Input
                  id="hr-id_version"
                  className="mt-1"
                  dir="ltr"
                  disabled={px["id_type"] === "none"}
                  placeholder={px["id_type"] === "none" ? t("hr.sh.idtype.none") : ""}
                  value={px["id_version"] ?? ""}
                  onChange={(e) => setPx("id_version", e.target.value)}
                />
              </div>
            )}
            {px && setPx && hasIqamaProfession(px["id_type"]) && (
              <div>
                <Label htmlFor="hr-iqama-profession">{t("hr.f.iqama_profession")}</Label>
                <Input
                  id="hr-iqama-profession"
                  className="mt-1"
                  maxLength={300}
                  value={px["iqama_profession"] ?? ""}
                  onChange={(ev) => setPx("iqama_profession", ev.target.value)}
                />
              </div>
            )}
          </>
        ) : (
          <p className="self-end text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
            {t("hr.home.idSens")}
          </p>
        ))}
      {on("job") && (
        <>
          {withNo &&
            F("employee_no", "الرقم الوظيفي", "text", {
              dir: "ltr",
              placeholder: t("hr.home.empNoPh"),
            })}
          {F("job_title", "المسمى الوظيفي")}
          {F("hire_date", only ? "تاريخ الالتحاق" : "تاريخ المباشرة", "date")}
        </>
      )}
      {on("contact") && (
        <>
          {F("phone", loginPhone ? "رقم الجوال المعتمد للدخول" : "الجوال", "tel", {
            dir: "ltr",
            inputMode: "tel",
            placeholder: "05xxxxxxxx",
          })}
          {F("email", "البريد الإلكتروني", "email", { dir: "ltr" })}
        </>
      )}
      {withStatus && (
        <>
          <div>
            <Label htmlFor="hr-status">{bi("status", "الحالة")}</Label>
            <select
              id="hr-status"
              className={selectCls("mt-1 w-full")}
              value={f["status"] ?? "active"}
              onChange={(e) => s("status", e.target.value)}
            >
              {Object.entries(STATUS)
                .filter(([k]) => k !== "archived")
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {lab(t, "hr.sh.st." + k, v)}
                  </option>
                ))}
            </select>
          </div>
          {f["status"] === "ended" && F("end_date", t("hr.home.endDateLbl"), "date")}
        </>
      )}
    </div>
  );
}

// HR links the file to an existing account, then switches personal access on/off as a separate, audited step.
function SelfAccessCard({
  e,
  org,
  canEdit,
  onDone,
}: {
  e: HrEmp;
  org: string;
  canEdit: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const [uid, setUid] = useState("");
  const cand = useQuery({
    queryKey: ["hr-cand", org],
    enabled: canEdit && !e.has_login,
    retry: false,
    queryFn: () => rpc<Cand>("hr_candidates", { _org: org }),
  });
  const link = useMutation({
    mutationFn: () =>
      rpc("hr_employee_save", {
        _org: org,
        _id: e.id,
        _p: {
          full_name: e.full_name,
          job_title: e.job_title ?? "",
          hire_date: e.hire_date ?? "",
          phone: e.phone ?? "",
          email: e.email ?? "",
          gender: e.gender ?? "",
          status: e.status,
          end_date: e.end_date ?? "",
          notes: e.notes ?? "",
          user_id: uid,
        },
      }),
    onSuccess: () => {
      toast.success(t("hr.home.linkToast"));
      setUid("");
      onDone();
    },
    onError: (x) => toast.error(arabicError(x)),
  });
  const toggle = useMutation({
    mutationFn: async (on: boolean) => {
      const reason = on
        ? null
        : await askText(t("hr.home.stopReason"), {
            required: true,
            ok: t("hr.home.stopOk"),
          });
      if (!on && !reason) throw new Error("أُلغي");
      return rpc("hr_self_access_set", {
        _emp: e.id,
        _active: on,
        _reason: reason,
      });
    },
    onSuccess: (_d, on) => {
      toast.success(on ? t("hr.home.onToast") : t("hr.home.offToast"));
      onDone();
    },
    onError: (x) => {
      if ((x as Error).message !== "أُلغي") toast.error(arabicError(x));
    },
  });
  const when = (s?: string | null) =>
    s
      ? getLang() === "ar"
        ? new Date(s).toLocaleString("ar-SA-u-nu-latn", {
            dateStyle: "medium",
            timeStyle: "short",
          })
        : fmtDate(s, { dateStyle: "medium", timeStyle: "short" })
      : "";
  return (
    <div
      className="rounded-lg border bg-secondary/30 p-3 text-sm"
      aria-label={t("hr.home.accAria")}
    >
      <p className="mb-1 font-bold">{t("hr.home.accTitle")}</p>
      {!e.has_login ? (
        <div className="space-y-2">
          <p className="text-muted-foreground">{t("hr.home.accUnlinked")}</p>
          {canEdit &&
            (cand.data ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-56 flex-1">
                  <span className="text-xs text-muted-foreground">{t("hr.home.accLbl")}</span>
                  <select
                    className={selectCls("mt-1 w-full")}
                    value={uid}
                    onChange={(x) => setUid(x.target.value)}
                    aria-label={t("hr.home.pickAccAria")}
                  >
                    <option value="">{t("hr.home.pickAcc")}</option>
                    {cand.data.accounts.map((a) => (
                      <option key={a.user_id} value={a.user_id}>
                        {a.name} — {(a.schools ?? []).map((s) => s.name).join("، ")}
                      </option>
                    ))}
                  </select>
                </label>
                <Button size="sm" disabled={!uid || link.isPending} onClick={() => link.mutate()}>
                  {link.isPending ? "…" : t("hr.home.linkBtn")}
                </Button>
              </div>
            ) : cand.isError ? (
              <p className="text-xs text-muted-foreground">{t("hr.home.linkNeedCap")}</p>
            ) : null)}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              "rounded px-2 py-0.5 text-xs font-semibold " +
              (e.self_access
                ? "bg-success/15 text-success"
                : "bg-warning/15 text-warning-foreground")
            }
          >
            {e.self_access ? t("hr.home.stOn") : t("hr.home.stOff")}
          </span>
          <span className="flex-1 text-xs text-muted-foreground">
            {e.self_linked_at && <>{t("hr.home.linkedAt", { when: when(e.self_linked_at) })}</>}
            {e.self_access_at && (
              <>
                {e.self_access ? t("hr.home.wordOn") : t("hr.home.lastChange")}{" "}
                {when(e.self_access_at)}
                {e.self_access_by ? t("hr.home.byWhom", { by: e.self_access_by }) : ""}.
              </>
            )}
          </span>
          {canEdit &&
            (e.self_access ? (
              <Button
                size="sm"
                variant="outline"
                disabled={toggle.isPending}
                onClick={() => toggle.mutate(false)}
              >
                {t("hr.home.stopBtn")}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={toggle.isPending || e.status === "ended"}
                onClick={() => toggle.mutate(true)}
              >
                {t("hr.home.enableBtn")}
              </Button>
            ))}
        </div>
      )}
    </div>
  );
}

type Detail = {
  view: "hr" | "self" | "manager";
  employee: HrEmp;
  assignments: HrAssign[];
  can_edit: boolean;
  events?: {
    at: string;
    action: string;
    reason: string | null;
    by: string;
    entity: string;
  }[];
};
const ACT: Record<string, string> = {
  self_link: "hr.home.act.self_link",
  self_unlink: "hr.home.act.self_unlink",
  self_on: "hr.home.act.self_on",
  self_off: "hr.home.act.self_off",
  create: "hr.home.act.create",
  update: "hr.home.act.update",
  end: "hr.home.act.end",
  "status:ended": "hr.home.act.status:ended",
  "status:suspended": "hr.home.act.status:suspended",
  "status:active": "hr.home.act.status:active",
};

function EmployeePanel({
  id,
  org,
  m,
  onClose,
  onPrint,
}: {
  id: string;
  org: string;
  m: HrMe;
  onClose: () => void;
  onPrint: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const d = useQuery({
    queryKey: ["hr-emp", id],
    queryFn: () => rpc<Detail>("hr_employee_get", { _id: id }),
  });
  const acc = useQuery({
    queryKey: ["hr-emp-acc", id],
    enabled: d.data?.view === "hr",
    queryFn: () => rpc<SheetAccount>("hr_employee_account", { _id: id }),
  });
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const prof = useQuery({
    queryKey: ["hr-prof", id],
    queryFn: () => rpc<Prof>("hr_employee_profile_get", { _emp: id }),
  });
  const [px, setPx] = useState<Record<string, string>>({});
  const [initialAssignment, setInitialAssignment] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["hr-emp", id] });
    qc.invalidateQueries({ queryKey: ["hr-list"] });
    qc.invalidateQueries({ queryKey: ["staff-directory"] });
  };
  const saveEmp = useMutation({
    mutationFn: async (v: Record<string, string>) => {
      const e = d.data!.employee;
      let reason: string | null = null;
      if ((v["status"] ?? "active") !== e.status) {
        reason = await askText(t("hr.home.statusChangeReason"), {
          required: true,
          ok: t("hr.c.save"),
        });
        if (!reason) throw new Error("أُلغي");
      }
      const p: Record<string, unknown> = { ...v };
      if (!e.sensitive) {
        delete p["national_id"];
        delete p["nationality"];
        delete p["birth_date"];
      }
      const ex = profilePayload(px, !!prof.data?.sensitive, prof.data);
      if (ex.err) throw new Error(ex.err);
      // Only submit an intentional assignment edit, not the stale value from an unrelated draft.
      const { assignment_note, ...profile } = ex.p;
      await rpc("hr_employee_save", {
        _org: org,
        _id: id,
        _p: fixPhone(p),
        _reason: reason,
      });
      return rpc("hr_employee_profile_save", {
        _org: org,
        _emp: id,
        _p: {
          ...profile,
          ...assignmentChange(assignment_note ?? initialAssignment, initialAssignment),
        },
        _mode: "set",
        _reason: reason,
      });
    },
    onSuccess: async () => {
      await refreshStaffAssignment(qc, [id]);
      void qc.invalidateQueries({ queryKey: ["hr-emp", id] });
      void qc.invalidateQueries({ queryKey: ["hr-list"] });
      setEdit(null);
      toast.success(t("hr.home.savedToast"));
    },
    onError: (e) => {
      if ((e as Error).message !== "أُلغي") toast.error(arabicError(e));
    },
  });
  if (d.isLoading) return <LoadingState rows={2} />;
  if (d.error) return <ErrorState message={arabicError(d.error)} />;
  const { employee: e, assignments, can_edit, events } = d.data!;
  const startEdit = async () => {
    try {
      const { data } = await prof.refetch({ throwOnError: true });
      const fields = profileForm(data);
      setInitialAssignment(fields["assignment_note"] ?? "");
      setPx(fields);
      setEdit({
        full_name: e.full_name,
        display_name: e.display_name ?? "",
        job_title: e.job_title ?? "",
        hire_date: e.hire_date ?? "",
        phone: e.phone ?? "",
        email: e.email ?? "",
        gender: e.gender ?? "",
        status: e.status,
        end_date: e.end_date ?? "",
        ...(e.sensitive
          ? {
              national_id: e.national_id ?? "",
              nationality: e.nationality ?? "",
              birth_date: e.birth_date ?? "",
            }
          : {}),
      });
    } catch (error) {
      toast.error(arabicError(error));
    }
  };
  return (
    <section
      className="space-y-4 rounded-xl border-2 border-primary/30 bg-card p-4"
      aria-label={t("hr.home.fileAria", { name: e.full_name })}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">{e.display_name || e.full_name}</span>
          {e.display_name && e.display_name !== e.full_name && (
            <span className="block text-xs text-muted-foreground">
              {t("hr.home.officialName", { name: e.full_name })}
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            <bdi dir="ltr">{e.employee_no}</bdi> ·{" "}
            {lab(t, "hr.sh.st." + e.status, STATUS[e.status])}
          </span>
        </span>
        <PersonCardButton kind="employee" id={e.id} org={org} />
        {m.caps.print && d.data!.view === "hr" && !edit && (
          <Button size="sm" variant="outline" onClick={onPrint}>
            <Printer className="size-4" />
            {t("hr.home.printEmp")}
          </Button>
        )}
        {can_edit && !edit && e.status !== "archived" && (
          <Button
            size="sm"
            variant="outline"
            disabled={prof.isFetching}
            onClick={() => void startEdit()}
          >
            {t("hr.home.editFile")}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("hr.home.closeFileAria")}>
          <X className="size-4" />
        </Button>
      </div>
      {d.data!.view === "hr" && (
        <SelfAccessCard e={e} org={org} canEdit={can_edit} onDone={refresh} />
      )}
      <EmpOpenAssets emp={id} />
      <EmpChildren emp={id} />
      {d.data!.view === "hr" && <AddressCard emp={id} />}
      {edit ? (
        <div className="space-y-3">
          <EmpFields
            f={edit}
            set={((k: string, v: string) => setEdit((x) => ({ ...x!, [k]: v }))) as never}
            sensitive={!!e.sensitive}
            withStatus
            px={px}
            setPx={(k, v) => setPx((x) => ({ ...x, [k]: v }))}
          />
          <ProfileFields
            f={px}
            set={(k, v) => setPx((x) => ({ ...x, [k]: v }))}
            sensitive={!!prof.data?.sensitive}
            org={org}
            self={id}
          />
          {edit["status"] === "ended" && (
            <p className="rounded bg-warning/15 p-2 text-xs">{t("hr.home.endNote")}</p>
          )}
          <div className="flex gap-2">
            <Button disabled={saveEmp.isPending} onClick={() => saveEmp.mutate(edit)}>
              {saveEmp.isPending ? "…" : t("hr.c.save")}
            </Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              {t("hr.c.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <EmployeeSheetView
          item={{
            employee: e as never,
            assignments,
            profile: (prof.data ?? null) as never,
            account: acc.data ?? null,
          }}
        />
      )}
      {events && events.length > 0 && (
        <details className="rounded-lg border p-2 text-sm">
          <summary className="cursor-pointer font-semibold">
            {t("hr.home.changeLog", { n: events.length })}
          </summary>
          <ul className="mt-2 space-y-1">
            {events.map((v, i) => (
              <li key={i} className="text-xs">
                <bdi dir="ltr">
                  {new Date(v.at).toLocaleString("en-GB", {
                    timeZone: "Asia/Riyadh",
                  })}
                </bdi>{" "}
                — {v.entity === "assignment" ? t("hr.home.assignPrefix") : ""}
                {t(ACT[v.action] ?? v.action)} — {v.by}
                {v.reason ? t("hr.home.reasonSuffix", { reason: v.reason }) : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
