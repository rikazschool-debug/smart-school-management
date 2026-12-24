import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { Bars, Panel } from "@/components/dashboard/kit";
import { SF_KEY } from "@/lib/student-finance/labels";
import { money, fy } from "./sf-i18n";
import { t as tx, useT } from "@/i18n";
import { useSchoolYear } from "@/lib/workspace-year";

/** Finance KPIs on the branch home: rendered only when sf_can(view) is true; numbers are sf_dashboard (same query as the finance dashboard), never recomputed here. */
export function HomeFinance({ schoolId }: { schoolId: string }) {
  const tx = useT();
  const scope = useSchoolYear(schoolId);
  const can = useQuery({
    queryKey: [...SF_KEY, "can-view", schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_can", {
        _school: schoolId,
        _action: "view",
      });
      return !error && data === true;
    },
    retry: false,
  });
  const selectedYear = scope.year;
  const yid = selectedYear?.["id"] as string | undefined;
  const q = useQuery({
    enabled: !!yid,
    queryKey: [...SF_KEY, "dashboard", schoolId, yid],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_dashboard", {
        _school: schoolId,
        _year: yid,
      });
      if (error) throw error;
      return data as Row;
    },
    retry: false,
  });
  if (can.data !== true || !yid || q.error) return null;
  const d = q.data ?? {};
  const n = (k: string) => Number(d[k] ?? 0);
  const pct =
    n("net") > 0 ? `${Math.round((Math.min(n("recorded"), n("net")) * 100) / n("net"))}%` : "—";
  const tiles: [string, number | string, string, ("bad" | "good")?][] = [
    [tx("sf.052"), money(n("tuition")), "reports"],
    [tx("sf.053"), money(n("transport")), "transport"],
    [tx("sf.054"), money(n("discount")), "discounts"],
    [tx("sf.378"), money(n("net")), "accounts"],
    [tx("sf.098"), money(n("previous_remaining")), "previous"],
    [tx("sf.312"), money(n("remaining") + n("previous_remaining")), "arrears"],
    [tx("sf.074"), money(n("recorded") + n("previous_collected")), "receipts", "good"],
    [tx("sf.075"), money(n("remaining") + n("previous_remaining")), "arrears"],
    [tx("sf.322"), money(n("overdue") + n("previous_overdue")), "arrears", "bad"],
    [tx("sf.061"), money(n("credit") + n("previous_credit")), "previous"],
    [tx("sf.316"), money(n("today")), "receipts"],
    [tx("sf.317"), money(n("month")), "receipts"],
    [tx("sf.379"), pct, "dashboard", "good"],
  ];
  const monthly = ((d["monthly"] as Row[] | undefined) ?? []).slice().reverse();
  const status: [string, number][] = [
    [tx("sf.338"), n("paid_full")],
    [tx("sf.296"), n("paid_partial")],
    [tx("sf.297"), n("unpaid")],
    [tx("sf.293"), n("exempt")],
  ];
  const search = (v: string) => ({ b: schoolId, y: yid, v }) as never;
  return (
    <Panel
      title={tx("sf.t36", { p0: fy(String(selectedYear?.["name"] ?? "")) })}
      to="/app/finance"
      cta={tx("sf.380")}
      className="lg:col-span-3"
    >
      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">{tx("sf.373")}</p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7">
            {tiles.map(([l, v, to, tone]) => (
              <Link
                key={l}
                to="/app/finance"
                search={search(to)}
                className="rounded-xl border bg-card p-3 transition-colors hover:border-primary hover:bg-muted/40"
              >
                <div className="text-xs text-muted-foreground">{l}</div>
                <div
                  className={
                    "mt-1 font-bold tabular-nums " +
                    (tone === "bad" ? "text-destructive" : tone === "good" ? "text-primary" : "")
                  }
                >
                  {v}
                </div>
              </Link>
            ))}
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {(
              [
                [
                  tx("sf.336"),
                  monthly.map((m) => ({
                    name: String(m["month"]),
                    value: Number(m["amount"] ?? 0),
                  })),
                  0,
                ],
                [
                  tx("sf.381"),
                  [
                    { name: tx("sf.382"), value: n("net") },
                    { name: tx("sf.004"), value: n("recorded") },
                    { name: tx("sf.080"), value: n("remaining") },
                  ],
                  1,
                ],
                [tx("sf.383"), status.map(([name, value]) => ({ name, value })), 2],
              ] as [string, { name: string; value: number }[], number][]
            ).map(([t, data, c]) => (
              <div key={t} className="rounded-xl border p-2">
                <h3 className="mb-1 text-xs font-semibold text-muted-foreground">{t}</h3>
                <Bars data={data} color={c} height={170} />
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
