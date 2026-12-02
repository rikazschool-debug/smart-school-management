import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ReceiptButtons } from "./finance-tools";
import { StatementButton } from "./statement";
import { arabicError } from "@/lib/session";
import { SF_KEY, num, type Obligation } from "@/lib/student-finance/labels";
import { KIND_LABEL, METHOD_LABEL, TERM_LABEL, TRANSPORT_LABEL, money, paymentState, fmtDateTime, fmtDateShort, fy } from "./sf-i18n";
import { t as tx, useT } from "@/i18n";

type Prev = { carry_id: string; direction: string; year: string; school: string; days_late: number | null; obligation: Obligation & { due_date?: string | null } };
type Fin = { student: Row; updated_at: string; year_key: string | null; obligations: Obligation[]; previous: Prev[]; transport: Row[]; discounts: Row[]; summary: Record<string, Row> };
type Family = { children: Fin[]; years: string[] };
const sumOf = (os: Obligation[], k: keyof Obligation["balance"]) => os.reduce((s, o) => s + num(o.balance[k]), 0);
const prevSum = (f: Fin, k: keyof Obligation["balance"]) => (f.previous ?? []).reduce((s, p) => s + num(p.obligation.balance[k]), 0);

/** One family finance source (sf_family) shared by the home «الرصيد المالي» box and the detailed accounts. */
export function useFamilyFinance(year: string | null) {
  return useQuery({ queryKey: [...SF_KEY, "family", year ?? ""], queryFn: async () => { const { data, error } = await db.rpc("sf_family", { _year: year }); if (error) throw error; return data as Family; }, retry: false });
}
/** Total still to pay in the shown year: this year's remaining + previous balances remaining (each counted once). */
export function familyDue(d: Family | undefined) {
  if (!d?.children.length) return null;
  const live = d.children.flatMap((f) => f.obligations.filter((o) => o.status !== "void"));
  const prev = d.children.reduce((s, f) => s + prevSum(f, "remaining"), 0);
  if (!live.length && !d.children.some((f) => f.previous?.length)) return null;
  return sumOf(live, "remaining") + prev;
}

