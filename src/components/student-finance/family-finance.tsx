import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { WafeqAccountDocuments } from "./wafeq-account-documents";
import { StatementButton } from "./statement";
import { arabicError } from "@/lib/session";
import { SF_KEY, num, type Obligation } from "@/lib/student-finance/labels";
import {
  KIND_LABEL,
  METHOD_LABEL,
  TERM_LABEL,
  TRANSPORT_LABEL,
  money,
  paymentState,
  fmtDateTime,
  fmtDateShort,
  fy,
} from "./sf-i18n";
import { t as tx, tl, useT } from "@/i18n";
import { PreviousDetail, type PrevTarget } from "./previous-detail";
import { PayNow } from "./pay-now";
import { GatewayDetails } from "./gateway-details";
import { WafeqStudentInvoices } from "./wafeq-invoices";
import { FamilyBanking } from "@/components/banking/family-banking";

type Prev = {
  carry_id: string;
  direction: string;
  year: string;
  school: string;
  days_late: number | null;
  obligation: Obligation & { due_date?: string | null };
};
type Fin = {
  student: Row;
  updated_at: string;
  year_key: string | null;
  obligations: Obligation[];
  previous: Prev[];
  transport: Row[];
  discounts: Row[];
  summary: Record<string, Row>;
};
type Family = { children: Fin[]; years: string[] };
const sumOf = (os: Obligation[], k: keyof Obligation["balance"]) =>
  os.reduce((s, o) => s + num(o.balance[k]), 0);
const prevSum = (f: Fin, k: keyof Obligation["balance"]) =>
  (f.previous ?? []).reduce((s, p) => s + num(p.obligation.balance[k]), 0);

/** One family finance source (sf_family) shared by the home «الرصيد المالي» box and the detailed accounts. */
export function useFamilyFinance(year: string | null) {
  return useQuery({
    queryKey: [...SF_KEY, "family", year ?? ""],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_family", { _year: year });
      if (error) throw error;
      return data as Family;
    },
    retry: false,
  });
}
/** Total still to pay in the shown year: this year's remaining + previous balances remaining (each counted once). */
export function familyDue(d: Family | undefined) {
  if (!d?.children.length) return null;
  const live = d.children.flatMap((f) => f.obligations.filter((o) => o.status !== "void"));
  const prev = d.children.reduce((s, f) => s + prevSum(f, "remaining"), 0);
  if (!live.length && !d.children.some((f) => f.previous?.length)) return null;
  return sumOf(live, "remaining") + prev;
}

/**
 * Guardian «الحسابات المالية»: family summary, then every linked child by name; picking a child shows his own fees, previous balance and receipts.
 * Read-only views of sf_family / sf_family_previous / sf_student_receipts — the server checks the guardian link on each.
 * `child`/`onChild` let the page keep the chosen child in the URL (side menu); without them the choice is local (home page).
 */
