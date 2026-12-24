import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { fmt } from "@/components/procurement/shared";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { C_STATUS, MOVE, day, sar, type PcMe, type Row } from "@/components/procurement/shared";
import {
  DateRange,
  Field,
  Pager,
  Panel,
  TD,
  TDN,
  TH,
  THEAD,
  THN,
  TR,
} from "@/components/procurement/ui";
import { useT, tr, tl } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

type Kind = "purchases" | "person" | "person_moves" | "settlements";
const KINDS: Record<Kind, string> = lazyI18n(() => ({
  purchases: tr("ws22.pc.reports.1"),
  person: tr("ws22.pc.reports.2"),
  person_moves: tr("ws22.pc.reports.3"),
  settlements: tr("ws22.pc.reports.4"),
}));
const GROUPS: Record<string, string> = lazyI18n(() => ({
  supplier: tr("ws22.pc.expensegrid.16"),
  category: tr("ws22.mt.requests.23"),
  school: tr("ws22.mt.requests.22"),
  month: tr("ws22.pc.reports.5"),
}));
const n = (v: unknown) => Number(v ?? 0);

function columns(kind: Kind, group: string): { h: string[]; row: (r: Row) => (string | number)[] } {
  if (kind === "purchases")
    return {
      h: [
        GROUPS[group]!,
        tr("ws22.pc.reports.6"),
        tr("ws22.pc.reports.7"),
        tr("ws22.pc.expense.5"),
        tr("ws22.pc.expensegrid.19"),
        tr("ws22.pc.branchoverview.10"),
      ],
      row: (r) => [r.name, r.count, r.tax_count, n(r.net), n(r.vat), n(r.total)],
    };
  if (kind === "person")
    return {
      h: [
        tr("ws22.pc.reports.8"),
        tr("ws22.pc.custody.82"),
        tr("ws22.pc.reports.9"),
        tr("ws22.mt.opshome.7"),
        tr("ws22.pc.reports.10"),
        tr("ws22.pc.reports.11"),
        tr("ws22.pc.reports.12"),
        tr("ws22.pc.custody.4"),
        tr("ws22.pc.reports.13"),
        tr("ws22.pc.reports.14"),
        tr("ws22.pc.custody.17"),
        tr("ws22.pc.custody.18"),
      ],
      row: (r) => [
        r.name,
        r.count,
        r.open,
        r.overdue,
        n(r.disbursed),
        n(r.carried),
        n(r.spent),
        n(r.refunds),
        n(r.returned),
        n(r.adjusted),
        n(r.pending),
        n(r.book),
      ],
    };
  if (kind === "person_moves")
    return {
      h: [
        tr("ws22.mt.requests.29"),
        tr("ws22.pc.expensegrid.12"),
        tr("ws22.pc.custody.80"),
        tr("ws22.mt.requests.20"),
        tr("ws22.pc.custody.81"),
        tr("ws22.pc.archive.3"),
        tr("ws22.pc.reports.15"),
      ],
      row: (r) => [
        fmt(r.at),
        r.custody,
        MOVE[r.kind] ?? r.kind,
        r.ref,
        r.note ?? "",
        n(r.amount),
        n(r.running),
      ],
    };
  return {
    h: [
      tr("ws22.pc.expensegrid.12"),
      tr("ws22.pc.archive.2"),
      tr("ws22.mt.requests.22"),
      tr("ws22.mt.requests.26"),
      tr("ws22.pc.reports.10"),
      tr("ws22.pc.reports.12"),
      tr("ws22.pc.custody.4"),
      tr("ws22.pc.reports.13"),
      tr("ws22.pc.reports.11"),
      tr("ws22.pc.reports.14"),
      tr("ws22.pc.custody.17"),
      tr("ws22.pc.reports.16"),
      tr("ws22.pc.archive.4"),
    ],
    row: (r) => [
      r.ref,
      r.holder,
      r.school,
      C_STATUS[r.status] ?? r.status,
      n(r.disbursed),
      n(r.spent),
      n(r.refunds),
      n(r.returned),
      n(r.carried),
      n(r.adjusted),
      n(r.pending),
      n(r.book),
      r.closed_at ? day(r.closed_at) : "—",
    ],
  };
}
const money = (h: string) =>
  ![
    tr("ws22.pc.reports.6"),
    tr("ws22.pc.reports.7"),
    tr("ws22.pc.custody.82"),
    tr("ws22.pc.reports.9"),
    tr("ws22.mt.opshome.7"),
  ].includes(h);