/** Guardian «الحسابات المالية» + «سندات القبض»: read-only views of sf_family / sf_student_receipts (server checks the link). */
export function FamilyFinance() { const tx = useT();
  const [year, setYear] = useState<string | null>(null);
  const q = useFamilyFinance(year);
  const [open, setOpen] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">{(q.error as { code?: string }).code === "42501" ? tx("sf.050") : arabicError(q.error)}</p>;
  const kids = q.data?.children ?? [];
  const yearsList = [...(q.data?.years ?? [])].sort().reverse();
  const shownYear = year ?? kids[0]?.year_key ?? "";
  const live = (f: Fin) => f.obligations.filter((o) => o.status !== "void");
  const all = kids.flatMap(live);
  const by = (k: string) => all.filter((o) => o.kind === k);
  const liveIds = new Set(all.map((o) => o.id));
  const sib = kids.flatMap((f) => f.discounts).filter((d) => liveIds.has(String(d["obligation_id"])) && d["active"] !== false && (d["snapshot"] as Row | undefined)?.["sibling_min"] != null).reduce((s, d) => s + num(d["amount"]), 0);
  const net = sumOf(all, "net"), rec = sumOf(all, "recorded");
  const prevRem = kids.reduce((s, f) => s + prevSum(f, "remaining"), 0), prevCredit = kids.reduce((s, f) => s + prevSum(f, "credit"), 0);
  const overdue = kids.reduce((s, f) => s + (f.previous ?? []).filter((p) => p.days_late).reduce((a, p) => a + num(p.obligation.balance.remaining), 0), 0);
  const kpis: [string, string][] = [
    [tx("sf.051"), String(kids.length)], [tx("sf.052"), money(sumOf(by("tuition"), "gross"))], [tx("sf.053"), money(sumOf(by("transport"), "gross"))],
    [tx("sf.054"), money(sumOf(all, "discount"))], [tx("sf.055"), money(sib)], [tx("sf.056"), money(net)],
    [tx("sf.057"), money(rec)], [tx("sf.058"), money(sumOf(all, "remaining"))], [tx("sf.059"), money(prevRem)],
    [tx("sf.060"), money(sumOf(all, "remaining") + prevRem)], [tx("sf.061"), money(sumOf(all, "credit") + prevCredit)], [tx("sf.062"), money(overdue)],
  ];
  const latest = kids.map((k) => k.updated_at).sort().at(-1);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{tx("sf.092")}</h2>
          <span className="flex flex-wrap gap-2">{yearsList.length > 1 ? <select aria-label={tx("sf.063")} className={selectCls("min-w-40", true)} value={shownYear} onChange={(e) => setYear(e.target.value)}>{yearsList.map((y) => <option key={y} value={y}>{fy(y)}</option>)}</select> : shownYear && <span className="rounded-full bg-secondary px-3 py-1 text-sm font-bold text-primary">{fy(shownYear)}</span>}
            {kids.length > 1 && <StatementButton fins={kids} title={tx("sf.064")} />}</span></div>
        {!kids.length ? <p className="text-sm text-muted-foreground">{tx("sf.093")}</p> : <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">{kpis.map(([l, v], i) => i === 8 ? <button key={l} type="button" onClick={() => setPrevOpen(true)} className="rounded-xl border bg-card p-3 text-start transition-colors hover:border-primary"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-bold text-primary underline-offset-4 hover:underline">{v}</div></button> : <div key={l} className="rounded-xl border bg-card p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-bold">{v}</div></div>)}</div>
          <PreviousSheet open={prevOpen} onOpenChange={setPrevOpen} kids={kids} />
          <p className="text-xs text-muted-foreground">{tx("sf.m02", { p0: latest ? fmtDateTime(latest) : "—" })}</p>
          <ul className="space-y-2">{kids.map((f) => {
            const id = String(f.student["id"]); const os = live(f); const pr = prevSum(f, "remaining"); const placed = f.student["placed"] !== false;
            return <li key={id} className="rounded-xl border bg-card">
              <button className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-start" onClick={() => setOpen(open === id ? null : id)}>
                <span className="font-semibold">{String(f.student["name"])} <span className="text-xs font-normal text-muted-foreground">· {String(f.student["school"])}</span></span>
                <span className="text-sm">{os.length ? tx("sf.t06", { p0: money(sumOf(os, "remaining")) }) : placed ? tx("sf.065") : tx("sf.066")}{pr > 0 && <span className="ms-2 text-destructive">· {tx("sf.m03", { p0: money(pr) })}</span>}</span>
              </button>
              {open === id && <ChildTable f={f} />}
            </li>;
          })}</ul>
        </>}
      </section>
      <FamilyReceipts kids={kids} />
    </div>
  );
}

/** Child page «البيانات المالية»: the same sf_family row as the family accounts (current year + previous balances). */
export function ChildFinance({ studentId }: { studentId: string }) { const tx = useT();
  const q = useFamilyFinance(null);
  if (q.isLoading) return <LoadingState />;
  const f = q.data?.children.find((c) => String(c.student["id"]) === studentId);
  if (q.error || !f) return <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">{q.error ? arabicError(q.error) : tx("sf.067")}</p>;
  return <div className="rounded-xl border bg-card"><p className="p-3 pb-0 text-sm font-semibold">{tx("sf.063")} {fy(f.year_key)}</p><ChildTable f={f} /></div>;
}

