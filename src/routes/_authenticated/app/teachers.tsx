import { useSchoolPerms } from "@/lib/school-perms";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, IdCard } from "lucide-react";
import { CrudTable, db, type Row } from "@/components/crud-page";
import { PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { canManageAcademic, seesStaffDirectory, teachersLabel } from "@/lib/roles";
import { StaffDirectory } from "@/components/staff-directory";
import { AccountButton } from "@/components/account-button";
import { PeopleImport } from "@/components/people-import-dialog";
import { localPhone } from "@/lib/people-import";
import { arabicError } from "@/lib/session";
import { StaffPresence, useStaffPresence } from "@/components/education/staff-presence";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/teachers")({
  component: Page,
  head: () => ({
    meta: [
      { title: "الكادر التعليمي والإداري — ركاز" },
      {
        name: "description",
        content: "دليل الكادر التعليمي والإداري في مدارس ركاز.",
      },
      { property: "og:title", content: "الكادر التعليمي والإداري — ركاز" },
      {
        property: "og:description",
        content: "عرض الكادر وتصفية الإسناد والوسوم حسب الصلاحيات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

// national_id is not selectable directly; read through teacher_id_status (people_identity.view)
const COLS =
  "id, school_id, user_id, full_name, display_name, email, phone, specialization, department_id, status, created_at, departments(name)";
type IdState = {
  teacher_id: string;
  national_id: string | null;
  hr_national_id: string | null;
  state: "ready" | "missing" | "conflict";
  problem: string | null;
};

function Page() {
  return (
    <RequireSchool nav="teachers" extra={(p) => !!p["people_staff.view"]}>
      {(ctx) => <StaffPage schoolId={ctx.schoolId} role={ctx.role} />}
    </RequireSchool>
  );
}

function StaffPage({
  schoolId,
  role,
}: {
  schoolId: string;
  role: Parameters<typeof canManageAcademic>[0];
}) {
  const tt = useT();
  const perms = useSchoolPerms(schoolId);
  if (seesStaffDirectory(role) || perms?.["people_staff.view"])
    return (
      <>
        <PageHeader title={tt("w28.1568")} desc={tt("w28.2209")} />
        <StaffDirectory key={schoolId} schoolId={schoolId} />
      </>
    );
  return <Teachers schoolId={schoolId} role={role} />;
}

function Teachers({
  schoolId,
  role,
}: {
  schoolId: string;
  role: Parameters<typeof canManageAcademic>[0];
}) {
  const tt = useT();
  const presence = useStaffPresence(schoolId);
  const perms0 = useSchoolPerms(schoolId);
  // edit = owner or people_staff.edit (owner-grantable); principal views only — server re-checks (can_edit_staff)
  const w = role === "org_owner" || !!perms0?.["people_staff.edit"];
  // ID view/edit follow the permission tree (people_identity), not a role name; the server re-checks.
  const perms = useSchoolPerms(schoolId);
  const idView = !!perms?.["people_identity.view"],
    idEdit = !!perms?.["people_identity.edit"];
  const [editing, setEditing] = useState<Row | null>(null);
  const ids = useQuery({
    enabled: idView,
    queryKey: ["teacher-id-status", schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("teacher_id_status", {
        _school: schoolId,
      });
      if (error) throw error;
      return new Map(((data ?? []) as IdState[]).map((x) => [x.teacher_id, x]));
    },
  });
  const st = (r: Row) => ids.data?.get(r["id"]);
  // HR-sourced extras (employee no., assignment title, stages) — staff_extra re-checks access
  type Extra = {
    employee_id: string | null;
    teacher_id: string | null;
    employee_no: string | null;
    assignment_title: string | null;
    school_name: string | null;
    stages: string | null;
  };
  const extra = useQuery({
    queryKey: ["staff-extra", schoolId, "t"],
    queryFn: async () => {
      const { data, error } = await db.rpc("staff_extra" as never, { _school: schoolId } as never);
      if (error) throw error;
      return new Map(
        ((data ?? []) as Extra[]).flatMap((x) =>
          x.teacher_id ? [[x.teacher_id, x] as const] : [],
        ),
      );
    },
  });
  const ex = (r: Row) => extra.data?.get(r["id"]);
  const hrIds = useQuery({
    enabled: idView,
    queryKey: ["staff-hr-identity", schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("staff_hr_identity", {
        _school: schoolId,
      });
      if (error) throw error;
      return new Map<string, string | null>(
        ((data ?? []) as { employee_id: string; national_id: string | null }[]).map((x) => [
          x.employee_id,
          x.national_id,
        ]),
      );
    },
  });
  const hrId = (r: Row) => {
    const employee = ex(r)?.employee_id;
    return employee ? hrIds.data?.get(employee) : st(r)?.hr_national_id;
  };
  const exVals = (k: "assignment_title" | "stages") =>
    [
      ...new Set(
        [...(extra.data?.values() ?? [])].flatMap((x) => (x[k] ?? "").split("، ")).filter(Boolean),
      ),
    ]
      .sort()
      .map((v) => ({ value: v, label: v }));
  const exIds = (k: "assignment_title" | "stages") => async (_s: string, v: string) => {
    const m = extra.data ?? new Map<string, Extra>();
    const { data } = await db.from("teachers").select("id").eq("school_id", schoolId).limit(10000);
    return ((data ?? []) as Row[])
      .map((t) => t["id"] as string)
      .filter((id) => {
        const val = m.get(id)?.[k] ?? "";
        return v === "__none" ? !val : val.split("، ").includes(v);
      });
  };
  return (
    <>
      <PageHeader title={teachersLabel(role)} desc={tt("w28.2210")} />
      <CrudTable
        person={{ kind: "teacher" }}
        title={tt("w28.42")}
        table="teachers"
        schoolId={schoolId}
        canWrite={w}
        order="full_name"
        select={COLS}
        searchKeys={["full_name", "display_name", "email", "phone", "specialization"]}
        filters={[
          {
            key: "x_stage",
            label: tt("w28.363"),
            options: [{ value: "__none", label: tt("w28.2211") }, ...exVals("stages")],
            ids: exIds("stages"),
          },
          {
            key: "x_title",
            label: tt("w28.2212"),
            options: [{ value: "__none", label: tt("w28.2213") }, ...exVals("assignment_title")],
            ids: exIds("assignment_title"),
          },
          {
            key: "x_acc",
            label: tt("w28.1047"),
            options: [
              { value: "yes", label: tt("w28.2214") },
              { value: "no", label: tt("w28.873") },
            ],
            ids: async (sid, v) => {
              const { data } = await db
                .from("teachers")
                .select("id, user_id")
                .eq("school_id", sid)
                .limit(10000);
              return ((data ?? []) as Row[])
                .filter((t) => (v === "yes") === !!t["user_id"])
                .map((t) => t["id"] as string);
            },
          },
          {
            key: "department_id",
            label: tt("w28.1099"),
            remote: { table: "departments", label: "name" },
          },
          {
            key: "status",
            label: tt("w28.63"),
            options: [
              { value: "active", label: tt("w28.1164") },
              { value: "inactive", label: tt("w28.479") },
            ],
          },
        ]}
        canCreate={false}
        toolbar={w ? <PeopleImport kind="teachers" schoolId={schoolId} /> : undefined}
        fields={[
          { key: "full_name", label: tt("w28.2036"), required: true },
          { key: "display_name", label: tt("w28.2037") },
          { key: "phone", label: tt("w28.2215") },
          { key: "email", label: tt("w28.2039"), type: "email" },
          { key: "specialization", label: tt("w28.1269") },
          {
            key: "department_id",
            label: tt("w28.1099"),
            type: "select",
            options: { table: "departments", label: "name" },
          },
          {
            key: "status",
            label: tt("w28.63"),
            type: "select",
            options: [
              { value: "active", label: tt("w28.1164") },
              { value: "inactive", label: tt("w28.479") },
            ],
          },
        ]}
        defaults={{ status: "active" }}
        columns={[
          {
            label: tt("w28.970"),
            text: (r) => r["display_name"] || r["full_name"],
            render: (r) => (
              <>
                {r["display_name"] || r["full_name"]}
                {r["display_name"] && r["display_name"] !== r["full_name"] && (
                  <span className="block text-xs text-muted-foreground">{r["full_name"]}</span>
                )}
              </>
            ),
          },
          {
            label: tt("w28.1570"),
            text: (r) => ex(r)?.employee_no ?? "",
            render: (r) => <span dir="ltr">{ex(r)?.employee_no ?? "—"}</span>,
          },
          ...(idView
            ? [
                {
                  label: tt("w28.2216"),
                  text: (r: Row) => hrId(r) ?? st(r)?.national_id ?? "",
                  render: (r: Row) => {
                    const value = hrId(r) ?? st(r)?.national_id;
                    return value ? (
                      <span dir="ltr" title={hrId(r) ? tt("w28.2217") : undefined}>
                        {value}
                      </span>
                    ) : (
                      <>—</>
                    );
                  },
                },
              ]
            : []),
          {
            label: tt("w28.2212"),
            text: (r) => ex(r)?.assignment_title ?? "",
            render: (r) =>
              ex(r)?.assignment_title ?? (
                <span className="text-xs text-muted-foreground">{tt("w28.2213")}</span>
              ),
          },
          {
            label: tt("w28.757"),
            text: (r) => ex(r)?.school_name ?? "",
            render: (r) => ex(r)?.school_name ?? "—",
          },
          {
            label: tt("w28.363"),
            text: (r) => ex(r)?.stages ?? "",
            render: (r) => ex(r)?.stages || "—",
          },
          {
            label: tt("w28.63"),
            render: (r) => <StaffPresence data={presence.data?.get(r["id"])} />,
          },
          {
            label: tt("w28.1099"),
            render: (r) => r["departments"]?.name ?? "—",
          },
          {
            label: tt("w28.387"),
            render: (r) => <span dir="ltr">{localPhone(r["phone"]) || "—"}</span>,
          },
          ...(idView
            ? [
                {
                  label: tt("w28.2218"),
                  text: (r: Row) => {
                    const s = st(r);
                    return !s ? "" : s.state === "ready" ? tt("w28.2045") : (s.problem ?? "");
                  },
                  render: (r: Row) => {
                    const s = st(r);
                    if (!s) return <span className="text-muted-foreground">…</span>;
                    if (s.state === "ready")
                      return (
                        <span className="flex items-center gap-1 text-xs text-primary">
                          <BadgeCheck className="size-3.5" /> {tt("w28.2219")}
                        </span>
                      );
                    return (
                      <span
                        className={`text-xs ${s.state === "conflict" ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        {s.state === "conflict" ? tt("w28.2220") : tt("w28.2221")}
                        {s.problem}
                      </span>
                    );
                  },
                },
              ]
            : []),
          {
            label: tt("w28.1047"),
            text: (r) => (r["user_id"] ? tt("w28.2214") : tt("w28.873")),
            render: (r) =>
              r["user_id"] ? (
                <span className="flex items-center gap-1 whitespace-nowrap text-xs text-primary">
                  <BadgeCheck className="size-3.5" />
                  {tt("w28.2214")}
                </span>
              ) : (
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                  {tt("w28.873")}
                </span>
              ),
          },
        ]}
        extraActions={(r) =>
          w || idEdit ? (
            <>
              {idEdit && (
                <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
                  <IdCard className="size-4" /> {tt("w28.862")}
                </Button>
              )}
              {w && !r["user_id"] && r["email"] ? (
                <AccountButton
                  role={role}
                  kind="teacher"
                  recordId={r["id"]}
                  email={r["email"]}
                  schoolId={schoolId}
                />
              ) : null}
            </>
          ) : null
        }
      />
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {tt("w28.2222")} {editing?.["full_name"]}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <NidForm
              key={editing["id"]}
              teacherId={editing["id"]}
              state={st(editing)}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NidForm({
  teacherId,
  state,
  onDone,
}: {
  teacherId: string;
  state: IdState | undefined;
  onDone: () => void;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const [v, setV] = useState(state?.national_id ?? "");
  const [busy, setBusy] = useState(false);
  async function save(val: string) {
    setBusy(true);
    const { error } = await db.rpc("teacher_nid_save", {
      _teacher: teacherId,
      _nid: val,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tt("w28.2223"));
    qc.invalidateQueries();
    onDone();
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="t-nid">{tt("w28.2224")}</Label>
        <Input
          id="t-nid"
          dir="ltr"
          inputMode="numeric"
          maxLength={10}
          value={v}
          onChange={(e) => setV(e.target.value)}
        />
      </div>
      {state?.hr_national_id && state.hr_national_id !== state.national_id && (
        <div className="rounded-lg border p-2 text-sm">
          {tt("w28.2225")} <span dir="ltr">{state.hr_national_id}</span>
          <Button
            size="sm"
            variant="secondary"
            className="ms-2"
            disabled={busy}
            onClick={() => void save(state.hr_national_id!)}
          >
            {tt("w28.2226")}
          </Button>
        </div>
      )}
      {state?.state === "conflict" && <p className="text-sm text-destructive">{state.problem}</p>}
      <p className="text-xs text-muted-foreground">{tt("w28.2227")}</p>
      <Button disabled={busy} onClick={() => void save(v)}>
        {busy ? tt("w28.54") : tt("w28.985")}
      </Button>
    </div>
  );
}