export function ReportsPanel({ orgId, me, orgName }: { orgId: string; me: PcMe; orgName: string }) {
  const t = useT();
  const [kind, setKind] = useState<Kind>("purchases");
  const [group, setGroup] = useState("supplier");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [school, setSchool] = useState("");
  const [holder, setHolder] = useState("");
  const [page, setPage] = useState(0);
  const d = {
    from: from || null,
    to: to || null,
    school: school || null,
    holder: holder || null,
    group,
  };
  const holders = useQuery({
    queryKey: ["pc-report", orgId, "holders"],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_report", {
        _org: orgId,
        _kind: "person",
        _d: {},
        _limit: 200,
        _offset: 0,
      });
      if (error) throw error;
      return data.rows as Row[];
    },
  });
  const ready = kind !== "person_moves" || !!holder;
  const q = useQuery({
    enabled: ready,
    queryKey: ["pc-report", orgId, kind, d, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_report", {
        _org: orgId,
        _kind: kind,
        _d: d,
        _limit: 50,
        _offset: page * 50,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  const cols = columns(kind, group);
  async function exp(type: "xlsx" | "pdf" | "print") {
    const { data, error } = await db.rpc("pc_report", {
      _org: orgId,
      _kind: kind,
      _d: d,
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const sch = me.schools.find((s) => s.id === school)?.name;
    const meta = {
      title: t("ws22.pc.reports.17", {
        kind: KINDS[kind],
        name: kind === "person_moves" ? ` — ${data.name}` : "",
      }),
      school: orgName,
      filters: [
        kind === "purchases" ? t("ws22.pc.reports.18", { group: GROUPS[group] ?? "" }) : "",
        from && t("ws22.mt.requests.11", { from }),
        to && t("ws22.mt.requests.12", { to }),
        sch ? t("ws22.pc.reports.19", { sch }) : "",
      ].filter(Boolean) as string[],
      note: data.sums
        ? Object.entries(data.sums as Record<string, unknown>)
            .map(
              ([k, v]) =>
                `${({ net: t("ws22.pc.expense.5"), vat: t("ws22.pc.expensegrid.19"), total: t("ws22.pc.branchoverview.10"), count: t("ws22.pc.reports.20"), disbursed: t("ws22.pc.custody.16"), spent: t("ws22.pc.reports.12"), pending: t("ws22.pc.custody.17"), book: t("ws22.pc.custody.18"), returned: t("ws22.pc.reports.13"), in: t("ws22.pc.reports.21"), out: t("ws22.pc.reports.22") } as Record<string, string>)[k] ?? k}: ${k === "count" ? v : sar(v)}`,
            )
            .join(" · ")
        : undefined,
    };
    if (type === "xlsx") exportXlsx(meta, cols.h, (data.rows as Row[]).map(cols.row));
    else if (type === "pdf") await exportPdf(meta, cols.h, (data.rows as Row[]).map(cols.row));
    else {
      const out = (data.rows as Row[]).map(cols.row);
      if (!out.length) {
        toast.error(t("ws22.pc.exportbuttons.1"));
        return;
      }
      try {
        printReport(meta, cols.h, out);
      } catch (e) {
        toast.error(arabicError(e));
      }
    }
  }
  return (
    <Panel
      title={t("ws22.pc.reports.23")}
      actions={
        me.caps.export && ready ? (
          <>
            <Button size="sm" variant="outline" onClick={() => void exp("xlsx")}>
              <Download className="size-4" />
              Excel
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exp("pdf")}>
              <FileText className="size-4" />
              PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exp("print")}>
              <Printer className="size-4" />
              {tl("طباعة")}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-muted/60 p-1">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setPage(0);
              }}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${kind === k ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {KINDS[k]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          {kind === "purchases" && (
            <Field label={t("ws22.pc.reports.24")}>
              <select
                className={selectCls("w-32", true)}
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value);
                  setPage(0);
                }}
              >
                {Object.entries(GROUPS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t("ws22.pc.reports.25", { p: v })}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {(kind === "person_moves" || kind === "settlements" || kind === "purchases") &&
            (holders.data?.length ?? 0) > 0 && (
              <Field label={t("ws22.pc.reports.8")}>
                <select
                  className={selectCls("w-44", true)}
                  value={holder}
                  onChange={(e) => {
                    setHolder(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">
                    {kind === "person_moves" ? t("ws22.pc.reports.26") : t("ws22.pc.reports.27")}
                  </option>
                  {holders.data!.map((h) => (
                    <option key={h.holder_id} value={h.holder_id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          {me.schools.length > 1 && (
            <Field label={t("ws22.mt.requests.22")}>
              <select
                className={selectCls("w-36", true)}
                value={school}
                onChange={(e) => {
                  setSchool(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">{t("ws22.mt.requests.33")}</option>
                {me.schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <DateRange
            from={from}
            to={to}
            setFrom={(v) => {
              setFrom(v);
              setPage(0);
            }}
            setTo={(v) => {
              setTo(v);
              setPage(0);
            }}
          />
        </div>
        {!ready ? (
          <p className="text-sm text-muted-foreground">{t("ws22.pc.reports.28")}</p>
        ) : q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={arabicError(q.error)} />
        ) : !q.data?.rows.length ? (
          <EmptyState title={t("ws22.pc.reports.29")} />
        ) : (
          <>
            {q.data.sums && (
              <p className="text-sm text-muted-foreground">
                {kind === "purchases" ? (
                  <>
                    {t("ws22.pc.reports.20")} {q.data.sums.count} {t("ws22.pc.reports.30")}{" "}
                    {sar(q.data.sums.net)} {t("ws22.pc.expensegrid.31")} {sar(q.data.sums.vat)} ·{" "}
                    <b className="text-foreground">
                      {t("ws22.pc.expense.39", {
                        total: sar(q.data.sums.total),
                      })}
                    </b>
                  </>
                ) : kind === "person_moves" ? (
                  <>
                    {t("ws22.pc.reports.31", {
                      in: sar(q.data.sums.in),
                      out: sar(q.data.sums.out),
                      net: sar(q.data.sums.net),
                    })}
                  </>
                ) : (
                  <>
                    {t("ws22.pc.reports.32", {
                      disbursed: sar(q.data.sums.disbursed),
                      spent: sar(q.data.sums.spent),
                      pending: sar(q.data.sums.pending),
                      book: sar(q.data.sums.book),
                    })}
                  </>
                )}
              </p>
            )}
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className={THEAD}>
                  <tr>
                    {cols.h.map((h, j) => (
                      <th
                        key={h}
                        className={
                          typeof cols.row((q.data.rows as Row[])[0])[j] === "number" ? THN : TH
                        }
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(q.data.rows as Row[]).map((r, i) => (
                    <tr key={i} className={TR}>
                      {cols.row(r).map((v, j) => (
                        <td key={j} className={typeof v === "number" ? TDN : TD}>
                          {typeof v === "number" && money(cols.h[j]!) ? sar(v) : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} total={q.data.total} size={50} setPage={setPage} />
          </>
        )}
      </div>
    </Panel>
  );
}