function ChildTable({ f }: { f: Fin }) { const tx = useT();
  const os = f.obligations.filter((o) => o.status !== "void");
  const cell = (k: string, t: number) => os.find((o) => o.kind === k && o.term === t);
  const tr = f.transport.find((t) => t["active"] !== false);
  const row = (label: string, pick: (t: number) => number | null) => { const a = pick(1), b = pick(2); return <tr key={label} className="border-t"><td className="p-2">{label}</td><td className="p-2">{a == null ? "—" : money(a)}</td><td className="p-2">{b == null ? "—" : money(b)}</td><td className="p-2 font-semibold">{a == null && b == null ? "—" : money((a ?? 0) + (b ?? 0))}</td></tr>; };
  const line = (k: string, key: keyof Obligation["balance"]) => (t: number) => { const o = cell(k, t); return o ? num(o.balance[key]) : null; };
  const tot = (key: keyof Obligation["balance"]) => (t: number) => { const xs = os.filter((o) => o.term === t); return xs.length ? sumOf(xs, key) : null; };
  const credit = sumOf(os, "credit");
  return <div className="space-y-2 border-t p-3">
    <StatementButton fins={[f]} title={tx("sf.t07", { p0: String(f.student["name"]) })} />
    <p className="text-xs text-muted-foreground">{tx("sf.071")}: {tr ? tx("sf.t08", { p0: TRANSPORT_LABEL[String(tr["transport_type"])] ?? "—" }) : tx("sf.068")} · {tx("sf.519")}: {os.length ? [1, 2].map((t) => `${TERM_LABEL(t)}: ${paymentState(cell("tuition", t))}`).join(" · ") : tx("sf.065")}</p>
    {!os.length ? <p className="text-sm text-muted-foreground">{f.student["placed"] === false ? tx("sf.069") : tx("sf.070")}</p> : <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-muted/50"><tr><th className="p-2 text-start">{tx("sf.094")}</th><th className="p-2 text-start">{tx("sf.095")}</th><th className="p-2 text-start">{tx("sf.096")}</th><th className="p-2 text-start">{tx("sf.097")}</th></tr></thead><tbody>
      {(["tuition", "transport"] as const).flatMap((k) => { const n = k === "tuition" ? tx("sf.052") : tx("sf.071"); return [row(k === "tuition" ? tx("sf.052") : tx("sf.072"), line(k, "gross")), row(tx("sf.t09", { p0: n }), line(k, "discount")), row(tx("sf.t10", { p0: n }), line(k, "net")), row(tx("sf.t11", { p0: n }), line(k, "recorded")), row(tx("sf.t12", { p0: n }), line(k, "remaining"))]; })}
      {row(tx("sf.073"), tot("net"))}{row(tx("sf.074"), tot("recorded"))}{row(tx("sf.075"), tot("remaining"))}
    </tbody></table></div>}
    {credit > 0 && <p className="text-sm font-semibold">{tx("sf.m04", { p0: money(credit) })}</p>}
    {(f.previous ?? []).length > 0 && <div className="space-y-1"><h4 className="text-sm font-semibold">{tx("sf.098")}</h4><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-muted/50"><tr>{[tx("sf.076"), tx("sf.077"), tx("sf.078"), tx("sf.079"), tx("sf.004"), tx("sf.080"), tx("sf.081")].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead><tbody>
      {f.previous.map((p) => { const b = p.obligation.balance; return <tr key={p.carry_id} className="border-t"><td className="p-2">{fy(p.year)}</td><td className="p-2">{p.school}</td><td className="p-2">{KIND_LABEL[p.obligation.kind]} — {TERM_LABEL(p.obligation.term)}</td><td className="p-2">{money(b.net)}</td><td className="p-2">{money(b.recorded)}</td><td className="p-2 font-semibold">{num(b.credit) > 0 ? tx("sf.t05", { p0: money(b.credit) }) : money(b.remaining)}</td><td className="p-2">{p.days_late ? tx("sf.t13", { p0: p.days_late }) : num(b.remaining) > 0 ? tx("sf.082") : "—"}</td></tr>; })}
    </tbody></table></div></div>}
  </div>;
}

