import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { SF_KEY, num } from "@/lib/student-finance/labels";
import {
  KIND_LABEL,
  TERM_LABEL,
  TRANSPORT_LABEL,
  TRANSPORT_TYPES,
  money,
  lazyMap,
  fy,
  fmtStamp,
} from "./sf-i18n";
import { StudentFinance } from "./student-finance";
import { useStudentSearch } from "./search";
import { useRowSelect } from "./row-select";
import { t as tx, useT } from "@/i18n";
import { ContinuationTransport } from "@/components/family/continuation-transport";

type Cell = string | number;
const useRpc = (name: string, schoolId: string, yearId: string) =>
  useQuery({
    queryKey: [...SF_KEY, name, schoolId, yearId],
    queryFn: async () => {
      const { data, error } = await db.rpc(name, {
        _school: schoolId,
        _year: yearId || null,
      });
      if (error) throw error;
      return data as Row[];
    },
    retry: false,
  });
// grade names repeat across stages («أول» الابتدائية / المتوسطة), so grade filters always carry the stage
const gradeKey = (c: Row | null | undefined) =>
  c?.["grade"] ? [c["stage"], c["grade"]].filter(Boolean).join(" — ") : "";
const clsText = (c: Row | null | undefined) =>
  [c?.["stage"], c?.["grade"], c?.["section"]].filter(Boolean).join(" / ");
const uniq = (xs: unknown[]) => [...new Set(xs.filter(Boolean).map(String))].sort();

