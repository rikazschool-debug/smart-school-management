import type React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { selectCls } from "@/components/ui/native-select";
import { MyLetters } from "@/components/hr/letters";
import { MyLeave } from "@/components/hr/leave";
import { MyAttendance } from "@/components/hr/attendance";
import { MyAssets } from "@/components/hr/assets";
import { MyMoney } from "@/components/hr/money";
import { MyHousing, MyInsurance, MyPerformance } from "@/components/hr/p8-self";
import { AddressCard, MyPermissions } from "@/components/hr/p10";
import {
  DocDetailPanel,
  DocStatus,
  DocUploadForm,
  type DocRow,
  type DocType,
} from "@/components/hr/documents";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ask, askText } from "@/components/confirm";
import { VersionCard } from "@/components/hr/version-card";
import { C_STATUS, type CDetail, type CVersion } from "@/components/hr/contracts-shared";
import { EmptyState, ErrorState, LoadingState, PageHeader, Section } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { GENDER, STATUS, rpc, type HrAssign, type HrEmp } from "@/components/hr/shared";
import { tr, useTr } from "@/i18n/ws18";

export const Route = createFileRoute("/_authenticated/app/my-employment")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } =>
    typeof s["tab"] === "string" ? { tab: s["tab"] as string } : {},
  head: () => ({
    meta: [
      { title: "خدماتي الوظيفية — ركاز" },
      {
        name: "description",
        content: "بياناتك الوظيفية وعقودك ومستنداتك داخل حسابك.",
      },
      { property: "og:title", content: "خدماتي الوظيفية — ركاز" },
      {
        property: "og:description",
        content: "بياناتك الوظيفية وعقودك ومستنداتك.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Mine =
  | { employee: HrEmp; assignments: HrAssign[]; pending?: undefined }
  | { pending: true; employee?: undefined; assignments?: undefined }
  | null;
type TeamRow = {
  id: string;
  employee_no: string;
  full_name: string;
  job_title: string | null;
  school: string;
  status: string;
};

const tabs = () =>
  [
    ["me", tr("emp.11")],
    ["contracts", tr("emp.12")],
    ["docs", tr("emp.13")],
    ["letters", tr("emp.14")],
    ["leave", tr("emp.15")],
    ["permissions", tr("emp.16")],
    ["attendance", tr("emp.17")],
    ["money", tr("emp.18")],
    ["performance", tr("emp.19")],
    ["insurance", tr("emp.20")],
    ["housing", tr("emp.21")],
  ] as const;

function Page() {
  const tr = useTr();
  const { active } = useSession();
  const tab = Route.useSearch().tab ?? "me";
  const org = active?.orgId ?? null;
  const mine = useQuery({
    queryKey: ["hr-mine-page", org],
    enabled: !!org,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: () => rpc<Mine>("hr_my_employment", { _org: org }),
  });
  const team = useQuery({
    queryKey: ["hr-team", org],
    enabled: !!org,
    queryFn: () => rpc<TeamRow[]>("hr_team", { _org: org }),
  });
  if (!active) return null;
  return (
    <>
      <PageHeader title={tr("emp.22")} desc={tr("emp.23")} />
      {mine.isLoading ? (
        <LoadingState />
      ) : mine.error ? (
        <ErrorState message={arabicError(mine.error)} />
      ) : !mine.data ? (
        <EmptyState title={tr("emp.24")} hint={tr("emp.25")} />
      ) : mine.data.pending ? (
        <EmptyState title={tr("emp.26")} hint={tr("emp.27")} />
      ) : (
        <>
          <nav aria-label={tr("emp.28")} className="mb-4 flex flex-wrap gap-2 text-sm">
            {tabs().map(([k, l]) => (
              <Link
                key={k}
                to="/app/my-employment"
                search={k === "me" ? {} : { tab: k }}
                className={
                  "rounded-lg px-3 py-1.5 " +
                  (tab === k
                    ? "bg-primary text-primary-foreground"
                    : "border bg-card hover:border-primary")
                }
                aria-current={tab === k ? "page" : undefined}
              >
                {l}
              </Link>
            ))}
          </nav>
          {tab === "me" && <MyFile d={mine.data as { employee: HrEmp; assignments: HrAssign[] }} />}
          {tab === "contracts" && <MyContracts org={org!} empty />}
          {tab === "docs" && <MyDocuments org={org!} />}
          {tab === "letters" && <MyLetters org={org!} />}
          {tab === "leave" && <MyLeave org={org!} />}
          {tab === "permissions" && <MyPermissions org={org!} />}
          {tab === "attendance" && <MyAttendance org={org!} />}
          {tab === "me" && <MyAssets org={org!} />}
          {tab === "money" && <MyMoney org={org!} />}
          {tab === "performance" && <MyPerformance org={org!} />}
          {tab === "insurance" && <MyInsurance org={org!} />}
          {tab === "housing" && <MyHousing org={org!} />}
        </>
      )}
      {(team.data?.length ?? 0) > 0 && (
        <Section
          title={tr("emp.29")}
          desc={tr("emp.30")}
          className="mt-6"
          action={
            <Link
              to="/app/team-leave"
              className="rounded-lg border bg-card px-3 py-1.5 text-sm hover:border-primary"
            >
              {tr("emp.1")}
            </Link>
          }
        >
          <ul className="grid gap-2 md:grid-cols-2">
            {team.data!.map((t) => (
              <li key={t.id + t.school} className="rounded-xl border bg-card p-3 text-sm">
                <span className="block font-semibold">{t.full_name}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi dir="ltr">{t.employee_no}</bdi> · {t.job_title ?? "—"} · {t.school} ·{" "}
                  {STATUS[t.status]}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

type MyDocs = {
  employee: boolean;
  employee_id?: string;
  documents?: DocRow[];
  missing?: {
    type_id: string;
    type: string;
    employee_upload: boolean;
    needs_number: boolean;
    needs_expiry: boolean;
  }[];
  types?: DocType[];
};
function MyDocuments({ org }: { org: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-my-docs", org],
    queryFn: () => rpc<MyDocs>("hr_my_documents", { _org: org }),
  });
  const [open, setOpen] = useState<string | null>(null);
  const [up, setUp] = useState<{
    id: string;
    name: string;
    needs_number: boolean;
    needs_expiry: boolean;
  } | null>(null);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.employee) return <EmptyState title={tr("emp.31")} />;
  const done = () => {
    setUp(null);
    qc.invalidateQueries({ queryKey: ["hr-my-docs"] });
  };
  return (
    <div className="space-y-5">
      {up && (
        <DocUploadForm
          org={org}
          type={up}
          employeeId={d.employee_id!}
          onDone={done}
          onCancel={() => setUp(null)}
        />
      )}
      {(d.missing?.length ?? 0) > 0 && (
        <Section title={tr("emp.32")} desc={tr("emp.33")}>
          <ul className="grid gap-2 md:grid-cols-2">
            {d.missing!.map((m) => (
              <li
                key={m.type_id}
                className="flex items-center gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm"
              >
                <span className="flex-1 font-semibold">{m.type}</span>
                {m.employee_upload ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      setUp({
                        id: m.type_id,
                        name: m.type,
                        needs_number: m.needs_number,
                        needs_expiry: m.needs_expiry,
                      })
                    }
                  >
                    {tr("emp.2")}
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">{tr("emp.3")}</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section
        title={tr("emp.13")}
        desc={tr("emp.34")}
        action={
          (d.types?.length ?? 0) > 0 ? (
            <select
              aria-label={tr("emp.35")}
              className={selectCls("w-44")}
              value=""
              onChange={(e) => {
                const t = d.types!.find((x) => x.id === e.target.value);
                if (t) setUp(t);
              }}
            >
              <option value="">{tr("emp.4")}</option>
              {d.types!.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        {!d.documents!.length ? (
          <EmptyState title={tr("emp.36")} />
        ) : (
          <ul className="space-y-2">
            {d.documents!.map((x) => (
              <li key={x.id!} className="rounded-xl border bg-card p-3 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="flex-1">{x.type}</b>
                  <DocStatus s={x.status} />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpen(open === x.id ? null : x.id)}
                  >
                    {open === x.id ? tr("emp.37") : tr("emp.38")}
                  </Button>
                </span>
                {x.latest?.status === "rejected" && x.latest.review_reason && (
                  <span className="mt-1 block text-xs text-destructive">
                    {tr("emp.5", { review_reason: x.latest.review_reason })}
                  </span>
                )}
                {x.current?.expires_on && (
                  <span className="block text-xs text-muted-foreground">
                    {tr("emp.6")} <bdi dir="ltr">{x.current.expires_on}</bdi>
                  </span>
                )}
                {open === x.id && (
                  <div className="mt-2">
                    <DocDetailPanel id={x.id!} org={org} onClose={() => setOpen(null)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function MyContracts({ org, empty }: { org: string; empty?: boolean }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-my-contracts", org],
    queryFn: () => rpc<CDetail[]>("hr_my_contracts", { _org: org }),
  });
  const ack = useMutation({
    mutationFn: (a: {
      id: string;
      version: number;
      decision: "accept" | "reject";
      reason: string | null;
    }) =>
      rpc("hr_contract_ack", {
        _id: a.id,
        _version: a.version,
        _decision: a.decision,
        _reason: a.reason,
        _paper: false,
      }),
    onSuccess: () => {
      toast.success(tr("emp.39"));
      qc.invalidateQueries({ queryKey: ["hr-my-contracts"] });
    },
    onError: (e) => {
      toast.error(arabicError(e));
      qc.invalidateQueries({ queryKey: ["hr-my-contracts"] });
    },
  });
  const decide = async (id: string, v: CVersion, decision: "accept" | "reject") => {
    if (decision === "accept") {
      if (await ask(tr("emp.40", { version: v.version }), { ok: tr("emp.9") }))
        ack.mutate({ id, version: v.version, decision, reason: null });
    } else {
      const r = await askText(tr("emp.41"), {
        required: true,
        ok: tr("emp.10"),
      });
      if (r) ack.mutate({ id, version: v.version, decision, reason: r });
    }
  };
  if (q.isLoading) return <LoadingState rows={1} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return empty ? <EmptyState title={tr("emp.42")} /> : null;
  return (
    <Section title={tr("emp.43")} desc={tr("emp.44")} className="mt-6">
      <ul className="space-y-3">
        {q.data!.map((d) => {
          const pending = d.versions.find((v) => v.status === "issued");
          return (
            <li key={d.contract.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
              <p className="font-semibold">
                {tr("emp.7")} <bdi dir="ltr">{d.contract.contract_no}</bdi> · {d.contract.school} ·{" "}
                {C_STATUS[d.contract.status]}
              </p>
              {pending && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-warning/10 p-2">
                  <span className="flex-1">{tr("emp.8", { version: pending.version })}</span>
                  <Button
                    size="sm"
                    disabled={ack.isPending}
                    onClick={() => decide(d.contract.id, pending, "accept")}
                  >
                    {tr("emp.9")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ack.isPending}
                    onClick={() => decide(d.contract.id, pending, "reject")}
                  >
                    {tr("emp.10")}
                  </Button>
                </div>
              )}
              <ul className="space-y-2">
                {d.versions.map((v) => (
                  <VersionCard key={v.id} v={v} current={v.version === d.contract.in_force} />
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function MyFile({ d }: { d: { employee: HrEmp; assignments: HrAssign[] } }) {
  const tr = useTr();
  const e = d.employee;
  const row = (k: string, v: React.ReactNode) => (
    <div className="rounded-lg bg-secondary/40 p-3">
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="font-medium">{v || "—"}</dd>
    </div>
  );
  return (
    <div className="space-y-5">
      <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {row(tr("emp.45"), e.full_name)}
        {row(tr("emp.46"), <bdi dir="ltr">{e.employee_no}</bdi>)}
        {row(tr("emp.47"), e.job_title)}
        {row(tr("emp.48"), STATUS[e.status])}
        {row(tr("emp.49"), e.hire_date)}
        {row(tr("emp.50"), e.phone && <bdi dir="ltr">{e.phone}</bdi>)}
        {row(tr("emp.51"), e.email && <bdi dir="ltr">{e.email}</bdi>)}
        {row(tr("emp.52"), e.gender ? GENDER[e.gender] : null)}
        {row(tr("emp.53"), e.national_id && <bdi dir="ltr">{e.national_id}</bdi>)}
        {row(tr("emp.54"), e.nationality)}
        {row(tr("emp.55"), e.birth_date)}
      </dl>
      <AddressCard emp={e.id} />
      <Section title={tr("emp.56")}>
        <ul className="space-y-2">
          {d.assignments.map((a) => (
            <li
              key={a.id}
              className={"rounded-lg border bg-card p-3 text-sm " + (a.active ? "" : "opacity-70")}
            >
              <span className="block font-semibold">
                {a.school}
                {!a.active && tr("emp.57")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {[a.job_title, a.department, a.manager && tr("emp.58", { manager: a.manager })]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <span className="block text-xs text-muted-foreground">
                <bdi dir="ltr">{a.start_date}</bdi> {tr("w18.arrow")}{" "}
                {a.end_date ? <bdi dir="ltr">{a.end_date}</bdi> : tr("emp.59")}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