function FamilyReceipts({ kids }: { kids: Fin[] }) { const tx = useT();
  const ids = kids.map((k) => String(k.student["id"]));
  const q = useQuery({ queryKey: [...SF_KEY, "family-receipts", ids.join(",")], enabled: ids.length > 0, retry: false,
    queryFn: async () => (await Promise.all(ids.map(async (id) => { const { data, error } = await db.rpc("sf_student_receipts", { _student: id }); if (error) throw error; return data as Row[]; }))).flat() });
  const [kid, setKid] = useState(""); const [st, setSt] = useState(""); const [s, setS] = useState("");
  const rows = (q.data ?? []).filter((r) => { return (!kid || r["student_id"] === kid) && (!st || r["status"] === st) && (!s || String(r["number"]).includes(s)); })
    .sort((a, b) => String(b["issued_at"]).localeCompare(String(a["issued_at"])));
  return <section className="space-y-3">
    <h2 className="text-lg font-bold">{tx("sf.099")}</h2>
    <p className="text-xs text-muted-foreground">{tx("sf.100")}</p>
    <div className="flex flex-wrap gap-2">
      <select aria-label={tx("sf.083")} className={selectCls("min-w-40", true)} value={kid} onChange={(e) => setKid(e.target.value)}><option value="">{tx("sf.101")}</option>{kids.map((k) => <option key={String(k.student["id"])} value={String(k.student["id"])}>{String(k.student["name"])}</option>)}</select>
      <select aria-label={tx("sf.084")} className={selectCls("min-w-32", true)} value={st} onChange={(e) => setSt(e.target.value)}><option value="">{tx("sf.102")}</option><option value="valid">{tx("sf.091")}</option><option value="cancelled">{tx("sf.090")}</option></select>
      <Input className="w-40" placeholder={tx("sf.085")} value={s} onChange={(e) => setS(e.target.value)} />
    </div>
    {q.isLoading ? <LoadingState /> : q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : !rows.length ? <p className="text-sm text-muted-foreground">{tx("sf.103")}</p> :
      <div className="overflow-x-auto rounded-xl border"><table className="w-full text-xs"><thead className="bg-muted/50"><tr>{[tx("sf.085"), tx("sf.086"), tx("sf.031"), tx("sf.035"), tx("sf.087"), tx("sf.088"), tx("sf.084"), tx("sf.089")].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead><tbody>
        {rows.map((r) => { const sn = r["snapshot"] as Row; const items = (sn["allocations"] as Row[] | undefined) ?? [];
          return <tr key={String(r["id"])} className="border-t"><td className="p-2 font-mono">{String(r["number"])}</td><td className="p-2">{String((sn["student"] as Row | undefined)?.["name"] ?? "")}</td>
            <td className="p-2">{sn["paid_at"] ? fmtDateShort(String(sn["paid_at"])) : "—"}</td>
            <td className="p-2">{items.map((i) => `${KIND_LABEL[String(i["kind"])] ?? ""} ${i["term"] ? TERM_LABEL(Number(i["term"])) : ""}`).join(tx("sf.011")) || "—"}</td>
            <td className="p-2">{money(sn["amount"])}</td><td className="p-2">{METHOD_LABEL[String(sn["method"])] ?? "—"}</td>
            <td className="p-2">{r["status"] === "cancelled" ? tx("sf.090") : tx("sf.091")}</td><td className="p-2"><ReceiptButtons r={r} /></td></tr>; })}
      </tbody></table></div>}
  </section>;
}

/** «الرصيد السابق» details: each carried balance with its kind (tuition/transport), amount and the guardian account it belongs to. */
function PreviousSheet({ open, onOpenChange, kids }: { open: boolean; onOpenChange: (o: boolean) => void; kids: Fin[] }) {
  const rows = kids.flatMap((f) => (f.previous ?? []).map((p) => ({ f, p })));
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md" dir="rtl">
      <SheetHeader><SheetTitle>تفاصيل الرصيد السابق</SheetTitle></SheetHeader>
      {!rows.length ? <p className="mt-4 text-sm text-muted-foreground">لا يوجد رصيد سابق.</p> : <ul className="mt-4 space-y-3">{rows.map(({ f, p }) => {
        const b = p.obligation.balance; const credit = num(b.credit) > 0;
        return <li key={p.carry_id} className="space-y-1 rounded-xl border bg-card p-3 text-sm">
          <div className="flex items-center justify-between gap-2"><span className="font-semibold">{KIND_LABEL[String(p.obligation.kind)] ?? String(p.obligation.kind)}</span><span className={credit ? "font-bold text-emerald-600" : "font-bold text-destructive"}>{money(credit ? num(b.credit) : num(b.remaining))}</span></div>
          <div className="text-xs text-muted-foreground">{credit ? "رص��د دائن (لصالح ولي الأمر)" : "رصيد مدين متبقٍ"} · {fy(p.year)} · {p.school}{p.days_late ? ` · متأخر ${p.days_late} يومًا` : ""}</div>
          <div className="text-xs">حساب ولي الأمر: <span className="font-medium">{String(f.student["name"])}</span>{f.student["guardian_name"] ? ` — ${String(f.student["guardian_name"])}` : ""}</div>
        </li>; })}</ul>}
    </SheetContent>
  </Sheet>;
}
