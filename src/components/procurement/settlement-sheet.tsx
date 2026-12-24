import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Download, FileText } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { askText, ask } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { Pill } from "@/components/admin/shared";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx } from "@/lib/export";
import { E_STATUS, TONE, day, sar, type PcMe, type Row } from "@/components/procurement/shared";
import { useInvalidate } from "@/components/procurement/custody";
import { Panel, TFOOT, THEAD } from "@/components/procurement/ui";
import { useT } from "@/i18n";

/** Spreadsheet view of every invoice on one custody, for settlement review and the archive.
 *  Row decisions go through pc_expense_action (server re-checks separation of duties, limits, balance).
 *  Content changes are never written by the reviewer: "إعادة للتعديل" sends the invoice back to its author. */

/** Spreadsheet view of every invoice on one custody, for settlement review and the archive.
 *  Row decisions go through pc_expense_action (server re-checks separation of duties, limits, balance).
 *  Content changes are never written by the reviewer: "إعادة للتعديل" sends the invoice back to its author. */
export function SettlementSheet({
  orgId,
  custodyId,
  title,
  me,
  open,
  readOnly,
  orgName,
}: {
  orgId: string;
  custodyId: string;
  title: string;
  me: PcMe;
  open: (id: string) => void;
  readOnly?: boolean;
  orgName: string;
}) {
  const t = useT();
  const inv = useInvalidate();
  const [ed, setEd] = useState<Record<string, Row>>({});
  const q = useQuery({
    queryKey: ["pc-expenses", "sheet", custodyId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_expense_list", {
        _org: orgId,
        _status: null,
        _q: null,
        _school: null,
        _custody: custodyId,
        _category: null,
        _from: null,
        _to: null,
        _limit: 200,
        _offset: 0,
      });
      if (error) throw error;
      return data as { total: number; sums: Row; rows: Row[] };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const rows = [...(q.data?.rows ?? [])].sort((a, b) =>
    String(a.purchase_date).localeCompare(String(b.purchase_date)),
  );
  const approved = rows.filter((r) => r.status === "approved");
  const sum = (xs: Row[], k: string) => xs.reduce((s, x) => s + Number(x[k] ?? 0), 0);
  const pending = rows.filter((r) => ["submitted", "in_review"].includes(r.status));

  async function act(e: Row, action: "approve" | "return" | "reject") {
    let reason: string | null = null;
    if (action === "approve") {
      if (!(await ask(t("ws22.pc.settlementsheet.1", { ref: e.ref, total: sar(e.total) })))) return;
    } else {
      reason = await askText(
        action === "return" ? t("ws22.pc.settlementsheet.2") : t("ws22.pc.expense.71"),
        { required: true },
      );
      if (!reason) return;
    }
    const { error } = await db.rpc("pc_expense_action", {
      _id: e.id,
      _action: action,
      _rev: e.rev,
      _reason: reason,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    toast.success(
      action === "approve"
        ? t("ws22.pc.settlementsheet.3")
        : action === "return"
          ? t("ws22.pc.settlementsheet.4")
          : t("ws22.pc.custody.92"),
    );
    inv();
    void q.refetch();
  }

  async function saveEdit(e: Row) {
    const d = ed[e.id] ?? {};
    const p: Row = {};
    for (const k of ["supplier", "invoice_no", "description", "purchase_date"])
      if (d[k] !== undefined && d[k] !== (e[k] ?? "")) p[k] = d[k];
    if (d.amount !== undefined && Number(d.amount) !== Number(e.vat_inclusive ? e.total : e.net))
      p.amount = Number(d.amount);
    if (!Object.keys(p).length) {
      setEd(({ [e.id]: _, ...rest }) => rest);
      return;
    }
    const reason = await askText(t("ws22.pc.settlementsheet.5"), {
      required: true,
    });
    if (!reason) return;
    const { error } = await db.rpc(
      "pc_expense_review_edit" as never,
      { _id: e.id, _rev: e.rev, _p: p, _reason: reason } as never,
    );
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    toast.success(t("ws22.pc.settlementsheet.6"));
    setEd(({ [e.id]: _, ...rest }) => rest);
    inv();
    void q.refetch();
  }
  const canEdit = (e: Row) =>
    !readOnly && me.caps.approve && ["submitted", "in_review"].includes(e.status);
  const cell = (e: Row, k: string, type = "text") => {
    const d = ed[e.id];
    if (!d) return k === "purchase_date" ? day(e[k]) : (e[k] ?? "—");
    return (
      <Input
        type={type}
        className="h-7 min-w-24 px-1 text-xs"
        value={d[k] ?? ""}
        onChange={(x) => setEd({ ...ed, [e.id]: { ...d, [k]: x.target.value } })}
      />
    );
  };
  const H = [
    "#",
    t("ws22.mt.requests.20"),
    t("ws22.pc.expense.3"),
    t("ws22.mt.requests.22"),
    t("ws22.pc.expensegrid.16"),
    t("ws22.pc.expensegrid.17"),
    t("ws22.pc.custody.81"),
    t("ws22.mt.requests.23"),
    t("ws22.pc.expense.5"),
    t("ws22.pc.expensegrid.19"),
    t("ws22.pc.branchoverview.10"),
    t("ws22.mt.requests.26"),
  ];
  async function exp(kind: "xlsx" | "pdf") {
    const data = rows.map((e, i) => [
      i + 1,
      e.ref,
      day(e.purchase_date),
      e.school ?? "",
      e.supplier,
      e.invoice_no ?? "",
      e.description,
      e.category ?? "",
      Number(e.net),
      Number(e.vat),
      Number(e.total),
      E_STATUS[e.status] ?? e.status,
    ]);
    data.push([
      "",
      t("ws22.pc.settlementsheet.7"),
      "",
      "",
      "",
      "",
      "",
      "",
      sum(approved, "net"),
      sum(approved, "vat"),
      sum(approved, "total"),
      "",
    ]);
    const meta = { title, school: orgName, filters: [] as string[] };
    if (kind === "xlsx") exportXlsx(meta, H, data);
    else await exportPdf(meta, H, data);
  }

  return (
    <Panel
      title={
        <>
          {title}{" "}
          <span className="ms-1 text-xs font-normal text-muted-foreground">
            {rows.length} {t("ws22.pc.expense.12")}
            {pending.length ? t("ws22.pc.settlementsheet.8", { pending: pending.length }) : ""}
          </span>
        </>
      }
      flush
      actions={
        me.caps.export && rows.length > 0 ? (
          <>
            <Button size="sm" variant="outline" onClick={() => void exp("xlsx")}>
              <Download className="size-4" />
              Excel
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exp("pdf")}>
              <FileText className="size-4" />
              PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {!rows.length ? (
        <p className="p-4 text-sm text-muted-foreground">{t("ws22.pc.settlementsheet.9")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={`${THEAD} text-xs text-muted-foreground`}>
              <tr>
                {[...H, ...(readOnly ? [] : [t("ws22.pc.custody.86")])].map((h) => (
                  <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => (
                <tr key={e.id} className="border-t hover:bg-muted/30">
                  <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                  <td className="px-2 py-1.5">
                    <button className="font-mono text-xs text-primary" onClick={() => open(e.id)}>
                      {e.ref}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    {cell(e, "purchase_date", "date")}
                  </td>
                  <td className="px-2 py-1.5">{e.school ?? "—"}</td>
                  <td className="px-2 py-1.5">{cell(e, "supplier")}</td>
                  <td className="px-2 py-1.5">{cell(e, "invoice_no")}</td>
                  <td className="max-w-48 truncate px-2 py-1.5">{cell(e, "description")}</td>
                  <td className="px-2 py-1.5">{e.category ?? "—"}</td>
                  <td className="px-2 py-1.5 tabular-nums">{sar(e.net)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{sar(e.vat)}</td>
                  <td className="px-2 py-1.5 font-medium tabular-nums">
                    {ed[e.id] ? cell(e, "amount", "number") : sar(e.total)}
                  </td>
                  <td className="px-2 py-1.5">
                    <Pill tone={TONE[e.status] ?? "muted"}>{E_STATUS[e.status]}</Pill>
                  </td>
                  {!readOnly && (
                    <td className="whitespace-nowrap px-2 py-1.5">
                      {["submitted", "in_review"].includes(e.status) && me.caps.approve ? (
                        <span className="flex gap-1">
                          {canEdit(e) &&
                            (ed[e.id] ? (
                              <>
                                <Button
                                  size="sm"
                                  className="h-7 px-2"
                                  onClick={() => void saveEdit(e)}
                                >
                                  {t("ws22.mt.requests.223")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2"
                                  onClick={() => setEd(({ [e.id]: _, ...rest }) => rest)}
                                >
                                  {t("ws22.pc.settlementsheet.10")}
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2"
                                onClick={() =>
                                  setEd({
                                    ...ed,
                                    [e.id]: {
                                      supplier: e.supplier ?? "",
                                      invoice_no: e.invoice_no ?? "",
                                      description: e.description ?? "",
                                      purchase_date: e.purchase_date ?? "",
                                      amount: String(e.vat_inclusive ? e.total : e.net),
                                    },
                                  })
                                }
                              >
                                {t("ws22.mt.requests.198")}
                              </Button>
                            ))}
                          {!ed[e.id] && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2"
                                onClick={() => void act(e, "return")}
                              >
                                {t("ws22.pc.settlementsheet.11")}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-destructive"
                                onClick={() => void act(e, "reject")}
                              >
                                {t("ws22.pc.custody.91")}
                              </Button>
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className={TFOOT}>
              <tr>
                <td className="px-2 py-2" colSpan={8}>
                  {t("ws22.pc.settlementsheet.12", { rows: rows.length })}
                </td>
                <td className="px-2 py-2 tabular-nums">{sar(sum(rows, "net"))}</td>
                <td className="px-2 py-2 tabular-nums">{sar(sum(rows, "vat"))}</td>
                <td className="px-2 py-2 tabular-nums">{sar(sum(rows, "total"))}</td>
                <td colSpan={readOnly ? 1 : 2} />
              </tr>
              <tr className="text-xs font-normal">
                <td className="px-2 py-1.5" colSpan={8}>
                  {t("ws22.pc.settlementsheet.13", {
                    approved: approved.length,
                  })}
                </td>
                <td className="px-2 py-1.5 tabular-nums">{sar(sum(approved, "net"))}</td>
                <td className="px-2 py-1.5 tabular-nums">{sar(sum(approved, "vat"))}</td>
                <td className="px-2 py-1.5 tabular-nums">{sar(sum(approved, "total"))}</td>
                <td colSpan={readOnly ? 1 : 2} className="px-2 py-1.5 text-muted-foreground">
                  {rows.some((r) => ["draft", "returned"].includes(r.status))
                    ? t("ws22.pc.settlementsheet.14")
                    : pending.length
                      ? t("ws22.pc.settlementsheet.15", {
                          pending: sar(sum(pending, "total")),
                        })
                      : ""}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {!readOnly && (
        <p className="border-t px-4 py-3 text-xs text-muted-foreground">
          {t("ws22.pc.settlementsheet.16")}
        </p>
      )}
    </Panel>
  );
}
