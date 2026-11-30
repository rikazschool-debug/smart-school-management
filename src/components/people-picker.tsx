import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { db } from "@/components/crud-page";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { useT, t as tt } from "@/i18n";

/** Why the list is needed — the server applies that purpose's permission (see people_pick in SQL). */
export type PickPurpose = "perm" | "group" | "direct" | "task" | "admin_form_handler" | "duty" | "meeting" | "decision" | "support_assign" | "support_info" | "pc_holder" | "pc_holder_mt_bus" | "pc_holder_mt_school" | "pc_transfer" | "visit_host" | "evt_staff" | "xbranch" | "cs_contact" | "facility_resp" | "automation" | "resp";
export type Person = { user_id: string; full_name: string; roles: string[]; school_id: string; school_name: string; dept_id?: string | null; dept_name?: string | null; employee_no?: string | null; job_title?: string | null; total?: number };

export const PERSON_ROLE: Record<string, string> = {
  get org_owner() { return tt("w28.1085"); }, get principal() { return tt("w28.217"); }, get vice_principal() { return tt("w28.1086"); }, get dept_head() { return tt("w28.1087"); }, get supervisor() { return tt("w28.1088"); },
  get student_affairs() { return tt("w28.221"); }, get teacher() { return tt("w28.516"); }, get student() { return tt("w28.515"); }, get guardian() { return tt("w28.1089"); }, get counselor() { return tt("w28.1090"); }, get nurse() { return tt("w28.224"); }, get security() { return tt("w28.225"); },
};
export const rolesLabel = (rs: string[]) => rs.map((r) => PERSON_ROLE[r] ?? r).join(tt("w28.443"));

type Scope = { purpose: PickPurpose; school: string | null; org?: string | null | undefined; post?: string | null | undefined };
const args = (s: Scope) => ({ _purpose: s.purpose, _school: s.school, _org: s.org ?? null, _post: s.post ?? null });

/** Names for already-selected ids, resolved through the same authorized pool (anything outside scope stays unnamed). */
export function usePeopleByIds(scope: Scope, ids: string[]) {
  const key = [...new Set(ids)].sort();
  return useQuery({
    enabled: key.length > 0 && (!!scope.school || !!scope.org),
    queryKey: ["people-pick-ids", scope, key],
    queryFn: async () => {
      const { data, error } = await db.rpc("people_pick" as never, { ...args(scope), _ids: key, _limit: 500 } as never);
      if (error) throw error;
      return new Map((data as unknown as Person[]).map((p) => [p.user_id, p]));
    },
  });
}

/**
 * One people picker for groups, tasks, duties and meetings. Search matches the first letters of any word in the name over
 * the whole authorized pool (server-side), with filters by category (role), department and branch. Choosing a category
 * only narrows the list — nobody is selected until the user ticks them. Each person appears once even with several roles.
 */
