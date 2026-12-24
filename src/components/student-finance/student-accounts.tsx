import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useStudentSearch } from "./search";
import { CreditCard, Eye } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { SF_KEY, num, type Balance } from "@/lib/student-finance/labels";
import { money, lazyMap } from "./sf-i18n";
import { StudentFinance } from "./student-finance";
import { StatementButton } from "./statement";
import { t as tx, tl, useT } from "@/i18n";
import { PreviousDetail, type PrevTarget } from "./previous-detail";

type Acc = {
  id: string;
  name: string;
  nid: string;
  grade: string;
  placed: boolean;
  previous: number;
  prevCredit: number;
  tuition: number;
  transport: number;
  discount: number;
  net: number;
  recorded: number;
  remaining: number;
  credit: number;
  overdue: boolean;
  exempt: boolean;
  transportActive: boolean;
  hasObs: boolean;
  feesUnset: boolean;
  graduated: boolean;
};
const STATE: Record<string, string> = lazyMap(() => ({
  full: tx("sf.338"),
  partial: tx("sf.296"),
  unpaid: tx("sf.297"),
  none: tx("sf.546"),
}));
const state = (a: Acc) =>
  !a.hasObs || a.net === 0
    ? "none"
    : a.remaining === 0
      ? "full"
      : a.recorded > 0
        ? "partial"
        : "unpaid";
const PAGE = 50;

