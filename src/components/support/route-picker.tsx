import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { db } from "@/components/crud-page";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { tr } from "@/i18n";

// Department + eligible person for one branch. Lists come only from support_route_departments / support_route_candidates;
// the server re-checks branch, department and eligibility on save (support_open / support_action / support_set_department).
export type RouteCand = {
  user_id: string;
  name: string;
  role: string;
  school_name: string;
  dept_name: string | null;
};
type Dept = { id: string; name: string; eligible: number };

export function useRouteDepts(school: string, ticket?: string | null) {
  return useQuery({
    enabled: !!school,
    queryKey: ["support-route-depts", school, ticket ?? null],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "support_route_departments" as never,
        { _school: school, _ticket: ticket ?? null } as never,
      );
      if (error) throw error;
      return (data ?? []) as unknown as Dept[];
    },
  });
}

export function RoutePicker({
  school,
  ticket,
  dept,
  onDept,
  who,
  onWho,
  showDept = true,
}: {
  school: string;
  ticket?: string | null;
  dept: string;
  onDept: (v: string) => void;
  who: RouteCand | null;
  onWho: (v: RouteCand | null) => void;
  showDept?: boolean;
}) {
  const [q, setQ] = useState("");
  const depts = useRouteDepts(school, ticket);
  const cands = useQuery({
    enabled: !!school && (q.trim().length >= 2 || !!dept),
    queryKey: ["support-route-cands", school, dept, q.trim(), ticket ?? null],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "support_route_candidates" as never,
        {
          _school: school,
          _dept: dept || null,
          _q: q.trim() || null,
          _ticket: ticket ?? null,
        } as never,
      );
      if (error) throw error;
      return (data ?? []) as unknown as RouteCand[];
    },
  });
  const deptName = depts.data?.find((d) => d.id === dept)?.name;
  const list = cands.data ?? [];
  const searched = !!school && (q.trim().length >= 2 || !!dept) && !cands.isLoading;
  return (
    <div className="space-y-3">
      {showDept && (
        <div className="space-y-1">
          <Label htmlFor="rp-dept">
            {tr("ws24.routepicker.1011")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {tr("ws24.routepicker.1012")}
            </span>
          </Label>
          <select
            id="rp-dept"
            className={selectCls()}
            disabled={!school}
            value={dept}
            onChange={(e) => {
              onDept(e.target.value);
              onWho(null);
              setQ("");
            }}
          >
            <option value="">
              {school ? tr("ws24.routepicker.1003") : tr("ws24.draftfiles.859")}
            </option>
            {(depts.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.eligible} {tr("ws24.routepicker.1013")}
              </option>
            ))}
          </select>
          {school && depts.data && depts.data.length === 0 && (
            <p className="text-xs text-muted-foreground">{tr("ws24.routepicker.1014")}</p>
          )}
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="rp-who">
          {tr("ws24.routepicker.1015")}
          {deptName ? tr("ws24.routepicker.1004", { deptName }) : ""})
        </Label>
        {who ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm">
            {who.name} · {ROLE_LABELS[who.role as Role] ?? who.role}
            {who.dept_name ? ` · ${who.dept_name}` : ""} · {who.school_name}
            <button
              type="button"
              aria-label={tr("ws24.routepicker.1005")}
              onClick={() => onWho(null)}
            >
              <X className="size-3" />
            </button>
          </span>
        ) : (
          <>
            <Input
              id="rp-who"
              disabled={!school}
              placeholder={
                !school
                  ? tr("ws24.draftfiles.859")
                  : dept
                    ? tr("ws24.routepicker.1006", { v0: deptName ?? "" })
                    : tr("ws24.routepicker.1007")
              }
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {list.length > 0 && (
              <ul
                className="max-h-56 overflow-auto rounded-lg border text-sm"
                aria-label={tr("ws24.routepicker.1008")}
              >
                {list.map((c) => (
                  <li key={c.user_id}>
                    <button
                      type="button"
                      className="flex w-full gap-2 border-b p-2 text-start hover:bg-muted"
                      onClick={() => {
                        onWho(c);
                        setQ("");
                      }}
                    >
                      <span className="flex-1">{c.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {ROLE_LABELS[c.role as Role] ?? c.role} ·{" "}
                        {c.dept_name ?? tr("ws24.followers.875")} · {c.school_name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searched && list.length === 0 && (
              <div className="rounded-lg border border-dashed p-2 text-xs text-muted-foreground">
                {dept ? tr("ws24.routepicker.1009") : tr("ws24.routepicker.1010")}.
                {dept && (
                  <button
                    type="button"
                    className="ms-2 text-primary underline"
                    onClick={() => onDept("")}
                  >
                    {tr("ws24.routepicker.1016")}
                  </button>
                )}
                <span className="ms-2">{tr("ws24.routepicker.1017")}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