export function Kpis({ items }: { items: [string, string, ("bad" | "good")?][] }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-5">
      {items.map(([l, v, tone]) => (
        <div key={l} className="rounded-xl border bg-card p-3">
          <div className="text-xs text-muted-foreground">{l}</div>
          <div
            className={
              "mt-1 text-base font-bold " +
              (tone === "bad" ? "text-destructive" : tone === "good" ? "text-primary" : "")
            }
          >
            {v}
          </div>
        </div>
      ))}
    </div>
  );
}
function Sel({
  label,
  value,
  onChange,
  opts,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  opts: [string, string][];
}) {
  return (
    <select
      aria-label={label}
      className={selectCls("min-w-32", true)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">
        {label}: {tx("sf.m_all")}
      </option>
      {opts.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}
/** Shared list body: filters bar, exports from the same rows, table, «فتح الحساب» dialog on the unified student finance panel. */
function ListPage({
  yearId,
  title,
  note,
  kpis,
  filters,
  headers,
  rows,
  ids,
  names,
  empty,
  count,
}: {
  yearId: string;
  title: string;
  note?: string;
  kpis: ReactNode;
  filters: ReactNode;
  headers: string[];
  rows: Cell[][];
  ids: string[];
  names: string[];
  empty: string;
  count: string[];
}) {
  const tx = useT();
  const [open, setOpen] = useState<number | null>(null);
  const rs = useRowSelect(rows.length);
  const meta = { title, filters: count, totals: true };
  const out = rs.pick(rows);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {kpis}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
        {filters}
        <span className="ms-auto flex items-center gap-1">
          {rs.note}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void exportPdf(meta, headers, out).catch((e) => toast.error(arabicError(e)))
            }
          >
            PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, headers, out)}>
            Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => printReport(meta, headers, out)}>
            {tx("sf.045")}
          </Button>
        </span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2">{rs.head}</th>
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap p-2 text-start">
                  {h}
                </th>
              ))}
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t hover:bg-muted/30">
                <td className="p-2">{rs.cell(i)}</td>
                {r.map((c, j) => (
                  <td key={j} className="p-2">
                    {c}
                  </td>
                ))}
                <td className="p-2">
                  {ids[i] && (
                    <Button size="sm" variant="outline" onClick={() => setOpen(i)}>
                      {tx("sf.446")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">{empty}</p>}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          dir="rtl"
          className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
        >
          <DialogHeader>
            <DialogTitle>{open !== null ? names[open] : ""}</DialogTitle>
          </DialogHeader>
          {open !== null && ids[open] && (
            <StudentFinance studentId={ids[open]!} initialYear={yearId} />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** «الخصومات المطبقة»: read-only register over sf_applied; edits/removal stay in the student panel (sf_override, owner only). */
export function AppliedDiscounts({ schoolId, yearId }: { schoolId: string; yearId: string }) {
  const tx = useT();
  const q = useRpc("sf_discount_list", schoolId, yearId);
  const match = useStudentSearch(schoolId);
  const [s, setS] = useState("");
  const [f, setF] = useState({
    grade: "",
    term: "",
    name: "",
    fee: "",
    src: "",
    st: "",
    sib: "",
    from: "",
    to: "",
  });
  const all = q.data ?? [];
  const rows = useMemo(
    () =>
      all.filter(
        (r) =>
          match(s, r["student_id"], r["name"]) &&
          (!f.grade || gradeKey(r["cls"]) === f.grade) &&
          (!f.term || String(r["term"]) === f.term) &&
          (!f.name || r["discount"] === f.name) &&
          (!f.fee || r["fee_kind"] === f.fee) &&
          (!f.src || (f.src === "auto") === !!r["automatic"]) &&
          (!f.st || (f.st === "active") === !!r["active"]) &&
          (!f.sib || (f.sib === "yes") === !!r["sibling"]) &&
          (!f.from || String(r["created_at"]).slice(0, 10) >= f.from) &&
          (!f.to || String(r["created_at"]).slice(0, 10) <= f.to),
      ),
    [all, s, f, match],
  );
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const act = rows.filter((r) => r["active"]);
  const sum = (xs: Row[]) => xs.reduce((a, r) => a + num(r["amount"]), 0);
  const H = [
    tx("sf.000"),
    tx("sf.124"),
    tx("sf.063"),
    tx("sf.113"),
    tx("sf.130"),
    tx("sf.078"),
    tx("sf.384"),
    tx("sf.385"),
    tx("sf.084"),
  ];
  const data = rows.map((r) => [
    String(r["name"]),
    clsText(r["cls"]),
    fy(String(r["year"])),
    TERM_LABEL(Number(r["term"])),
    String(r["discount"]),
    KIND_LABEL[String(r["fee_kind"])] ?? "",
    money(r["amount"]),
    r["automatic"] ? tx("sf.180") : tx("sf.386"),
    r["active"]
      ? r["edited"]
        ? tx("sf.387")
        : tx("sf.388")
      : r["obligation_status"] === "void"
        ? tx("sf.389")
        : r["manual_override"]
          ? tx("sf.390")
          : tx("sf.391"),
  ]);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <ListPage
      yearId={yearId}
      title={tx("sf.223")}
      note={tx("sf.392")}
      kpis={
        <Kpis
          items={[
            [tx("sf.054"), money(sum(act)), "good"],
            [tx("sf.393"), money(sum(act.filter((r) => r["fee_kind"] === "tuition")))],
            [tx("sf.394"), money(sum(act.filter((r) => r["fee_kind"] === "transport")))],
            [tx("sf.129"), money(sum(act.filter((r) => r["sibling"])))],
            [tx("sf.395"), String(new Set(act.map((r) => r["student_id"])).size)],
            [tx("sf.396"), String(act.filter((r) => r["automatic"]).length)],
            [tx("sf.397"), String(act.filter((r) => !r["automatic"]).length)],
            [tx("sf.398"), String(rows.filter((r) => r["edited"]).length)],
            [tx("sf.399"), String(rows.filter((r) => !r["active"]).length), "bad"],
            [tx("sf.400"), String(rows.filter((r) => r["manual_override"]).length)],
          ]}
        />
      }
      filters={
        <>
          <Input
            className="w-72"
            placeholder={tx("sf.532")}
            value={s}
            onChange={(e) => setS(e.target.value)}
          />
          <Sel
            label={tx("sf.124")}
            value={f.grade}
            onChange={set("grade")}
            opts={uniq(all.map((r) => gradeKey(r["cls"]))).map((g) => [g, g])}
          />
          <Sel
            label={tx("sf.113")}
            value={f.term}
            onChange={set("term")}
            opts={[
              ["1", tx("sf.095")],
              ["2", tx("sf.096")],
            ]}
          />
          <Sel
            label={tx("sf.130")}
            value={f.name}
            onChange={set("name")}
            opts={uniq(all.map((r) => r["discount"])).map((g) => [g, g])}
          />
          <Sel
            label={tx("sf.241")}
            value={f.fee}
            onChange={set("fee")}
            opts={[
              ["tuition", tx("sf.401")],
              ["transport", tx("sf.071")],
            ]}
          />
          <Sel
            label={tx("sf.402")}
            value={f.src}
            onChange={set("src")}
            opts={[
              ["auto", tx("sf.180")],
              ["manual", tx("sf.386")],
            ]}
          />
          <Sel
            label={tx("sf.084")}
            value={f.st}
            onChange={set("st")}
            opts={[
              ["active", tx("sf.388")],
              ["off", tx("sf.090")],
            ]}
          />
          <Sel
            label={tx("sf.129")}
            value={f.sib}
            onChange={set("sib")}
            opts={[
              ["yes", tx("sf.129")],
              ["no", tx("sf.403")],
            ]}
          />
          <Input
            type="date"
            aria-label={tx("sf.281")}
            className="w-36"
            value={f.from}
            onChange={(e) => set("from")(e.target.value)}
          />
          <Input
            type="date"
            aria-label={tx("sf.282")}
            className="w-36"
            value={f.to}
            onChange={(e) => set("to")(e.target.value)}
          />
        </>
      }
      headers={H}
      rows={data}
      ids={rows.map((r) => String(r["student_id"]))}
      names={rows.map((r) => String(r["name"]))}
      empty={tx("sf.404")}
      count={[s, f.name, f.grade].filter(Boolean)}
    />
  );
}

/** «حسابات النقل المدرسي»: the same sf_transport subscriptions and transport obligations as the bus rosters. */
export function TransportAccounts({ schoolId, yearId }: { schoolId: string; yearId: string }) {
  const tx = useT();
  const q = useRpc("sf_transport_accounts", schoolId, yearId);
  const match = useStudentSearch(schoolId);
  const [s, setS] = useState("");
  const [f, setF] = useState({
    grade: "",
    term: "",
    bus: "",
    type: "",
    sub: "",
    pay: "",
    ex: "",
    late: "",
    prev: "",
  });
  const all = q.data ?? [];
  const state = (r: Row) => {
    const b = r["balance"] as Row | null;
    if (r["exempt"] || r["obligation_status"] === "exempt") return tx("sf.293");
    if (!b) return tx("sf.294");
    if (num(b["remaining"]) <= 0) return tx("sf.295");
    if (num(b["recorded"]) > 0) return tx("sf.296");
    return tx("sf.297");
  };
  const rows = useMemo(
    () =>
      all.filter(
        (r) =>
          match(s, r["student_id"], r["name"]) &&
          (!f.grade || gradeKey(r["cls"]) === f.grade) &&
          (!f.term || String(r["term"]) === f.term) &&
          (!f.bus || r["bus"] === f.bus) &&
          (!f.type || r["transport_type"] === f.type) &&
          (!f.sub || (f.sub === "on") === !!r["active"]) &&
          (!f.pay || state(r) === f.pay) &&
          (!f.ex || !!r["exempt"]) &&
          (!f.late || !!r["overdue"]) &&
          (!f.prev || !!r["previous"]),
      ),
    [all, s, f, match],
  );
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const on = rows.filter((r) => r["active"]);
  const bal = (k: string) => rows.reduce((a, r) => a + num((r["balance"] as Row | null)?.[k]), 0);
  const net = bal("net"),
    rec = bal("recorded");
  const H = [
    tx("sf.000"),
    tx("sf.124"),
    tx("sf.243"),
    tx("sf.063"),
    tx("sf.113"),
    tx("sf.128"),
    tx("sf.241"),
    tx("sf.116"),
    tx("sf.004"),
    tx("sf.080"),
    tx("sf.084"),
  ];
  const data = rows.map((r) => {
    const b = (r["balance"] ?? {}) as Row;
    return [
      String(r["name"]),
      clsText(r["cls"]),
      String(r["bus"] ?? "—"),
      fy(String(r["year"])),
      TERM_LABEL(Number(r["term"])),
      r["active"] ? (TRANSPORT_LABEL[String(r["transport_type"])] ?? "—") : tx("sf.068"),
      money(b["gross"]),
      money(b["discount"]),
      money(b["recorded"]),
      money(b["remaining"]),
      `${state(r)}${r["overdue"] ? " · " + tx("sf.299") : ""}${r["previous"] ? " · " + tx("sf.547") : ""}`,
    ];
  });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <>
      <ContinuationTransport />
      <ListPage
        yearId={yearId}
        title={tx("sf.224")}
        note={tx("sf.405")}
        kpis={
          <Kpis
            items={[
              [tx("sf.406"), String(new Set(on.map((r) => r["student_id"])).size)],
              [tx("sf.245"), String(on.filter((r) => r["transport_type"] === "round_trip").length)],
              [tx("sf.246"), String(on.filter((r) => r["transport_type"] === "outbound").length)],
              [tx("sf.247"), String(on.filter((r) => r["transport_type"] === "return").length)],
              [tx("sf.407"), money(bal("gross"))],
              [tx("sf.394"), money(bal("discount"))],
              [tx("sf.408"), money(net)],
              [tx("sf.004"), money(rec), "good"],
              [tx("sf.080"), money(bal("remaining")), "bad"],
              [
                tx("sf.409"),
                money(
                  rows
                    .filter((r) => r["overdue"])
                    .reduce((a, r) => a + num((r["balance"] as Row)["remaining"]), 0),
                ),
                "bad",
              ],
              [
                tx("sf.410"),
                String(new Set(rows.filter((r) => r["previous"]).map((r) => r["student_id"])).size),
              ],
              [tx("sf.411"), String(rows.filter((r) => r["exempt"]).length)],
              [tx("sf.379"), net > 0 ? `${((rec / net) * 100).toFixed(1)}%` : "—"],
            ]}
          />
        }
        filters={
          <>
            <Input
              className="w-72"
              placeholder={tx("sf.532")}
              value={s}
              onChange={(e) => setS(e.target.value)}
            />
            <Sel
              label={tx("sf.124")}
              value={f.grade}
              onChange={set("grade")}
              opts={uniq(all.map((r) => gradeKey(r["cls"]))).map((g) => [g, g])}
            />
            <Sel
              label={tx("sf.113")}
              value={f.term}
              onChange={set("term")}
              opts={[
                ["1", tx("sf.095")],
                ["2", tx("sf.096")],
              ]}
            />
            <Sel
              label={tx("sf.243")}
              value={f.bus}
              onChange={set("bus")}
              opts={uniq(all.map((r) => r["bus"])).map((g) => [g, g])}
            />
            <Sel
              label={tx("sf.128")}
              value={f.type}
              onChange={set("type")}
              opts={TRANSPORT_TYPES.map((t) => [t.value, t.label])}
            />
            <Sel
              label={tx("sf.412")}
              value={f.sub}
              onChange={set("sub")}
              opts={[
                ["on", tx("sf.388")],
                ["off", tx("sf.391")],
              ]}
            />
            <Sel
              label={tx("sf.413")}
              value={f.pay}
              onChange={set("pay")}
              opts={[tx("sf.295"), tx("sf.296"), tx("sf.297"), tx("sf.293"), tx("sf.294")].map(
                (x) => [x, x],
              )}
            />
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={!!f.ex}
                onChange={(e) => set("ex")(e.target.checked ? "1" : "")}
              />
              {tx("sf.411")}
            </label>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={!!f.late}
                onChange={(e) => set("late")(e.target.checked ? "1" : "")}
              />
              {tx("sf.447")}
            </label>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={!!f.prev}
                onChange={(e) => set("prev")(e.target.checked ? "1" : "")}
              />
              {tx("sf.448")}
            </label>
          </>
        }
        headers={H}
        rows={data}
        ids={rows.map((r) => String(r["student_id"]))}
        names={rows.map((r) => String(r["name"]))}
        empty={tx("sf.414")}
        count={[s, f.bus].filter(Boolean)}
      />
    </>
  );
}

const ADJ_LABEL: Record<string, string> = lazyMap(() => ({
  reprice: tx("sf.415"),
  discount_edit: tx("sf.144"),
  discount_remove: tx("sf.416"),
  exception_clear: tx("sf.417"),
  transport_edit: tx("sf.418"),
  transport_exempt: tx("sf.419"),
  transport_cancel: tx("sf.420"),
  collection_reverse: tx("sf.421"),
  credit_apply: tx("sf.422"),
  credit_refund: tx("sf.423"),
  carry_apply: tx("sf.424"),
}));
/** «التسويات المالية»: read-only register of the approved adjustments already logged in sf_events (no new write path). */
export function Adjustments({ schoolId, yearId }: { schoolId: string; yearId: string }) {
  const tx = useT();
  const q = useRpc("sf_adjustments", schoolId, yearId);
  const match = useStudentSearch(schoolId);
  const [s, setS] = useState("");
  const [k, setK] = useState("");
  const [d, setD] = useState<Row | null>(null);
  const all = q.data ?? [];
  const rows = all.filter(
    (r) => (!s || match(s, r["student_id"], r["name"], r["number"])) && (!k || r["action"] === k),
  );
  const rsA = useRowSelect(rows.length);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const diff = (r: Row) =>
    r["old"] == null || r["new"] == null ? null : num(r["new"]) - num(r["old"]);
  const H = [
    tx("sf.425"),
    tx("sf.031"),
    tx("sf.000"),
    tx("sf.426"),
    tx("sf.427"),
    tx("sf.428"),
    tx("sf.429"),
    tx("sf.430"),
    tx("sf.431"),
    tx("sf.084"),
  ];
  const data = rows.map((r) => {
    const df = diff(r);
    return [
      String(r["number"]),
      fmtStamp(String(r["created_at"]), "short"),
      String(r["name"] ?? tx("sf.432")),
      r["year"] ? fy(String(r["year"])) : "—",
      ADJ_LABEL[String(r["action"])] ?? String(r["action"]),
      r["old"] == null ? "—" : money(r["old"]),
      r["new"] == null ? "—" : money(r["new"]),
      df == null ? "—" : `${df > 0 ? "+" : ""}${money(df)}`,
      String(r["actor"] || "—"),
      String(r["status"]),
    ];
  });
  const outA = rsA.pick(data);
  const up = rows.reduce((a, r) => a + Math.max(0, diff(r) ?? 0), 0),
    down = rows
      .filter((r) => !["credit_apply", "credit_refund"].includes(String(r["action"])))
      .reduce((a, r) => a + Math.max(0, -(diff(r) ?? 0)), 0);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">{tx("sf.221")}</h2>
        <p className="text-xs text-muted-foreground">{tx("sf.449")}</p>
      </div>
      <Kpis
        items={[
          [tx("sf.433"), String(rows.length)],
          [tx("sf.434"), money(up)],
          [tx("sf.435"), money(down)],
          [
            tx("sf.436"),
            money(
              rows
                .filter((r) => r["action"] === "credit_apply")
                .reduce((a, r) => a + num(r["new"]), 0),
            ),
          ],
          [
            tx("sf.437"),
            money(
              rows
                .filter((r) => r["action"] === "credit_refund")
                .reduce((a, r) => a + num(r["new"]), 0),
            ),
          ],
          [
            tx("sf.438"),
            String(rows.filter((r) => r["action"] === "collection_reverse").length),
            "bad",
          ],
          [tx("sf.110"), String(new Set(rows.map((r) => r["student_id"]).filter(Boolean)).size)],
        ]}
      />
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
        <Input
          className="w-72"
          placeholder={`${tx("sf.532")} ${tx("sf.orAdj")}`}
          value={s}
          onChange={(e) => setS(e.target.value)}
        />
        <Sel label={tx("sf.427")} value={k} onChange={setK} opts={Object.entries(ADJ_LABEL)} />
        <span className="ms-auto flex items-center gap-1">
          {rsA.note}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void exportPdf({ title: tx("sf.221"), filters: [s] }, H, outA).catch((e) =>
                toast.error(arabicError(e)),
              )
            }
          >
            PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportXlsx({ title: tx("sf.221"), filters: [s] }, H, outA)}
          >
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => printReport({ title: tx("sf.221"), filters: [s] }, H, outA)}
          >
            {tx("sf.045")}
          </Button>
        </span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2">{rsA.head}</th>
              {H.map((h) => (
                <th key={h} className="whitespace-nowrap p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, i) => (
              <tr
                key={i}
                className="cursor-pointer border-t hover:bg-muted/30"
                onClick={() => setD(rows[i] ?? null)}
              >
                <td className="p-2">{rsA.cell(i)}</td>
                {r.map((c, j) => (
                  <td key={j} className="p-2">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!data.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.450")}</p>
        )}
      </div>
      <Dialog open={!!d} onOpenChange={(o) => !o && setD(null)}>
        <DialogContent dir="rtl" className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {tx("sf.m_adj")} {String(d?.["number"] ?? "")}
            </DialogTitle>
          </DialogHeader>
          {d && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
              {(
                [
                  [tx("sf.000"), d["name"] ?? tx("sf.432")],
                  [tx("sf.077"), d["school"]],
                  [tx("sf.439"), d["year"] ? fy(String(d["year"])) : "—"],
                  [tx("sf.113"), d["term"] ? TERM_LABEL(Number(d["term"])) : "—"],
                  [tx("sf.078"), KIND_LABEL[String(d["fee_kind"])] ?? "—"],
                  [tx("sf.427"), ADJ_LABEL[String(d["action"])]],
                  [tx("sf.440"), d["old"] == null ? "—" : money(d["old"])],
                  [tx("sf.441"), d["new"] == null ? "—" : money(d["new"])],
                  [tx("sf.430"), diff(d) == null ? "—" : money(diff(d))],
                  [
                    tx("sf.442"),
                    d["balance_now"] ? money((d["balance_now"] as Row)["recorded"]) : "—",
                  ],
                  [
                    tx("sf.443"),
                    d["balance_now"] ? money((d["balance_now"] as Row)["remaining"]) : "—",
                  ],
                  [tx("sf.038"), d["reason"] || "—"],
                  [tx("sf.444"), d["actor"] || "—"],
                  [
                    tx("sf.445"),
                    new Date(String(d["created_at"])).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
                      timeZone: "Asia/Riyadh",
                    }),
                  ],
                ] as [string, unknown][]
              ).map(([a, b]) => (
                <Fragment key={a}>
                  <dt className="text-muted-foreground">{a}</dt>
                  <dd className="font-medium">{String(b)}</dd>
                </Fragment>
              ))}
            </dl>
          )}
          {d?.["student_id"] && <p className="text-xs text-muted-foreground">{tx("sf.451")}</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
