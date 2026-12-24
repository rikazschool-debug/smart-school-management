import { PlacementHistory, placementLabel } from "@/components/placement-history";
import { ask } from "@/components/confirm";
import { StudentGuardianLinks } from "@/components/guardian-link-panel";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  BadgeCheck,
  UserMinus,
  LogOut,
  MapPin,
  Users,
  Wallet,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { InternalTransferDialog } from "@/components/admissions/internal-transfer";
import { CrudTable, db, RecordForm, type Row } from "@/components/crud-page";
import { PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { type Role } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { AccountButton } from "@/components/account-button";
import { PeopleImport } from "@/components/people-import-dialog";
import { ContractMatch } from "@/components/contract-match";
import { AccountPanel } from "@/components/account-panel";
import { GuardianQuickAdd, autoSummary } from "@/components/guardian-quick-add";
import { autoAccounts } from "@/lib/accounts.functions";
import { useServerFn } from "@tanstack/react-start";
import { studentReadiness } from "@/lib/people-import";
import { studentPresence, STUDENT_PRESENCE, STUDENT_PRESENCE_VALUES } from "@/lib/student-presence";
import { arabicError, type AppContext } from "@/lib/session";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StudentFinance } from "@/components/student-finance/student-finance";
import { PromotionButton } from "@/components/promotion-dialog";
import { WithdrawForm, WithdrawalRecord } from "@/components/student-withdraw";
import { useT, t } from "@/i18n";
import { tw } from "@/i18n/ws28";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { StudentIntakeWizard } from "@/components/student-intake/wizard";
import { StudentEditDialog } from "@/components/student-intake/edit";