/** Student accounts for the chosen year (sf_report balances). Previous balances are a separate column, never added to the year's fees. */
export function StudentAccounts({
  schoolId,
  yearId,
  mode = "accounts",
}: {
  schoolId: string;
  yearId: string;
  mode?: "accounts" | "collect" | "statements";
}) {
  const tx = useT();
  const q = useQuery({
    queryKey: [...SF_KEY, "report", schoolId, yearId],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_report", {
        _school: schoolId,
        _year: yearId,
      });
      if (error) throw error;
      return data as { students: Row[] };
    },
  });
  const match = useStudentSearch(schoolId);
  const [search, setSearch] = useState("");
  const [st, setSt] = useState(mode === "collect" ? "due" : "");
  const [flag, setFlag] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<{
    id: string;
    name: string;
    pay: boolean;
  } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [prev, setPrev] = useState<PrevTarget | null>(null);
  const rows = useMemo<Acc[]>(
    () =>
      (q.data?.students ?? []).map((s) => {
        const obs = (
          (s["obligations"] ?? []) as {
            kind: string;
            status: string;
            balance: Balance;
          }[]
        ).filter((o) => o.status !== "void");
        const sum = (k: keyof Balance, kind?: string) =>
          obs.filter((o) => !kind || o.kind === kind).reduce((a, o) => a + num(o.balance[k]), 0);
        return {
          id: String(s["id"]),
          name: String(s["name"]),
          nid: String(s["national_id"] ?? ""),
          grade: String(s["grade"] ?? ""),
          placed: !!s["placed"],
          previous: num(s["previous"]),
          prevCredit: num(s["previous_credit"]),
          tuition: sum("gross", "tuition"),
          transport: sum("gross", "transport"),
          discount: sum("discount"),
          net: sum("net"),
          recorded: sum("recorded"),
          remaining: sum("remaining"),
          credit: sum("credit"),
          overdue: !!s["overdue"],
          exempt: !!s["exempt_transport"] || obs.some((o) => o.status === "exempt"),
          transportActive: !!s["transport_active"],
          hasObs: obs.length > 0,
          feesUnset: !!s["fees_unset"],
          graduated: s["student_status"] === "graduated",
        };
      }),
    [q.data],
  );
  if (q.isLoading || match.pending) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (match.error)
    return (
      <ErrorState
        message="تعذر تحميل أرقام الطلاب؛ البحث متوقف لتجنب اختيار طالب آخر."
        onRetry={() => void match.refetch()}
      />
    );
  const exactTrials = match
    .exact(search)
    .filter((student) => student.is_synthetic && !rows.some((row) => row.id === student.id));
  const numberFor = (id: string) =>
    match.identities.find((student) => student.id === id)?.student_no;
  const shown = rows.filter(
    (r) =>
      match(search, r.id, r.name, r.nid) &&
      (!st || (st === "due" ? r.remaining + r.previous > 0 : state(r) === st)) &&
      (!flag ||
        (flag === "previous"
          ? r.previous > 0
          : flag === "credit"
            ? r.credit + r.prevCredit > 0
            : flag === "overdue"
              ? r.overdue
              : flag === "exempt"
                ? r.exempt
                : flag === "transport"
                  ? r.transportActive
                  : flag === "no_transport"
                    ? !r.transportActive
                    : flag === "none"
                      ? !r.hasObs
                      : true)),
  );
  const total = shown.reduce(
    (a, r) => ({
      previous: a.previous + r.previous,
      net: a.net + r.net,
      discount: a.discount + r.discount,
      recorded: a.recorded + r.recorded,
      remaining: a.remaining + r.remaining,
      credit: a.credit + r.credit + r.prevCredit,
    }),
    { previous: 0, net: 0, discount: 0, recorded: 0, remaining: 0, credit: 0 },
  );
  const H = [
    tx("sf.000"),
    tx("sf.124"),
    tx("sf.547"),
    tx("sf.052"),
    tx("sf.071"),
    tx("sf.116"),
    tx("sf.056"),
    tx("sf.004"),
    tx("sf.080"),
    tx("sf.006"),
    tx("sf.084"),
  ];
  const picked = sel.size ? shown.filter((r) => sel.has(r.id)) : shown;
  const toggle = (id: string) =>
    setSel((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const data = picked.map((r) => [
    r.name,
    (r.graduated ? "متخرج" : r.grade || (r.placed ? "—" : tx("sf.454"))) +
      (r.feesUnset && !r.graduated ? " · رسوم العام غير مهيّأة" : ""),
    money(r.previous),
    money(r.tuition),
    money(r.transport),
    money(r.discount),
    money(r.net),
    money(r.recorded),
    money(r.remaining),
    money(r.credit + r.prevCredit),
    STATE[state(r)] ?? "",
  ]);
  const meta = {
    totals: true,
    title: mode === "collect" ? tx("sf.217") : tx("sf.214"),
    filters: [
      search,
      st === "due" ? tx("sf.548") : (STATE[st] ?? ""),
      flag,
      sel.size ? tx("sf.t42", { p0: picked.length }) : "",
    ].filter(Boolean),
  };
  const pageRows = shown.slice(page * PAGE, page * PAGE + PAGE);
  const pageIds = pageRows.map((r) => r.id);
  const allPage = pageIds.length > 0 && pageIds.every((id) => sel.has(id));
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {[
          [tx("sf.098"), money(total.previous)],
          [tx("sf.056"), money(total.net)],
          [tx("sf.116"), money(total.discount)],
          [tx("sf.004"), money(total.recorded)],
          [tx("sf.549"), money(total.remaining)],
          [tx("sf.061"), money(total.credit)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={tx("sf.532")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          className="max-w-sm"
        />
        <select
          aria-label={tx("sf.519")}
          className={selectCls("min-w-36", true)}
          value={st}
          onChange={(e) => {
            setSt(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tx("sf.552")}</option>
          <option value="due">{tx("sf.553")}</option>
          {Object.entries(STATE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label={tx("sf.550")}
          className={selectCls("min-w-40", true)}
          value={flag}
          onChange={(e) => {
            setFlag(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tx("sf.554")}</option>
          <option value="previous">{tx("sf.555")}</option>
          <option value="credit">{tx("sf.556")}</option>
          <option value="overdue">{tx("sf.557")}</option>
          <option value="exempt">{tx("sf.558")}</option>
          <option value="transport">{tx("sf.559")}</option>
          <option value="no_transport">{tx("sf.560")}</option>
          <option value="none">{tx("sf.561")}</option>
        </select>
        <span className="ms-auto flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void exportPdf(meta, H, data).catch((e) => toast.error(arabicError(e)))}
          >
            PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, H, data)}>
            Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => printReport(meta, H, data)}>
            {tx("sf.045")}
          </Button>
        </span>
      </div>
      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <b>{tx("sf.t42", { p0: picked.length })}</b>
          <span className="text-xs text-muted-foreground">{tx("sf.562")}</span>
          <span className="ms-auto flex gap-2">
            {picked.length > 0 && (
              <StatementButton students={picked.map((r) => ({ id: r.id, name: r.name }))} />
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSel(new Set(shown.map((r) => r.id)))}
            >
              {tx("sf.m11", { p0: shown.length })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>
              {tx("sf.044")}
            </Button>
          </span>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{tx("sf.m12", { p0: shown.length })}</p>
      {exactTrials.map((student) => (
        <div
          key={student.id}
          className="rounded-xl border border-primary/30 bg-primary/5 p-3"
          data-testid="synthetic-student-match"
        >
          <p className="font-semibold">
            رقم ركاز: <bdi>{student.student_no}</bdi> — {student.full_name}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            طالبة تجربة؛ سجلها منفصل ولا يدخل في إجماليات الطلاب. افتح حسابها لمراجعة الفاتورة
            والسداد قبل تسجيل أي مبلغ.
          </p>
          <Button
            className="mt-2"
            variant="outline"
            onClick={() =>
              setOpen({
                id: student.id,
                name: `${student.student_no} — ${student.full_name}`,
                pay: false,
              })
            }
          >
            فتح حساب طالبة التجربة
          </Button>
        </div>
      ))}
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              <th className="w-8 p-2">
                <input
                  type="checkbox"
                  aria-label={tx("sf.551")}
                  checked={allPage}
                  onChange={() =>
                    setSel((x) => {
                      const n = new Set(x);
                      pageIds.forEach((id) => (allPage ? n.delete(id) : n.add(id)));
                      return n;
                    })
                  }
                />
              </th>
              {[...H.slice(0, 10), tx("sf.089")].map((h, i) => (
                <th key={h} className={`p-2 ${i > 1 && i < 10 ? "text-end" : "text-start"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr
                key={r.id}
                className={"border-t hover:bg-muted/30 " + (sel.has(r.id) ? "bg-primary/5" : "")}
              >
                <td className="p-2">
                  <input
                    type="checkbox"
                    aria-label={tx("sf.t03", { p0: r.name })}
                    checked={sel.has(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td className="sticky right-0 bg-card p-2">
                  <button
                    className="font-semibold text-primary hover:underline"
                    onClick={() => setOpen({ id: r.id, name: r.name, pay: false })}
                  >
                    {r.name}
                  </button>
                  <p className="text-xs text-muted-foreground">
                    رقم ركاز: <bdi>{numberFor(r.id) ?? "غير مسجل"}</bdi>
                  </p>
                  {r.overdue && (
                    <span className="ms-2 rounded bg-destructive/10 px-1 text-[11px] text-destructive">
                      {tx("sf.299")}
                    </span>
                  )}
                </td>
                <td className="p-2 text-xs">
                  {r.graduated ? "متخرج" : r.grade || (r.placed ? "—" : tx("sf.454"))}
                  {r.feesUnset && !r.graduated && (
                    <span className="ms-1 rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px]">
                      رسوم العام غير مهيّأة
                    </span>
                  )}
                </td>
                {/* «رصيد سابق» opens the student's carried items directly (same school and year) */}
                <td className="p-2 text-end tabular-nums">
                  {r.previous > 0 || r.prevCredit > 0 ? (
                    <button
                      type="button"
                      data-testid="row-previous"
                      aria-label={`${tl("تفاصيل الرصيد السابق")}: ${r.name}`}
                      onClick={() =>
                        setPrev({
                          studentId: r.id,
                          amount: r.previous,
                          name: r.name,
                        })
                      }
                      className={
                        "rounded underline decoration-dotted underline-offset-4 hover:text-primary " +
                        (r.previous > 0 ? "font-semibold text-destructive" : "")
                      }
                    >
                      {money(r.previous)}
                    </button>
                  ) : (
                    money(r.previous)
                  )}
                </td>
                {[r.tuition, r.transport, r.discount, r.net, r.recorded].map((v, i) => (
                  <td key={i} className="p-2 text-end tabular-nums">
                    {money(v)}
                  </td>
                ))}
                <td
                  className={`p-2 text-end font-semibold tabular-nums ${r.remaining > 0 ? "text-destructive" : ""}`}
                >
                  {money(r.remaining)}
                </td>
                <td className="p-2 text-end tabular-nums">{money(r.credit + r.prevCredit)}</td>
                <td className="p-2">
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={tx("sf.t44", { p0: r.name })}
                      onClick={() => setOpen({ id: r.id, name: r.name, pay: false })}
                    >
                      <Eye className="size-4" />
                    </Button>
                    {r.remaining + r.previous > 0 && (
                      <Button
                        size="sm"
                        variant={mode === "collect" ? "default" : "ghost"}
                        onClick={() => setOpen({ id: r.id, name: r.name, pay: true })}
                      >
                        <CreditCard className="size-4" /> {tx("sf.563")}
                      </Button>
                    )}
                    {mode === "statements" && (
                      <StatementButton students={[{ id: r.id, name: r.name }]} />
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.564")}</p>
        )}
      </div>
      {shown.length > PAGE && (
        <div className="flex items-center justify-center gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
            {tx("sf.565")}
          </Button>
          <span>{tx("sf.m13", { p0: page + 1, p1: Math.ceil(shown.length / PAGE) })}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={(page + 1) * PAGE >= shown.length}
            onClick={() => setPage(page + 1)}
          >
            {tx("sf.566")}
          </Button>
        </div>
      )}
      <PreviousDetail
        source={{ mode: "staff", schoolId, yearId }}
        target={prev}
        onClose={() => setPrev(null)}
      />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          dir="rtl"
          className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
        >
          <DialogHeader>
            <DialogTitle>{open?.name}</DialogTitle>
          </DialogHeader>
          {open && (
            <StudentFinance studentId={open.id} initialYear={yearId} startCollect={open.pay} />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