export function FamilyFinance({
  child,
  onChild,
}: { child?: string | null; onChild?: (id: string | null) => void } = {}) {
  const tx = useT();
  const [year, setYear] = useState<string | null>(null);
  const q = useFamilyFinance(year);
  const [own, setOwn] = useState<string | null>(null);
  const [prev, setPrev] = useState<PrevTarget | null>(null);
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (
      <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
        {(q.error as { code?: string }).code === "42501" ? tx("sf.050") : arabicError(q.error)}
      </p>
    );
  const kids = q.data?.children ?? [];
  const yearsList = [...(q.data?.years ?? [])].sort().reverse();
  const shownYear = year ?? kids[0]?.year_key ?? "";
  const live = (f: Fin) => f.obligations.filter((o) => o.status !== "void");
  const all = kids.flatMap(live);
  const by = (k: string) => all.filter((o) => o.kind === k);
  const liveIds = new Set(all.map((o) => o.id));
  const sib = kids
    .flatMap((f) => f.discounts)
    .filter(
      (d) =>
        liveIds.has(String(d["obligation_id"])) &&
        d["active"] !== false &&
        (d["snapshot"] as Row | undefined)?.["sibling_min"] != null,
    )
    .reduce((s, d) => s + num(d["amount"]), 0);
  const net = sumOf(all, "net"),
    rec = sumOf(all, "recorded");
  const prevRem = kids.reduce((s, f) => s + prevSum(f, "remaining"), 0),
    prevCredit = kids.reduce((s, f) => s + prevSum(f, "credit"), 0);
  const overdue = kids.reduce(
    (s, f) =>
      s +
      (f.previous ?? [])
        .filter((p) => p.days_late)
        .reduce((a, p) => a + num(p.obligation.balance.remaining), 0),
    0,
  );
  const kpis: [string, string][] = [
    [tx("sf.051"), String(kids.length)],
    [tx("sf.052"), money(sumOf(by("tuition"), "gross"))],
    [tx("sf.053"), money(sumOf(by("transport"), "gross"))],
    [tx("sf.054"), money(sumOf(all, "discount"))],
    [tx("sf.055"), money(sib)],
    [tx("sf.056"), money(net)],
    [tx("sf.057"), money(rec)],
    [tx("sf.058"), money(sumOf(all, "remaining"))],
    [tx("sf.059"), money(prevRem)],
    [tx("sf.060"), money(sumOf(all, "remaining") + prevRem)],
    [tx("sf.061"), money(sumOf(all, "credit") + prevCredit)],
    [tx("sf.062"), money(overdue)],
  ];
  const latest = kids
    .map((k) => k.updated_at)
    .sort()
    .at(-1);
  const picked = onChild ? (child ?? null) : own;
  const pick = (id: string | null) => (onChild ? onChild(id) : setOwn(id));
  const cur = kids.find((f) => String(f.student["id"]) === picked) ?? null;
  const tile = "rounded-xl border bg-card p-3";
  return (
    <div className="space-y-6">
      <section className="space-y-3" data-testid="family-summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{tx("sf.092")}</h2>
            <p className="text-xs text-muted-foreground">{tl("ملخص الأسرة")}</p>
          </div>
          <span className="flex flex-wrap gap-2">
            {yearsList.length > 1 ? (
              <select
                aria-label={tx("sf.063")}
                className={selectCls("min-w-40", true)}
                value={shownYear}
                onChange={(e) => setYear(e.target.value)}
              >
                {yearsList.map((y) => (
                  <option key={y} value={y}>
                    {fy(y)}
                  </option>
                ))}
              </select>
            ) : (
              shownYear && (
                <span className="rounded-full bg-secondary px-3 py-1 text-sm font-bold text-primary">
                  {fy(shownYear)}
                </span>
              )
            )}
            {kids.length > 1 && (
              <StatementButton
                students={kids.map((k) => ({
                  id: String(k.student["id"]),
                  name: String(k.student["name"]),
                }))}
                title={tx("sf.064")}
              />
            )}
          </span>
        </div>
        {!kids.length ? (
          <p className="text-sm text-muted-foreground">{tx("sf.093")}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {kpis.map(([l, v], i) =>
                i === 8 ? (
                  <button
                    key={l}
                    type="button"
                    data-testid="family-previous"
                    onClick={() => setPrev({ studentId: null, amount: prevRem })}
                    className={tile + " text-start transition-colors hover:border-primary"}
                  >
                    <div className="text-xs text-muted-foreground">{l}</div>
                    <div className="mt-1 font-bold tabular-nums text-primary underline decoration-dotted underline-offset-4">
                      {v}
                    </div>
                  </button>
                ) : (
                  <div key={l} className={tile}>
                    <div className="text-xs text-muted-foreground">{l}</div>
                    <div className="mt-1 font-bold tabular-nums">{v}</div>
                  </div>
                ),
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {tx("sf.m02", { p0: latest ? fmtDateTime(latest) : "—" })}
            </p>
          </>
        )}
      </section>
      <FamilyBanking />
      {kids.length > 0 && (
        <section className="space-y-3" data-testid="family-children">
          <h3 className="font-bold">
            {tl("الأبناء")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              · {tl("اختر ابنًا لعرض رسومه وسنداته")}
            </span>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {kids.map((f) => {
              const id = String(f.student["id"]);
              const os = live(f);
              const pr = prevSum(f, "remaining");
              const on = picked === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(on ? null : id)}
                  className={
                    "min-w-0 rounded-xl border p-3 text-start transition-colors " +
                    (on
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "bg-card hover:border-primary")
                  }
                >
                  <span className="block truncate font-semibold">{String(f.student["name"])}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {String(f.student["school"])}
                  </span>
                  <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    <span>
                      {tl("المتبقي من رسوم العام")}:{" "}
                      <b className="tabular-nums">
                        {os.length ? money(sumOf(os, "remaining")) : tl("غير مهيّأة")}
                      </b>
                    </span>
                    {pr > 0 && (
                      <span className="text-destructive">
                        {tx("sf.547")}: <b className="tabular-nums">{money(pr)}</b>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {cur && (
            <ChildPanel
              f={cur}
              onPrev={(amount) =>
                setPrev({
                  studentId: String(cur.student["id"]),
                  amount,
                  name: String(cur.student["name"]),
                })
              }
            />
          )}
        </section>
      )}
      <FamilyReceipts kids={cur ? [cur] : kids} single={!!cur} />
      <PreviousDetail
        source={{ mode: "family", year }}
        target={prev}
        onClose={() => setPrev(null)}
      />
    </div>
  );
}

/** The chosen child's own figures: tuition, transport (only when subscribed), discounts, net, paid, remaining and previous balance. */
function ChildPanel({ f, onPrev }: { f: Fin; onPrev: (amount: number) => void }) {
  const tx = useT();
  const os = f.obligations.filter((o) => o.status !== "void");
  const tu = os.filter((o) => o.kind === "tuition"),
    bus = os.filter((o) => o.kind === "transport");
  const subscribed = bus.length > 0 || f.transport.some((t) => t["active"] !== false);
  const pr = prevSum(f, "remaining"),
    pc = prevSum(f, "credit"),
    hasPrev = (f.previous ?? []).length > 0;
  // fees not set up for the year are never shown as zero
  const unset = tl("غير مهيّأة");
  const v = (n: number) => (os.length ? money(n) : unset);
  const tiles: [string, string][] = [
    [tx("sf.052"), tu.length ? money(sumOf(tu, "gross")) : unset],
    ...(subscribed
      ? [[tx("sf.053"), bus.length ? money(sumOf(bus, "gross")) : unset] as [string, string]]
      : []),
    [tx("sf.054"), v(sumOf(os, "discount"))],
    [tx("sf.056"), v(sumOf(os, "net"))],
    [tx("sf.057"), v(sumOf(os, "recorded"))],
    [tx("sf.058"), v(sumOf(os, "remaining"))],
  ];
  const box = "rounded-xl border bg-background p-3";
  return (
    <div className="rounded-2xl border bg-card" data-testid="child-panel">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h4 className="font-bold">
          {tl("رسوم")} {String(f.student["name"])}
        </h4>
        <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-primary">
          {fy(f.year_key)}
        </span>
        {!os.length && (
          <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-semibold">
            {tl("رسوم العام غير مهيّأة")}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([l, val]) => (
          <div key={l} className={box}>
            <div className="text-xs text-muted-foreground">{l}</div>
            <div
              className={
                "mt-1 font-bold tabular-nums " + (val === unset ? "text-muted-foreground" : "")
              }
            >
              {val}
            </div>
          </div>
        ))}
        {hasPrev ? (
          <button
            type="button"
            data-testid="child-previous"
            onClick={() => onPrev(pr)}
            className={box + " text-start transition-colors hover:border-primary"}
          >
            <div className="text-xs text-muted-foreground">{tx("sf.547")}</div>
            <div
              className={
                "mt-1 font-bold tabular-nums underline decoration-dotted underline-offset-4 " +
                (pr > 0 ? "text-destructive" : "text-primary")
              }
            >
              {money(pr)}
            </div>
            {pc > 0 && (
              <div className="text-[11px] font-semibold text-emerald-700">
                {tl("دائن")} {money(pc)}
              </div>
            )}
          </button>
        ) : (
          <div className={box}>
            <div className="text-xs text-muted-foreground">{tx("sf.547")}</div>
            <div className="mt-1 font-bold tabular-nums">{money(0)}</div>
          </div>
        )}
      </div>
      <ChildTable f={f} />
    </div>
  );
}

/** Child page «البيانات المالية»: the same sf_family row as the family accounts (current year + previous balances). */
export function ChildFinance({ studentId }: { studentId: string }) {
  const tx = useT();
  const q = useFamilyFinance(null);
  if (q.isLoading) return <LoadingState />;
  const f = q.data?.children.find((c) => String(c.student["id"]) === studentId);
  if (q.error || !f)
    return (
      <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
        {q.error ? arabicError(q.error) : tx("sf.067")}
      </p>
    );
  return (
    <div className="rounded-xl border bg-card">
      <p className="p-3 pb-0 text-sm font-semibold">
        {tx("sf.063")} {fy(f.year_key)}
      </p>
      <ChildTable f={f} />
    </div>
  );
}

function ChildTable({ f }: { f: Fin }) {
  const tx = useT();
  const os = f.obligations.filter((o) => o.status !== "void");
  const cell = (k: string, t: number) => os.find((o) => o.kind === k && o.term === t);
  const tr = f.transport.find((t) => t["active"] !== false);
  const row = (label: string, pick: (t: number) => number | null) => {
    const a = pick(1),
      b = pick(2);
    return (
      <tr key={label} className="border-t">
        <td className="p-2">{label}</td>
        <td className="p-2">{a == null ? "—" : money(a)}</td>
        <td className="p-2">{b == null ? "—" : money(b)}</td>
        <td className="p-2 font-semibold">
          {a == null && b == null ? "—" : money((a ?? 0) + (b ?? 0))}
        </td>
      </tr>
    );
  };
  const line = (k: string, key: keyof Obligation["balance"]) => (t: number) => {
    const o = cell(k, t);
    return o ? num(o.balance[key]) : null;
  };
  const tot = (key: keyof Obligation["balance"]) => (t: number) => {
    const xs = os.filter((o) => o.term === t);
    return xs.length ? sumOf(xs, key) : null;
  };
  const credit = sumOf(os, "credit");
  return (
    <div className="space-y-2 border-t p-3">
      <WafeqStudentInvoices
        key={String(f.student["id"])}
        studentId={String(f.student["id"])}
        obligations={[]}
      />
      <PayNow key={String(f.student["id"])} studentId={String(f.student["id"])} obligations={os} />
      <StatementButton
        students={[{ id: String(f.student["id"]), name: String(f.student["name"]) }]}
        title={tx("sf.t07", { p0: String(f.student["name"]) })}
      />
      <p className="text-xs text-muted-foreground">
        {tx("sf.071")}:{" "}
        {tr
          ? tx("sf.t08", {
              p0: TRANSPORT_LABEL[String(tr["transport_type"])] ?? "—",
            })
          : tx("sf.068")}{" "}
        · {tx("sf.519")}:{" "}
        {os.length
          ? [1, 2].map((t) => `${TERM_LABEL(t)}: ${paymentState(cell("tuition", t))}`).join(" · ")
          : tx("sf.065")}
      </p>
      {f.transport
        .filter((t) => t["active"] !== false)
        .map((t) => (
          <p key={t["id"]} className="break-words text-xs">
            {TERM_LABEL(t["term"])} · العنوان: {t["address"] || "—"}
          </p>
        ))}
      {!os.length ? (
        <p className="text-sm text-muted-foreground">
          {f.student["placed"] === false ? tx("sf.069") : tx("sf.070")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-2 text-start">{tx("sf.094")}</th>
                <th className="p-2 text-start">{tx("sf.095")}</th>
                <th className="p-2 text-start">{tx("sf.096")}</th>
                <th className="p-2 text-start">{tx("sf.097")}</th>
              </tr>
            </thead>
            <tbody>
              {(["tuition", "transport"] as const).flatMap((k) => {
                const n = k === "tuition" ? tx("sf.052") : tx("sf.071");
                return [
                  row(k === "tuition" ? tx("sf.052") : tx("sf.072"), line(k, "gross")),
                  row(tx("sf.t09", { p0: n }), line(k, "discount")),
                  row(tx("sf.t10", { p0: n }), line(k, "net")),
                  row(tx("sf.t11", { p0: n }), line(k, "recorded")),
                  row(tx("sf.t12", { p0: n }), line(k, "remaining")),
                ];
              })}
              {row(tx("sf.073"), tot("net"))}
              {row(tx("sf.074"), tot("recorded"))}
              {row(tx("sf.075"), tot("remaining"))}
            </tbody>
          </table>
        </div>
      )}
      {credit > 0 && <p className="text-sm font-semibold">{tx("sf.m04", { p0: money(credit) })}</p>}
      {(f.previous ?? []).length > 0 && (
        <div className="space-y-1">
          <h4 className="text-sm font-semibold">{tx("sf.098")}</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {[
                    tx("sf.076"),
                    tx("sf.077"),
                    tx("sf.078"),
                    tx("sf.079"),
                    tx("sf.004"),
                    tx("sf.080"),
                    tx("sf.081"),
                  ].map((h) => (
                    <th key={h} className="p-2 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {f.previous.map((p) => {
                  const b = p.obligation.balance;
                  return (
                    <tr key={p.carry_id} className="border-t">
                      <td className="p-2">{fy(p.year)}</td>
                      <td className="p-2">{p.school}</td>
                      <td className="p-2">
                        {KIND_LABEL[p.obligation.kind]} — {TERM_LABEL(p.obligation.term)}
                      </td>
                      <td className="p-2">{money(b.net)}</td>
                      <td className="p-2">{money(b.recorded)}</td>
                      <td className="p-2 font-semibold">
                        {num(b.credit) > 0
                          ? tx("sf.t05", { p0: money(b.credit) })
                          : money(b.remaining)}
                      </td>
                      <td className="p-2">
                        {p.days_late
                          ? tx("sf.t13", { p0: p.days_late })
                          : num(b.remaining) > 0
                            ? tx("sf.082")
                            : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function FamilyReceipts({ kids, single = false }: { kids: Fin[]; single?: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">
        سندات القبض من وافق
        {single && kids[0] ? ` — ${String(kids[0].student["name"])}` : ""}
      </h2>
      <p className="text-sm text-muted-foreground">
        السندات الرسمية ومبالغها وأرقامها من وافق فقط.
      </p>
      <WafeqAccountDocuments
        mode="receipts"
        students={kids.map((k) => ({
          id: String(k.student["id"]),
          name: String(k.student["name"]),
        }))}
      />
    </section>
  );
}
