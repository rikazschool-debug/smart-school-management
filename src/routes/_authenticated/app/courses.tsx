import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, UserPlus, X } from "lucide-react";
import { CrudTable, db, RecordForm, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { MultiSectionAssign } from "@/components/multi-section-assign";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useSchoolPerms } from "@/lib/school-perms";
import { anyPermission, workspacePages } from "@/lib/workspace-perms";
import { arabicError, type AppContext } from "@/lib/session";
import { displayAcademicYear } from "@/lib/academic-year";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { COURSE_STATUS_LABEL } from "@/components/events/course-status";
import { useT, t as tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/courses")({
  head: () => ({
    meta: [
      { title: tr("ws25.courses.1") },
      { name: "description", content: tr("ws25.courses.2") },
      { property: "og:title", content: tr("ws25.courses.1") },
      { property: "og:description", content: tr("ws25.courses.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function courseName(r: Row) {
  return `${r["subjects"]?.name ?? ""} — ${r["sections"]?.grades?.name ?? ""} / ${r["sections"]?.name ?? ""}`;
}

function Page() {
  return (
    <RequireSchool nav="courses" extra={(p) => workspacePages(p).includes("courses")}>
      {(ctx) => <Courses ctx={ctx} />}
    </RequireSchool>
  );
}

function Courses({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const tx = useT();
  const year = useWorkspaceYear(ctx.schoolId)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  const qc = useQueryClient();
  const p = useSchoolPerms(ctx.schoolId);
  const manage = !!p?.["course_setup.edit"];
  const create = !!p?.["course_setup.create"];
  const canAssign = !!p?.["course_assignments.assign"];
  const approve = !!p?.["course_assignments.approve"];
  const [assigning, setAssigning] = useState<Row | null>(null);
  const teachers = useQuery({
    queryKey: ["workspace-teachers", ctx.schoolId],
    enabled: canAssign || !!p?.["course_assignments.view"],
    queryFn: async () => {
      const result = await db.rpc("workspace_teacher_options", {
        _school: ctx.schoolId,
      });
      if (result.error) throw result.error;
      return (result.data ?? []) as Row[];
    },
  });
  const assignmentsView =
    anyPermission(p, [
      "course_assignments.view",
      "course_assignments.assign",
      "course_assignments.approve",
      "course_assignments.cancel",
    ]) && p?.["course_assignments.view"] !== false;
  const coursesView =
    anyPermission(p, ["course_setup.view", "course_setup.create", "course_setup.edit"]) &&
    p?.["course_setup.view"] !== false;

  const pending = useQuery({
    queryKey: ["assignments", ctx.schoolId, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("teacher_assignments")
        .select(
          "*, teachers(full_name), courses!inner(year_id, subjects(name, department_id), sections(name, grades(name)))",
        )
        .eq("school_id", ctx.schoolId)
        .eq("courses.year_id", year)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const assign = useMutation({
    mutationFn: async (v: Row) => {
      const { error } = await db.from("teacher_assignments").insert({
        ...v,
        course_id: assigning?.["id"],
        school_id: ctx.schoolId,
        status: "pending",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tx("ws25.courses.8"));
      setAssigning(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  async function decide(id: string, approve: boolean) {
    const { error } = await supabase.rpc("decide_assignment", {
      _id: id,
      _approve: approve,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(approve ? tx("ws25.courses.9") : tx("ws25.courses.10"));
    qc.invalidateQueries();
  }
  async function end(id: string) {
    const { error } = await supabase.rpc("end_assignment", { _id: id });
    if (error) return void toast.error(arabicError(error));
    toast.success(tx("ws25.courses.11"));
    qc.invalidateQueries();
  }
  const visible = (pending.data ?? []).filter(
    (a) => ctx.role !== "dept_head" || a["courses"]?.subjects?.department_id === ctx.departmentId,
  );

  return (
    <>
      <PageHeader title={tx("ws25.courses.12")} desc={tx("ws25.courses.13")} />
      <section className="mb-10 space-y-3">
        {assignmentsView && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{tx("ws25.courses.14")}</h2>
              {canAssign && (
                <MultiSectionAssign
                  schoolId={ctx.schoolId}
                  canCreateCourses={create}
                  canApprove={approve}
                />
              )}
            </div>
            {pending.isLoading ? (
              <LoadingState />
            ) : pending.error ? (
              <ErrorState message={arabicError(pending.error)} onRetry={() => pending.refetch()} />
            ) : visible.length === 0 ? (
              <EmptyState
                title={tx("ws25.courses.15")}
                hint={ctx.role === "dept_head" ? tx("ws25.courses.16") : undefined}
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {visible.map((a) => (
                  <li
                    key={a["id"]}
                    className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {a["teachers"]?.full_name ??
                          teachers.data?.find((t) => t["id"] === a["teacher_id"])?.["full_name"]}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {courseName(a["courses"] ?? {})}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {tx("ws25.courses.17")} {a["start_date"]}
                        {a["end_date"] ? tx("ws25.courses.18", { p0: a["end_date"] }) : ""}
                      </p>
                    </div>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                      {COURSE_STATUS_LABEL[a["status"]]}
                    </span>
                    {a["status"] === "pending" && approve && (
                      <>
                        <Button size="sm" onClick={() => decide(a["id"], true)}>
                          <Check className="size-4" /> {tx("ws25.courses.19")}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => decide(a["id"], false)}>
                          <X className="size-4" /> {tx("ws25.courses.20")}
                        </Button>
                      </>
                    )}
                    {a["status"] === "approved" && p?.["course_assignments.cancel"] && (
                      <Button size="sm" variant="ghost" onClick={() => end(a["id"])}>
                        {tx("ws25.courses.21")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      {coursesView && (
        <CrudTable
          title={tx("ws25.courses.22")}
          table="courses"
          schoolId={ctx.schoolId}
          canWrite={manage}
          canCreate={false}
          searchKeys={[]}
          toolbar={
            create ? (
              <MultiSectionAssign
                mode="course"
                schoolId={ctx.schoolId}
                canCreateCourses
                canAssign={canAssign}
                canApprove={approve}
              />
            ) : null
          }
          select="*, academic_years(name), subjects(name, department_id), sections(name, grades(name)), teacher_assignments(status, teachers(full_name))"
          fields={[
            {
              key: "year_id",
              label: tx("ws25.courses.23"),
              type: "select",
              required: true,
              options: { table: "academic_years", label: "name" },
            },
            {
              key: "subject_id",
              label: tx("ws25.courses.24"),
              type: "select",
              required: true,
              options: { table: "subjects", label: "name" },
            },
            {
              key: "section_id",
              label: tx("ws25.courses.25"),
              type: "select",
              required: true,
              options: { table: "sections", label: "name" },
            },
            {
              key: "weekly_periods",
              label: tx("ws25.courses.26"),
              type: "number",
            },
          ]}
          defaults={{ weekly_periods: 4 }}
          columns={[
            { label: tx("ws25.courses.24"), render: (r) => courseName(r) },
            {
              label: tx("ws25.courses.23"),
              render: (r) => displayAcademicYear(r["academic_years"]?.name),
            },
            {
              label: tx("ws25.courses.27"),
              render: (r) => {
                const a = (r["teacher_assignments"] as Row[] | undefined)?.find(
                  (x) => x["status"] === "approved" || x["status"] === "pending",
                );
                return a
                  ? `${a["teachers"]?.full_name} (${COURSE_STATUS_LABEL[a["status"]]})`
                  : tx("ws25.courses.28");
              },
            },
          ]}
          extraActions={(r) => {
            const open = (r["teacher_assignments"] as Row[] | undefined)?.some(
              (x) => x["status"] === "approved" || x["status"] === "pending",
            );
            return canAssign && !open ? (
              <Button variant="ghost" size="sm" onClick={() => setAssigning(r)}>
                <UserPlus className="size-4" /> {tx("ws25.courses.29")}
              </Button>
            ) : null;
          }}
        />
      )}

      <Dialog open={!!assigning} onOpenChange={(o) => !o && setAssigning(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {tx("ws25.courses.30")} {assigning && courseName(assigning)}
            </DialogTitle>
          </DialogHeader>
          {assigning && (
            <RecordForm
              schoolId={ctx.schoolId}
              initial={{ start_date: new Date().toISOString().slice(0, 10) }}
              submitting={assign.isPending}
              onSubmit={(v) => assign.mutate(v)}
              fields={[
                {
                  key: "teacher_id",
                  label: tx("ws25.courses.27"),
                  type: "select",
                  required: true,
                  options: (teachers.data ?? [])
                    .filter((t) => t["status"] === "active")
                    .map((t) => ({
                      value: String(t["id"]),
                      label: String(t["full_name"]),
                    })),
                },
                {
                  key: "start_date",
                  label: tx("ws25.courses.31"),
                  type: "date",
                  required: true,
                },
                { key: "end_date", label: tx("ws25.courses.32"), type: "date" },
              ]}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
