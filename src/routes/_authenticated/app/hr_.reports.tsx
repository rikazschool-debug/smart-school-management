import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { HrPageTop } from "@/components/hr/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Download, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, LoadingState, PageHeader, Section } from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { exportPdf, exportXlsx } from "@/lib/export";
import { rpc, useHrMe } from "@/components/hr/shared";
import { Pill } from "@/components/hr/money";
import { fmtNumber, useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/hr_/reports")({
  head: () => ({
    meta: [
      { title: "تقارير الموارد البشرية — ركاز" },
      {
        name: "description",
        content:
          "كتالوج تقارير الموارد البشرية الموحد: الفلاتر نفسها للعرض والطباعة والتصدير، والنطاق والحقول الحساسة من الخادم.",
      },
      { property: "og:title", content: "تقارير الموارد البشرية — ركاز" },
      {
        property: "og:description",
        content: "كتالوج تقارير الموارد البشرية في ركاز.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Cat = {
  key: string;
  title: string;
  sec: string;
  ext?: string;
  source: string;
  filters: string[];
  rule?: string;
  unavailable?: string;
  status: "ready" | "ext_off" | "unavailable";
  can_export: boolean;
  can_print: boolean;
};
type Rep = {
  key: string;
  title: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
  count: number;
  totals: Record<string, number | string>;
  note: string | null;
};
const ST: Record<string, string> = Object.fromEntries(
  [
    "active",
    "suspended",
    "ended",
    "approved",
    "pending",
    "rejected",
    "cancelled",
    "draft",
    "open",
    "closed",
    "included",
    "excluded",
    "pending_link",
    "paid",
    "earning",
    "deduction",
    "employee",
    "dependent",
    "male",
    "female",
    "moved",
    "vacated",
    "returned",
    "lost",
    "damaged",
    "transferred",
  ].map((k) => [k, "hr.rep.st." + k]),
);
const TOT: Record<string, string> = Object.fromEntries(
  [
    "count",
    "gross",
    "deductions",
    "net",
    "earning",
    "deduction",
    "hours",
    "days",
    "amount",
    "paid",
    "remaining",
    "capacity",
    "occupied",
    "run_status",
    "version",
    "payment",
    "excluded",
  ].map((k) => [k, "hr.rep.tot." + k]),
);
type TT = (key: string, params?: Record<string, string | number>) => string;
const cell = (t: TT, v: string | number | boolean | null) =>
  v === null || v === undefined
    ? ""
    : typeof v === "boolean"
      ? v
        ? t("hr.c.yes")
        : t("hr.c.no")
      : typeof v === "number"
        ? v
        : t(ST[v] ?? v);

function Page() {
  const t = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const me = useHrMe(org);
  const cat = useQuery({
    queryKey: ["hr-rep-cat", org],
    enabled: !!org,
    queryFn: () => rpc<Cat[]>("hr_report_catalog", { _org: org }),
  });
  const [key, setKey] = useState<string | null>(null);
  if (!active) return null;
  const list = cat.data ?? [];
  return (
    <>
      <HrPageTop title={t("hr.rep.title")} desc={t("hr.rep.desc")} />
      {me.data && !me.data.enabled ? (
        <SectionLocked />
      ) : cat.isLoading ? (
        <LoadingState />
      ) : cat.error ? (
        <ErrorState message={arabicError(cat.error)} onRetry={() => cat.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState title={t("hr.rep.emptyTitle")} hint={t("hr.rep.emptyHint")} />
      ) : (
        <div className="space-y-4">
          <ul
            className="grid gap-2 md:grid-cols-2 xl:grid-cols-3"
            aria-label={t("hr.rep.catalogAria")}
          >
            {list.map((c) => (
              <li
                key={c.key}
                className={
                  "rounded-xl border bg-card p-3 text-sm " + (key === c.key ? "border-primary" : "")
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={c.status !== "ready"}
                    aria-expanded={key === c.key}
                    className="flex-1 text-start font-bold disabled:cursor-not-allowed disabled:opacity-70"
                    onClick={() => setKey(key === c.key ? null : c.key)}
                  >
                    <bdi dir="ltr" className="text-xs text-muted-foreground">
                      {c.key}
                    </bdi>{" "}
                    {c.title}
                  </button>
                  <Pill tone={c.status === "ready" ? "ok" : "muted"}>
                    {c.status === "ready"
                      ? t("hr.rep.ready")
                      : c.status === "ext_off"
                        ? t("hr.rep.extOff")
                        : t("hr.rep.unavailable")}
                  </Pill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.unavailable ?? `${c.source}${c.rule ? ` · ${c.rule}` : ""}`}
                </p>
              </li>
            ))}
          </ul>
          {key && (
            <Runner
              org={org!}
              c={list.find((x) => x.key === key)!}
              school={me.data?.schools ?? []}
            />
          )}
        </div>
      )}
    </>
  );
}

function Runner({
  org,
  c,
  school,
}: {
  org: string;
  c: Cat;
  school: { id: string; name: string }[];
}) {
  const t = useT();
  const [f, setF] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["hr-rep", org, c.key, applied],
    queryFn: () =>
      rpc<Rep>("hr_report", {
        _org: org,
        _key: c.key,
        _f: applied,
        _mode: "view",
      }),
  });
  const out = useMutation({
    mutationFn: async (kind: "export" | "pdf" | "print") => {
      // the server re-checks the permission, re-applies the same filters and logs the action
      const r = await rpc<Rep>("hr_report", {
        _org: org,
        _key: c.key,
        _f: applied,
        _mode: kind === "print" ? "print" : "export",
      });
      const filters = Object.entries(applied)
        .filter(([, v]) => v)
        .map(
          ([k, v]) =>
            `${t("hr.rep.f." + k)}: ${k === "school" ? (school.find((s) => s.id === v)?.name ?? v) : t(ST[v] ?? v)}`,
        );
      const meta = {
        title: `${c.key} — ${r.title}`,
        filters,
        note: [r.note, totalsLine(t, r)].filter(Boolean).join(" · "),
      };
      const rows = r.rows.map((x) => x.map((v) => cell(t, v)));
      if (kind === "export") exportXlsx(meta, r.columns, rows);
      else await exportPdf(meta, r.columns, rows);
      return kind;
    },
    onSuccess: (k) =>
      toast.success(
        k === "export"
          ? t("hr.rep.exported")
          : k === "print"
            ? t("hr.rep.printReady")
            : t("hr.rep.pdfDone"),
      ),
    onError: (e) => toast.error(arabicError(e)),
  });
  const has = (k: string) => c.filters.includes(k);
  const r = q.data;
  return (
    <Section title={`${c.key} — ${c.title}`} desc={c.rule ?? ""}>
      {c.filters.length > 0 && (
        <form
          aria-label={t("hr.rep.filtersAria")}
          className="mb-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied({ ...f });
          }}
        >
          {has("school") && school.length > 0 && (
            <div>
              <Label htmlFor="r-s">{t("hr.rep.f.school")}</Label>
              <select
                id="r-s"
                className={selectCls("w-44")}
                value={f["school"] ?? ""}
                onChange={(e) => setF({ ...f, school: e.target.value })}
              >
                <option value="">{t("hr.rep.allSchools")}</option>
                {school.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {has("status") && (
            <div>
              <Label htmlFor="r-st">{t("hr.rep.f.status")}</Label>
              <Input
                id="r-st"
                className="w-36"
                placeholder={t("hr.rep.statusPh")}
                dir="ltr"
                value={f["status"] ?? ""}
                onChange={(e) => setF({ ...f, status: e.target.value })}
              />
            </div>
          )}
          {has("from") && (
            <div>
              <Label htmlFor="r-f">{t("hr.rep.f.from")}</Label>
              <Input
                id="r-f"
                type="date"
                value={f["from"] ?? ""}
                onChange={(e) => setF({ ...f, from: e.target.value })}
              />
            </div>
          )}
          {has("to") && (
            <div>
              <Label htmlFor="r-t">{t("hr.rep.f.to")}</Label>
              <Input
                id="r-t"
                type="date"
                value={f["to"] ?? ""}
                onChange={(e) => setF({ ...f, to: e.target.value })}
              />
            </div>
          )}
          {has("month") && (
            <div>
              <Label htmlFor="r-m">{t("hr.rep.f.month")}</Label>
              <Input
                id="r-m"
                type="month"
                value={(f["month"] ?? "").slice(0, 7)}
                onChange={(e) =>
                  setF({
                    ...f,
                    month: e.target.value ? `${e.target.value}-01` : "",
                  })
                }
              />
            </div>
          )}
          <Button type="submit">{t("hr.c.apply")}</Button>
        </form>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="flex-1">
          {r
            ? t("hr.rep.records", { n: r.count }) +
              (totalsLine(t, r) ? ` · ${totalsLine(t, r)}` : "")
            : ""}
        </span>
        {c.can_print && (
          <Button
            size="sm"
            variant="outline"
            disabled={!r?.count || out.isPending}
            onClick={() => out.mutate("print")}
          >
            <Printer className="size-4" />
            {t("hr.c.print")}
          </Button>
        )}
        {c.can_export && (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!r?.count || out.isPending}
              onClick={() => out.mutate("export")}
            >
              <Download className="size-4" />
              Excel
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!r?.count || out.isPending}
              onClick={() => out.mutate("pdf")}
            >
              <FileText className="size-4" />
              PDF
            </Button>
          </>
        )}
      </div>
      {r?.note && <p className="mb-2 rounded bg-secondary/40 p-2 text-xs">{r.note}</p>}
      {q.isLoading ? (
        <LoadingState rows={3} />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !r || r.count === 0 ? (
        <EmptyState title={t("hr.rep.emptyResult")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-secondary/50">
              <tr>
                {r.columns.map((h) => (
                  <th key={h} className="p-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.slice(0, 500).map((row, i) => (
                <tr key={i} className="border-t">
                  {row.map((v, j) => (
                    <td key={j} className="p-2">
                      {String(cell(t, v))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {r.count > 500 && (
            <p className="p-2 text-xs text-muted-foreground">{t("hr.rep.first500")}</p>
          )}
        </div>
      )}
    </Section>
  );
}

function totalsLine(t: TT, r: Rep) {
  return Object.entries(r.totals ?? {})
    .map(
      ([k, v]) =>
        `${t(TOT[k] ?? k)}: ${typeof v === "number" ? fmtNumber(v) : t(ST[String(v)] ?? String(v))}`,
    )
    .join(" · ");
}
