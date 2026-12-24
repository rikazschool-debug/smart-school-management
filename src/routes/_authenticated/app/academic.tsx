import { CalendarDays, Layers, LayoutGrid, BookOpen, UserCog, Wallet } from "lucide-react";
import { FeeSetup } from "@/components/student-finance/fee-setup";
import { SchoolYearsStatus } from "@/components/school-years";
import { createFileRoute, useRouterState, Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrudTable } from "@/components/crud-page";
import { PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StaffScopes } from "@/components/staff-scopes";
import { useSchoolPerms } from "@/lib/school-perms";
import { ACADEMIC_PARTS, academicAccess } from "@/lib/workspace-perms";
import type { AppContext } from "@/lib/session";
import { ForbiddenState, LoadingState } from "@/components/states";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { StructureSelect, SubjectNameSelect } from "@/components/subject-preset-picker";
import { selectCls } from "@/components/ui/native-select";
import { YearStructureList, useYearStructure } from "@/components/year-structure";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { displayAcademicYear } from "@/lib/academic-year";
import { useT, t as tr } from "@/i18n";

const ACAD_TABS = [
  {
    v: "years",
    get label() {
      return tr("ws25.acad.1");
    },
    get hint() {
      return tr("ws25.acad.2");
    },
    icon: CalendarDays,
  },
  {
    v: "structure",
    get label() {
      return tr("ws25.acad.3");
    },
    get hint() {
      return tr("ws25.acad.4");
    },
    icon: Layers,
  },
  {
    v: "sections",
    get label() {
      return tr("ws25.acad.5");
    },
    get hint() {
      return tr("ws25.acad.6");
    },
    icon: LayoutGrid,
  },
  {
    v: "subjects",
    get label() {
      return tr("ws25.acad.7");
    },
    get hint() {
      return tr("ws25.acad.8");
    },
    icon: BookOpen,
  },
  {
    v: "scopes",
    get label() {
      return tr("ws25.acad.9");
    },
    get hint() {
      return tr("ws25.acad.10");
    },
    icon: UserCog,
  },
  {
    v: "fees",
    get label() {
      return tr("ws25.acad.11");
    },
    get hint() {
      return tr("ws25.acad.12");
    },
    icon: Wallet,
  },
];