export const Route = createFileRoute("/_authenticated/app/students")({
  component: Page,
  head: () => ({
    meta: [
      { title: "الطلاب والتسكين — ركاز" },
      {
        name: "description",
        content: "سجلات الطلاب وتسكينهم في الشعب حسب الصلاحيات.",
      },
      { property: "og:title", content: "الطلاب والتسكين — ركاز" },
      {
        property: "og:description",
        content: "سجلات الطلاب وتسكينهم في الشعب حسب الصلاحيات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS = [
  {
    value: "active",
    get label() {
      return t("w28.2176");
    },
  },
  {
    value: "transferred",
    get label() {
      return t("w28.507");
    },
  },
  {
    value: "graduated",
    get label() {
      return t("w28.508");
    },
  },
  {
    value: "withdrawn",
    get label() {
      return t("w28.490");
    },
  },
];

function Page() {
  return (
    <RequireSchool
      nav="students"
      peopleRead
      extra={(p) => !!p["people_family.view"] || !!p["people_family.edit"]}
    >
      {(ctx) => <Students ctx={ctx} />}
    </RequireSchool>
  );
}

function Students({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const tt = useT();
  const t = useT();
  const scope = useWorkspaceYear(ctx.schoolId);
  const placement = (row: Row) => {
    const enrollments = (row["enrollments"] ?? []) as Row[];
    return (
      enrollments.find((entry) => entry["status"] === "active") ??
      (scope?.year?.status === "closed" ? enrollments[0] : undefined)
    );
  };
  const openYear = (scope?.year?.id as string | undefined) ?? null;
  const yearSections = useQuery({
    queryKey: ["place-sections", ctx.schoolId, openYear],
    enabled: !!openYear,
    queryFn: async () => {
      const { data, error } = await db
        .from("sections")
        .select("id,name,grades(name)")
        .eq("school_id", ctx.schoolId)
        .eq("year_id", openYear as string)
        .order("name");
      if (error) throw error;
      return (data as Row[]).map((r) => ({
        value: r["id"] as string,
        label: `${r["grades"]?.name ?? ""} / ${r["name"]}`,
      }));
    },
  });
  const qc = useQueryClient();
  const sp = useSchoolPerms(ctx.schoolId);
  // edit = owner or people_family.edit (owner-grantable); principal/vice view only — server re-checks (can_manage_students)
  const w = ctx.role === "org_owner" || !!sp?.["people_family.edit"];
  const placeCan = useQuery({
    queryKey: ["can-place-students", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("can_place_students", {
        _school: ctx.schoolId,
      });
      if (error) throw error;
      return !!data;
    },
  });
  const auto = useServerFn(autoAccounts);
  const [linking, setLinking] = useState<Row | null>(null);
  const [placing, setPlacing] = useState<Row | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [payMode, setPayMode] = useState(false);
  const [withdrawing, setWithdrawing] = useState<Row | null>(null);
  const [transferring, setTransferring] = useState<Row | null>(null);
  const [guarding, setGuarding] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Row | null>(null);
  // contract filters list every value present in this school (+ «لا يوجد» for empty)
  const ctVals = useQuery({
    queryKey: ["ct-vals", ctx.schoolId],
    queryFn: async () => {
      const { data } = await db
        .from("students")
        .select("contract_year, contract_status, contract_type")
        .eq("school_id", ctx.schoolId)
        .limit(5000);
      const opts = (k: string) => [
        { value: "__none", label: t("w28.2177") },
        ...[
          ...new Set(((data ?? []) as Row[]).map((r) => r[k]).filter((x) => x && x !== "لا يوجد")),
        ]
          .sort()
          .map((x) => ({ value: x as string, label: x as string })),
      ];
      return {
        year: opts("contract_year"),
        status: opts("contract_status"),
        type: opts("contract_type"),
      };
    },
  });
  const ctCan = useQuery({
    queryKey: ["ct-can", ctx.schoolId],
    queryFn: async () => {
      const { data } = await db.rpc("ct_can", { _school: ctx.schoolId });
      return !!data;
    },
  });

  const place = useMutation({
    mutationFn: async (v: Row) => {
      const sid = placing?.["id"];
      if (!sid || !v["section_id"] || !openYear) throw new Error(t("w28.2178"));
      const { data: cur } = await db
        .from("enrollments")
        .select("section_id, sections(name, grades(name))")
        .eq("student_id", sid)
        .eq("status", "active")
        .maybeSingle();
      if (cur) {
        if (cur["section_id"] === v["section_id"]) throw new Error(t("w28.2179"));
        if (
          !(await ask(t("w28.2180", { p0: placementLabel(cur as Row) }), {
            ok: t("w28.2181"),
          }))
        )
          throw new Error("__cancel");
      }
      const { error } = await db.rpc("student_place_year", {
        _student: sid,
        _section: v["section_id"],
        _year: openYear ?? "",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("w28.1163"));
      setPlacing(null);
      qc.invalidateQueries();
    },
    onError: (e) => {
      if ((e as Error).message !== "__cancel") toast.error(arabicError(e));
    },
  });

  return (
    <>
      <PageHeader title={t("w28.576")} desc={t("w28.2182")} />
      <CrudTable
        person={{ kind: "student" }}
        title={t("w28.1012")}
        table="students"
        schoolId={ctx.schoolId}
        canWrite={w}
        order="full_name"
        select="*, enrollments(status, sections(name, grades(name))), student_guardians(id)"
        searchKeys={["full_name", "display_name", "national_id"]}
        searchPlaceholder={t("w28.2183")}
        multiTags
        filters={[
          {
            key: "stage",
            label: t("w28.363"),
            multi: true,
            remote: { table: "stages", label: "name", order: "sort_order" },
            path: "enrollments.sections.grades.stage_id",
            inner: "enrollments,sections,grades",
            extra: { "enrollments.status": "active" },
          },
          {
            key: "grade",
            label: t("w28.376"),
            multi: true,
            cascade: { parent: "stage", column: "stage_id" },
            remote: { table: "grades", label: "name", order: "sort_order" },
            path: "enrollments.sections.grade_id",
            inner: "enrollments,sections",
            extra: { "enrollments.status": "active" },
          },
          {
            key: "section",
            label: t("w28.445"),
            multi: true,
            cascade: { parent: "grade", column: "grade_id" },
            remote: { table: "sections", label: "name" },
            path: "enrollments.section_id",
            inner: "enrollments",
            extra: { "enrollments.status": "active" },
          },
          { key: "status", label: t("w28.63"), options: STATUS },
          {
            key: "contract_type",
            label: t("w28.2184"),
            multi: true,
            options: ctVals.data?.type ?? [{ value: "__none", label: t("w28.2177") }],
          },
        ]}
        canCreate={false}
        onEdit={(r) => setEditingStudent(r)}
        toolbar={
          w || ctCan.data || placeCan.data ? (
            <>
              {placeCan.data && <PromotionButton schoolId={ctx.schoolId} />}
              {w && (
                <PeopleImport
                  kind="students"
                  schoolId={ctx.schoolId}
                  onSingle={() => setAdding(true)}
                />
              )}
              {ctCan.data && <ContractMatch schoolId={ctx.schoolId} />}
            </>
          ) : undefined
        }
        fields={[
          { key: "student_no", label: "رقم ركاز", hideInForm: true },
          { key: "full_name", label: t("w28.2036"), required: true },
          { key: "display_name", label: t("w28.2037") },
          { key: "national_id", label: t("w28.2185") },
          { key: "csmart_no", label: t("w28.2186") },
          { key: "birth_date", label: t("w28.1014"), type: "date" },
          {
            key: "gender",
            label: t("w28.1016"),
            type: "select",
            options: [
              { value: "male", label: t("w28.1018") },
              { value: "female", label: t("w28.1019") },
            ],
          },
          { key: "email", label: t("w28.2187"), type: "email" },
          {
            key: "status",
            label: t("w28.63"),
            type: "select",
            required: true,
            options: STATUS,
          },
        ]}
        defaults={{ status: "active" }}
        onCreated={w ? (r) => setGuarding(r) : undefined}
        onUpdated={(sid) => {
          void auto({ data: { studentId: sid } })
            .then((r) => {
              if (r.student && r.student.state !== "linked") toast.info(autoSummary(r));
            })
            .catch(() => undefined);
        }}
        columns={[
          {
            label: t("w28.361"),
            text: (r) => r["full_name"],
            render: (r) => (
              <div className="flex min-w-[13rem] items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {String(r["display_name"] || r["full_name"] || "؟")
                    .trim()
                    .charAt(0)}
                </span>
                <div className="min-w-0">
                  <span
                    className="block max-w-[16rem] truncate text-start font-semibold text-primary"
                    title={r["full_name"]}
                  >
                    {r["display_name"] || r["full_name"]}
                  </span>
                  {r["display_name"] && r["display_name"] !== r["full_name"] && (
                    <span
                      className="block max-w-[16rem] truncate text-xs text-muted-foreground"
                      title={r["full_name"]}
                    >
                      {r["full_name"]}
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          {
            label: "رقم ركاز",
            text: (r) => r["student_no"] ?? "",
            render: (r) => (
              <span className="font-mono font-semibold" dir="ltr">
                {r["student_no"] ?? "—"}
              </span>
            ),
          },
          {
            label: t("w28.2188"),
            text: (r) => r["national_id"] ?? "",
            render: (r) => (
              <div className="space-y-0.5 whitespace-nowrap text-xs" dir="ltr">
                <div className="font-medium text-foreground">{r["national_id"] ?? "—"}</div>
                <div className="text-muted-foreground">
                  {r["csmart_no"] ? `C‑Smart ${r["csmart_no"]}` : "C‑Smart —"}
                </div>
              </div>
            ),
          },
          {
            label: t("w28.1205"),
            exportOnly: true,
            text: (r) => r["csmart_no"] ?? "",
            render: () => null,
          },
          {
            label: t("w28.1655"),
            text: (r) => {
              const e = placement(r);
              return e ? `${e["sections"]?.grades?.name} / ${e["sections"]?.name}` : t("w28.509");
            },
            render: (r) => {
              const e = placement(r);
              return e ? (
                <div className="whitespace-nowrap text-xs">
                  <div className="font-medium">{e["sections"]?.grades?.name}</div>
                  <span className="mt-0.5 inline-block rounded-md bg-muted px-1.5 py-0.5">
                    {t("w28.600")} {e["sections"]?.name}
                  </span>
                </div>
              ) : (
                <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {t("w28.509")}
                </span>
              );
            },
          },
          {
            label: t("w28.41"),
            text: (r) => r["student_guardians"]?.length ?? 0,
            render: (r) => {
              const n = r["student_guardians"]?.length ?? 0;
              return (
                <span
                  className={`inline-flex min-w-7 justify-center rounded-full px-2 py-0.5 text-xs font-bold ${n ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}
                >
                  {n}
                </span>
              );
            },
          },
          {
            label: t("w28.63"),
            text: (r) => tw(studentPresence(r["status"])),
            render: (r) => (
              <span className="whitespace-nowrap rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                {tw(studentPresence(r["status"]))}
              </span>
            ),
          },
          {
            label: t("w28.2043"),
            text: (r) => {
              const m = studentReadiness(r).map(tw);
              return m.length ? t("w28.2044", { p0: m.join(tt("w28.443")) }) : t("w28.2045");
            },
            render: (r) => {
              const m = studentReadiness(r).map(tw);
              return m.length ? (
                <span className="text-xs text-destructive">
                  {t("w28.2046")} {m.join(t("w28.443"))}
                </span>
              ) : (
                <span className="flex items-center gap-1 whitespace-nowrap text-xs text-primary">
                  <BadgeCheck className="size-3.5" /> {t("w28.2045")}
                </span>
              );
            },
          },
          {
            label: t("w28.1003"),
            text: (r) => r["contract_year"] ?? t("w28.2177"),
            render: (r) => {
              const none = !r["contract_year"] && !r["contract_status"] && !r["contract_type"];
              if (none)
                return (
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {t("w28.2189")}
                  </span>
                );
              return (
                <div className="min-w-[8rem] space-y-0.5 text-xs">
                  <div
                    className={
                      r["contract_year"] === "يحتاج تحديث"
                        ? "font-medium text-destructive"
                        : "font-medium"
                    }
                  >
                    {r["contract_year"] ?? "—"}
                  </div>
                  <div className="text-muted-foreground">
                    {[r["contract_status"], r["contract_type"]].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>
              );
            },
          },
          {
            label: t("w28.2190"),
            exportOnly: true,
            text: (r) => r["contract_status"] ?? t("w28.2177"),
            render: () => null,
          },
          {
            label: t("w28.2191"),
            exportOnly: true,
            text: (r) => r["contract_type"] ?? t("w28.2177"),
            render: () => null,
          },
        ]}
        // the name opens the person card (CrudTable); the guardian/finance window has its own action so two windows never open at once
        extraActions={(r) => (
          <>
            <Button
              variant="ghost"
              size="icon"
              title={t("w28.2192")}
              aria-label={t("w28.2192")}
              onClick={() => {
                setPayMode(false);
                setViewing(r);
              }}
            >
              <Wallet className="size-4" />
            </Button>
            {w &&
              (r["enrollments"] as Row[] | undefined)?.some((x) => x["status"] === "active") && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={t("w28.2193")}
                  aria-label={t("w28.2193")}
                  onClick={() => setWithdrawing(r)}
                >
                  <UserMinus className="size-4" />
                </Button>
              )}
            {placeCan.data && (
              <Button
                variant="ghost"
                size="icon"
                title={t("w28.607")}
                aria-label={t("w28.607")}
                onClick={() => setPlacing(r)}
              >
                <MapPin className="size-4" />
              </Button>
            )}
            {placeCan.data &&
              (r["enrollments"] as Row[] | undefined)?.some((x) => x["status"] === "active") && (
                <Button
                  variant="ghost"
                  size="icon"
                  title="نقل داخلي"
                  aria-label="نقل داخلي"
                  onClick={() => setTransferring(r)}
                >
                  <ArrowLeftRight className="size-4" />
                </Button>
              )}
            {w && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  title={t("w28.2194")}
                  aria-label={t("w28.2194")}
                  onClick={() => setLinking(r)}
                >
                  <Users className="size-4" />
                </Button>
              </>
            )}
          </>
        )}
      />

      <Dialog open={!!placing} onOpenChange={(o) => !o && setPlacing(null)}>
        <DialogContent dir="rtl" className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {t("w28.607")} {placing?.["full_name"]}
            </DialogTitle>
          </DialogHeader>
          {placing && <PlacementHistory studentId={placing["id"]} />}
          {placing && !yearSections.isLoading && !yearSections.data?.length && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              لا توجد شُعب مهيّأة للعام المحدد
            </p>
          )}
          {placing && !!yearSections.data?.length && (
            <RecordForm
              key={openYear ?? ""}
              schoolId={ctx.schoolId}
              initial={{}}
              submitting={place.isPending}
              onSubmit={(v) => place.mutate(v)}
              fields={[
                {
                  key: "section_id",
                  label: t("w28.445"),
                  type: "select",
                  required: true,
                  options: yearSections.data,
                },
              ]}
            />
          )}
          <p className="text-xs text-muted-foreground">{t("w28.2195")}</p>
        </DialogContent>
      </Dialog>

      <Dialog open={!!withdrawing} onOpenChange={(o) => !o && setWithdrawing(null)}>
        <DialogContent dir="rtl" className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("w28.2193")}</DialogTitle>
          </DialogHeader>
          {withdrawing && (
            <WithdrawForm student={withdrawing} onDone={() => setWithdrawing(null)} />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!linking} onOpenChange={(o) => !o && setLinking(null)}>
        <DialogContent dir="rtl" className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {t("w28.2196")} {linking?.["full_name"]}
            </DialogTitle>
          </DialogHeader>
          {linking && (
            <StudentGuardianLinks
              schoolId={ctx.schoolId}
              studentId={linking["id"]}
              onLinked={() => {
                void auto({ data: { studentId: linking["id"] } })
                  .then((r) => toast.info(autoSummary(r)))
                  .catch(() => undefined);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!guarding} onOpenChange={(o) => !o && setGuarding(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {t("w28.1089")} {guarding?.["full_name"]}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{t("w28.2197")}</p>
          {guarding && (
            <GuardianQuickAdd
              key={guarding["id"]}
              studentId={guarding["id"]}
              studentName={guarding["full_name"]}
              onDone={() => setGuarding(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!viewing}
        onOpenChange={(o) => {
          if (!o) {
            setViewing(null);
            setPayMode(false);
          }
        }}
      >
        <DialogContent
          dir="rtl"
          className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
        >
          <DialogHeader className="border-b pb-4">
            <DialogTitle className="flex min-w-0 flex-wrap items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <UserRound className="size-5" />
              </span>
              <span className="min-w-0 break-words">{viewing?.["full_name"]}</span>
              {viewing &&
                placeCan.data &&
                (viewing["enrollments"] as Row[] | undefined)?.some(
                  (x) => x["status"] === "active",
                ) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ms-auto"
                    onClick={() => {
                      setTransferring(viewing);
                      setViewing(null);
                    }}
                  >
                    <ArrowLeftRight className="size-4" />
                    نقل داخلي
                  </Button>
                )}
            </DialogTitle>
          </DialogHeader>
          {viewing && (
            <Tabs defaultValue={payMode ? "finance" : "family"} dir="rtl">
              <TabsList className="grid h-auto w-full grid-cols-3 sm:w-fit">
                <TabsTrigger className="gap-2 py-2.5" value="family">
                  <Users className="size-4 shrink-0" />
                  {t("w28.2198")}
                </TabsTrigger>
                <TabsTrigger className="gap-2 py-2.5" value="finance">
                  <Wallet className="size-4 shrink-0" />
                  {t("w28.2199")}
                </TabsTrigger>
                <TabsTrigger className="gap-2 py-2.5" value="withdraw">
                  <LogOut className="size-4 shrink-0" />
                  {t("w28.2200")}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="family">
                <StudentLinks
                  studentId={viewing["id"]}
                  schoolId={ctx.schoolId}
                  canWrite={w}
                  email={viewing["email"]}
                  hasAccount={!!viewing["user_id"]}
                  role={ctx.role}
                />
              </TabsContent>
              <TabsContent value="finance">
                <StudentFinance
                  studentId={viewing["id"]}
                  initialYear={scope?.year?.id ?? ""}
                  startCollect={payMode}
                />
              </TabsContent>
              <TabsContent value="withdraw">
                <WithdrawalRecord student={viewing["id"]} />
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      {w && (
        <StudentEditDialog
          statuses={STATUS}
          student={editingStudent}
          onClose={() => setEditingStudent(null)}
          onSaved={(sid) => {
            void auto({ data: { studentId: sid } })
              .then((x) => {
                if (x.student && x.student.state !== "linked") toast.info(autoSummary(x));
              })
              .catch(() => undefined);
          }}
        />
      )}
      {w && (
        <StudentIntakeWizard
          schoolId={ctx.schoolId}
          open={adding}
          onClose={() => setAdding(false)}
        />
      )}
      {transferring && (
        <InternalTransferDialog student={transferring} onClose={() => setTransferring(null)} />
      )}
    </>
  );
}

const REL: Record<string, string> = {
  get father() {
    return t("w28.864");
  },
  get mother() {
    return t("w28.865");
  },
  get brother() {
    return t("w28.866");
  },
  get sister() {
    return t("w28.867");
  },
  get other() {
    return t("w28.291");
  },
};

function StudentLinks({
  studentId,
  schoolId,
  canWrite,
  email,
  hasAccount,
  role,
}: {
  studentId: string;
  schoolId: string;
  canWrite: boolean;
  email: string | null;
  hasAccount: boolean;
  role: Role;
}) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["sg", studentId],
    queryFn: async () => {
      const { data, error } = await db
        .from("student_guardians")
        .select("*, guardians(full_name, phone)")
        .eq("student_id", studentId);
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div className="space-y-6 pt-3">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Users className="size-4 text-primary" />
          {t("w28.41")}
        </h3>
        {!q.data?.length && <p className="text-sm text-muted-foreground">{t("w28.1203")}</p>}
        {q.data?.map((l) => (
          <div
            key={l["id"]}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-lg border bg-card p-4 text-sm"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <UserRound className="size-5" />
              </span>
              <div className="min-w-0 space-y-2">
                <div className="font-bold break-words">{l["guardians"]?.full_name}</div>
                <p className="text-xs text-muted-foreground">
                  {REL[l["relationship"]] ?? l["relationship"]}
                </p>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-md bg-muted px-2 py-1 text-xs">
                    {l["can_follow"] ? t("w28.440") : t("w28.2201")}
                  </span>
                  <span className="rounded-md bg-muted px-2 py-1 text-xs">
                    {l["can_pickup"] ? t("w28.2202") : t("w28.2203")}
                  </span>
                </div>
              </div>
            </div>
            {l["verified"] ? (
              <span className="flex shrink-0 items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs text-primary">
                <BadgeCheck className="size-4" /> {t("w28.2204")}
              </span>
            ) : canWrite ? (
              <Button
                size="sm"
                className="ms-auto"
                onClick={async () => {
                  const { error } = await supabase.rpc("verify_guardian_link", {
                    _id: l["id"],
                  });
                  if (error) toast.error(arabicError(error));
                  else {
                    toast.success(t("w28.2205"));
                    qc.invalidateQueries();
                  }
                }}
              >
                {t("w28.2206")}
              </Button>
            ) : (
              <span className="ms-auto text-xs text-muted-foreground">{t("w28.2207")}</span>
            )}
          </div>
        ))}
      </section>
      <section className="space-y-3 border-t pt-5">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck className="size-4 text-primary" />
          {t("w28.1045")}
        </h3>
        <AccountPanel kind="student" id={studentId} canWrite={role === "org_owner"} />
        {canWrite && email && !hasAccount && role === "org_owner" && (
          <AccountButton
            role={role}
            kind="student"
            recordId={studentId}
            email={email}
            schoolId={schoolId}
            label={t("w28.2208")}
          />
        )}
      </section>
    </div>
  );
}