export function PeoplePicker({ purpose, school, org, post, value, onChange, single, exclude = [], label = tt("w28.1091"), showBranch, compact }: Scope & {
  value: string[]; onChange: (v: string[]) => void; single?: boolean; exclude?: string[]; label?: string; showBranch?: boolean; compact?: boolean;
}) { const tt = useT();
  const scope = { purpose, school, org, post };
  // visit hosts share the task chooser: name/employee-number search, job title and academic stage (no functional departments)
  const host = purpose === "visit_host";
  const task = purpose === "task" || host;
  const pickFn = (host ? "people_pick_visit_host" : "people_pick_task") as "people_pick_task";
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [role, setRole] = useState("");
  const [dept, setDept] = useState("");
  const [branch, setBranch] = useState("");
  const [stage, setStage] = useState("");
  const [title, setTitle] = useState("");
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setRole(""); setDept(""); setBranch(""); setStage(""); setTitle(""); }, [purpose, school, org, post]);
  const ready = !!school || !!org;

  const facets = useQuery({
    enabled: ready,
    queryKey: ["people-pick-facets", scope],
    queryFn: async () => {
      const { data, error } = task
        ? await db.rpc(pickFn, { _school: school, _facets: true })
        : await db.rpc("people_pick_facets" as never, args(scope) as never);
      if (error) throw error;
      return data as unknown as { kind: string; id: string; label: string }[];
    },
  });
  const roles = (facets.data ?? []).filter((f) => f.kind === "role");
  const depts = (facets.data ?? []).filter((f) => f.kind === "dept");
  const stages = (facets.data ?? []).filter((f) => f.kind === "stage");
  const jobTitles = (facets.data ?? []).filter((f) => f.kind === "title");
  const branches = (facets.data ?? []).filter((f) => f.kind === "branch");
  const multiBranch = showBranch ?? branches.length > 1;

  const list = useQuery({
    enabled: ready,
    placeholderData: (previous: Person[] | undefined) => task ? undefined : keepPreviousData(previous),
    queryKey: ["people-pick", scope, dq, role, dept, branch, stage, title, task ? exclude : null],
    queryFn: async () => {
      const { data, error } = task
        ? await db.rpc(pickFn, { _school: school, _q: dq || null, _role: role || null, _dept: dept || null, _stage: stage || null, _title: title || null, _exclude: exclude })
        : await db.rpc("people_pick" as never, { ...args(scope), _q: dq || null, _role: role || null, _dept: dept || null, _branch: branch || null, _limit: 50 } as never);
      if (error) throw error;
      return data as unknown as Person[];
    },
  });
  const chosen = usePeopleByIds(scope, value);
  const rows = useMemo(() => (list.data ?? []).filter((p) => !exclude.includes(p.user_id)), [list.data, exclude]);
  const total = list.data?.[0]?.total ?? 0;
  // cross-branch directory: show the HR job title from the employee file (role stays the permission basis)
  const titleIds = purpose === "xbranch" ? rows.map((p) => p.user_id) : [];
  const titles = useQuery({
    enabled: titleIds.length > 0 && !!org,
    queryKey: ["xb-titles", org, titleIds],
    queryFn: async () => {
      const { data, error } = await db.rpc("xb_titles" as never, { _org: org, _ids: titleIds } as never);
      if (error) throw error;
      return new Map((data as unknown as { user_id: string; title: string }[]).map((t) => [t.user_id, t.title]));
    },
  });
  const toggle = (id: string) => onChange(single ? (value[0] === id ? [] : [id]) : value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const sm = selectCls("", true);

  if (!ready) return <p className="text-xs text-muted-foreground">{tt("w28.1092")}</p>;
  return (
    <div className="space-y-2" role="group" aria-label={label}>
      <div className="flex flex-wrap gap-2">
        <Input className="h-9 w-full sm:w-52" placeholder={task ? tt("w28.1093") : tt("w28.1094")} aria-label={tt("w28.1095", { label })} value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label={tt("w28.1096")} className={sm} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">{tt("w28.1097")}</option>{roles.map((r) => <option key={r.id} value={r.id}>{PERSON_ROLE[r.id] ?? r.id}</option>)}
        </select>
        {!host && (task || depts.length > 0) && (
          <select aria-label={task ? tt("w28.1098") : tt("w28.1099")} className={sm + " max-w-full"} value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">{task ? tt("w28.1100") : tt("w28.1101")}</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        )}
        {task && <>
          <select aria-label={tt("w28.1102")} className={sm + " max-w-full"} value={title} onChange={(e) => setTitle(e.target.value)}>
            <option value="">{tt("w28.1103")}</option>{jobTitles.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <select aria-label={tt("w28.1104")} className={sm + " max-w-full"} value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">{tt("w28.1105")}</option>{stages.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </>}
        {multiBranch && (
          <select aria-label={tt("w28.307")} className={sm} value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">{tt("w28.1106")}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        )}
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label={tt("w28.1107")}>
          {value.map((id) => {
            const p = chosen.data?.get(id);
            return (
              <span key={id} className="flex items-center gap-1 rounded-md border bg-accent px-2 py-0.5 text-xs">
                {p?.full_name ?? (chosen.isLoading ? "…" : tt("w28.1108"))}{multiBranch && p ? ` (${p.school_name})` : ""}
                <button type="button" aria-label={tt("w28.1109", { p0: p?.full_name ?? "" })} onClick={() => onChange(value.filter((x) => x !== id))}><X className="size-3" /></button>
              </span>
            );
          })}
        </div>
      )}
      <ul className={`${compact ? "max-h-40" : "max-h-56"} divide-y overflow-y-auto rounded-lg border`}>
        {list.error || (task && facets.error) ? <li className="p-3 text-center text-xs text-destructive">{arabicError(list.error ?? facets.error)}</li>
          : list.isLoading || (task && dq !== q.trim()) ? <li className="p-3 text-center text-xs text-muted-foreground">{tt("w28.373")}</li>
          : !rows.length ? <li className="p-3 text-center text-xs text-muted-foreground">{tt("w28.1110")}</li>
          : rows.map((p) => (
            <li key={p.user_id}>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 px-2 text-sm hover:bg-muted">
                <input type={single ? "radio" : "checkbox"} name={single ? `pp-${label}` : undefined} checked={value.includes(p.user_id)} onChange={() => toggle(p.user_id)} />
                <span className="min-w-0 flex-1 truncate">{p.full_name}{task && p.employee_no && <> · <bdi className="text-xs text-muted-foreground">{p.employee_no}</bdi></>}</span>
                <span className={task ? "max-w-[45%] break-words text-xs text-muted-foreground" : "text-xs text-muted-foreground"}>{p.job_title ?? titles.data?.get(p.user_id) ?? rolesLabel(p.roles)}{p.dept_name ? ` · ${p.dept_name}` : ""}{multiBranch ? ` · ${p.school_name}` : ""}</span>
              </label>
            </li>
          ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {total > 50 && (task || total > rows.length + exclude.length) ? tt("w28.1111", { total, p1: task ? "ضيّق البحث أو الفلاتر" : "اكتب أحرفًا أكثر لتضييق النتائج" }) : ""}
        {!single ? tt("w28.1112", { length: value.length }) : ""}
      </p>
    </div>
  );
}