export const Route = createFileRoute("/_authenticated/app/academic")({
  head: () => ({
    meta: [
      { title: tr("ws25.acad.13") },
      { name: "description", content: tr("ws25.acad.14") },
      { property: "og:title", content: tr("ws25.acad.13") },
      { property: "og:description", content: tr("ws25.acad.15") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <RequireSchool
      nav="academic"
      extra={(p) => ACADEMIC_PARTS.some((part) => academicAccess(p, part.key))}
    >
      {(ctx) => <Academic ctx={ctx} />}
    </RequireSchool>
  );
}

function Academic({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const tx = useT();
  const p = useSchoolPerms(ctx.schoolId);
  const owner = ctx.role === "org_owner" || ctx.role === "platform_admin";
  const vice = ctx.role === "vice_principal";
  const principal = ctx.role === "principal";
  const central = ["academic_years", "academic_terms", "academic_stages", "academic_grades"];
  const scope = useWorkspaceYear(ctx.schoolId);
  const year = scope?.year?.id ?? "";
  const structure = useYearStructure(ctx.schoolId, year);
  const requestedTab = useRouterState({
    select: (state) => String((state.location.search as Record<string, unknown>)["tab"] ?? ""),
  });
  const kind = useQuery({
    queryKey: ["school-kind", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("kind,activity")
        .eq("id", ctx.schoolId)
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  if (!p || kind.isLoading) return <LoadingState />;
  if (kind.data?.["kind"] === "branch") return <ForbiddenState />;
  const access = (key: string) =>
    vice
      ? key === "academic_sections"
      : owner || (principal && central.includes(key)) || academicAccess(p, key);
  const edit = (key: string) =>
    central.includes(key)
      ? owner
      : key === "academic_sections"
        ? owner || vice
        : !!p[`${key}.edit`];
  const tabs = [
    ...new Set([
      ...ACADEMIC_PARTS.filter((part) => access(part.key)).map((part) => part.tab),
      ...(owner ? ["fees"] : []),
    ]),
  ];
  const firstTab = tabs[0];
  if (!firstTab) return <ForbiddenState />;
  const s = ctx.schoolId;
  return (
    <>
      <PageHeader
        title={tx("ws25.acad.16")}
        desc={tx("ws25.acad.17", { schoolName: ctx.schoolName })}
      />
      {owner && (
        <p className="mb-4 rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
          الأعوام والفصول والمراحل والصفوف تُهيّأ من «إدارة المدارس والفروع ← إدارة الأعوام
          الدراسية»، وتُعرض هنا للقراءة فقط.
        </p>
      )}
      <Tabs
        defaultValue={tabs.includes(requestedTab) ? requestedTab : firstTab}
        key={`${tabs.join(",")}-${requestedTab}`}
        dir="rtl"
      >
        <TabsList className="mb-6 flex h-auto w-full justify-start gap-2 overflow-x-auto rounded-2xl border bg-card p-2 shadow-sm [scrollbar-width:none] lg:grid lg:grid-cols-6">
          {ACAD_TABS.filter((t) => (tabs as string[]).includes(t.v)).map((t) => (
            <TabsTrigger
              key={t.v}
              value={t.v}
              aria-label={t.label}
              className="group flex min-w-[11rem] shrink-0 h-auto items-center justify-start gap-3 rounded-xl border border-transparent px-3 py-2.5 text-start transition-all hover:bg-muted data-[state=active]:border-primary/20 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md lg:min-w-0"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary group-data-[state=active]:bg-primary-foreground/15 group-data-[state=active]:text-primary-foreground">
                <t.icon className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate ltr:overflow-visible ltr:whitespace-normal ltr:text-clip text-sm font-bold">
                  {t.label}
                </span>
                <span className="block truncate ltr:overflow-visible ltr:whitespace-normal ltr:text-clip text-xs font-normal opacity-70">
                  {t.hint}
                </span>
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="years" className="space-y-10">
          <SchoolYearsStatus school={s} />
        </TabsContent>
        <TabsContent value="structure" className="space-y-10">
          <h2 className="font-bold">
            {ctx.schoolName} · {displayAcademicYear(scope?.year?.name ?? "")}
          </h2>
          {year && (access("academic_stages") || access("academic_grades")) && (
            <YearStructureList key={`${s}-${year}`} school={s} year={year} />
          )}
        </TabsContent>
        <TabsContent value="sections">
          {access("academic_sections") && (
            <CrudTable
              title={tx("ws25.acad.5")}
              table="sections"
              schoolId={s}
              canWrite={edit("academic_sections")}
              order="name"
              select="*, grades(name,stage_id), academic_years(name), enrollments(count)"
              searchKeys={["name"]}
              fields={[
                {
                  key: "year_id",
                  label: tx("ws25.acad.25"),
                  type: "select",
                  required: true,
                  options: year
                    ? [
                        {
                          value: year,
                          label: displayAcademicYear(scope?.year?.name ?? ""),
                        },
                      ]
                    : [],
                  resetFields: ["term_id"],
                },
                {
                  key: "term_id",
                  label: tx("ws25.acad.26"),
                  type: "select",
                  required: true,
                  options: {
                    table: "terms",
                    label: "name",
                    filter: { available: true },
                  },
                  dependsOn: { field: "year_id", column: "year_id" },
                },
                {
                  key: "_stage",
                  label: tx("ws25.acad.22"),
                  type: "select",
                  transient: true,
                  initialPath: ["grades", "stage_id"],
                  required: true,
                  options: (structure.data?.stages ?? []).map((r) => ({
                    value: r.id,
                    label: r.name,
                  })),
                  resetFields: ["grade_id"],
                },
                {
                  key: "grade_id",
                  label: tx("ws25.acad.24"),
                  type: "select",
                  required: true,
                  custom: ({ value, values, set }) => (
                    <select
                      id="grade_id"
                      className={selectCls("w-full")}
                      required
                      value={String(value ?? "")}
                      onChange={(e) => set({ grade_id: e.target.value })}
                    >
                      <option value="">— اختر —</option>
                      {(structure.data?.grades ?? [])
                        .filter((g) => g.stage_id === values["_stage"])
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  ),
                },
                { key: "name", label: tx("ws25.acad.27"), required: true },
                {
                  key: "capacity",
                  label: tx("ws25.acad.28"),
                  type: "number",
                  required: true,
                },
              ]}
              defaults={{ capacity: 30, year_id: year }}
              columns={[
                { label: tx("ws25.acad.29"), render: (r) => r["name"] },
                {
                  label: tx("ws25.acad.24"),
                  render: (r) =>
                    structure.data?.grades.find((g) => g.id === r["grade_id"])?.name ??
                    r["grades"]?.name,
                },
                {
                  label: tx("ws25.acad.25"),
                  render: (r) => displayAcademicYear(r["academic_years"]?.name),
                },
                {
                  label: tx("ws25.acad.30"),
                  render: (r) => `${r["enrollments"]?.[0]?.count ?? 0} / ${r["capacity"]}`,
                },
              ]}
            />
          )}
        </TabsContent>
        <TabsContent value="subjects" className="space-y-10">
          {access("academic_departments") && (
            <CrudTable
              title={tx("ws25.acad.31")}
              table="departments"
              schoolId={s}
              canWrite={edit("academic_departments")}
              order="name"
              searchKeys={["name"]}
              fields={[{ key: "name", label: tx("ws25.acad.32"), required: true }]}
              columns={[{ label: tx("ws25.acad.33"), render: (r) => r["name"] }]}
            />
          )}
          {access("academic_subjects") && (
            <CrudTable
              key={`subjects-${s}-${year}`}
              title={tx("ws25.acad.34")}
              table="subjects"
              schoolId={s}
              onSave={async (v, all, id) => {
                const { error } = await db.rpc("subject_save", {
                  _school: s,
                  _year: year,
                  _stage: all["_subjectStage"] || null,
                  _grade: all["_subjectGrade"] || null,
                  _id: id,
                  _name: v["name"],
                  _code: v["code"],
                  _department: v["department_id"],
                });
                if (error) throw error;
              }}
              canWrite={edit("academic_subjects")}
              order="name"
              select="*, departments(name)"
              searchKeys={["name", "code"]}
              fields={[
                {
                  key: "_subjectStage",
                  label: tx("ws25.acad.22"),
                  transient: true,
                  custom: ({ value, set }) => (
                    <StructureSelect
                      id="_subjectStage"
                      field="_subjectStage"
                      clears={["_subjectGrade", "name"]}
                      auto
                      options={structure.data?.stages ?? []}
                      value={value}
                      set={set}
                      placeholder={tx("ws25.acad.22")}
                    />
                  ),
                },
                {
                  key: "_subjectGrade",
                  label: tx("ws25.acad.35"),
                  transient: true,
                  custom: ({ value, values, set }) => (
                    <StructureSelect
                      id="_subjectGrade"
                      field="_subjectGrade"
                      clears={["name"]}
                      options={(structure.data?.grades ?? []).filter(
                        (g) => g.stage_id === values["_subjectStage"],
                      )}
                      value={value}
                      set={set}
                      placeholder={
                        values["_subjectStage"] ? tx("ws25.acad.36") : tx("ws25.acad.37")
                      }
                    />
                  ),
                },
                {
                  key: "name",
                  label: tx("ws25.acad.38"),
                  required: true,
                  custom: (p) => (
                    <SubjectNameSelect
                      {...p}
                      stageName={
                        structure.data?.stages.find((st) => st.id === p.values["_subjectStage"])
                          ?.name ?? ""
                      }
                      gradeName={
                        structure.data?.grades.find((g) => g.id === p.values["_subjectGrade"])
                          ?.name ?? ""
                      }
                    />
                  ),
                },
                { key: "code", label: tx("ws25.acad.39") },
                {
                  key: "department_id",
                  label: tx("ws25.acad.33"),
                  type: "select",
                  options: { table: "departments", label: "name" },
                },
              ]}
              columns={[
                { label: tx("ws25.acad.38"), render: (r) => r["name"] },
                { label: tx("ws25.acad.39"), render: (r) => r["code"] ?? "—" },
                {
                  label: tx("ws25.acad.33"),
                  render: (r) => r["departments"]?.name ?? "—",
                },
              ]}
            />
          )}
        </TabsContent>
        {owner && (
          <TabsContent value="fees">
            <FeeSetup
              key={`${s}-${year}`}
              schoolId={s}
              schoolName={ctx.schoolName}
              readOnly
              initialYear={year}
              manageHref={(y, sec) => (
                <Button variant="outline" size="sm" asChild>
                  <Link to="/app/academic-years" search={{ tab: "fees", s, y, sec } as never}>
                    <ExternalLink className="size-4" />
                    فتح التهيئة المالية
                  </Link>
                </Button>
              )}
            />
          </TabsContent>
        )}
        {access("academic_scopes") && (
          <TabsContent value="scopes">
            <StaffScopes schoolId={s} canWrite={edit("academic_scopes")} />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
