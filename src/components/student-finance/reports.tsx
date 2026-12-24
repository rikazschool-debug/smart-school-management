import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileBarChart, Search } from "lucide-react";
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
  METHOD_LABEL,
  TERM_LABEL,
  TRANSPORT_LABEL,
  money,
  lazyMap,
  lazyList,
  fy,
} from "./sf-i18n";
import { StudentFinance } from "./student-finance";
import { useStudentSearch } from "./search";
import { useRowSelect } from "./row-select";
import { t as tx, useT } from "@/i18n";
import { gatewayPayment } from "@/lib/student-finance/gateway-payment";

type Cell = string | number;
type Src = "ob" | "col" | "disc" | "tr" | "bus" | "adj" | "rcpt" | "pend";
/** One report line; the standard fields drive the shared filters, cells are what is shown/exported. */
type O<T> = T | undefined;
type Rec = {
  sid?: O<string>;
  name?: O<string>;
  grade?: O<string>;
  stage?: O<string>;
  term?: O<number>;
  kind?: O<string>;
  date?: O<string>;
  method?: O<string>;
  actor?: O<string>;
  pay?: O<string>;
  amount: number;
  cells: Cell[];
};
type Rep = {
  key: string;
  group: string;
  title: string;
  src: Src;
  headers: string[];
  build: (d: Row[]) => Rec[];
  total?: string;
};

const RPC: Record<Src, string> = {
  ob: "sf_obligation_lines",
  col: "sf_collection_lines",
  disc: "sf_discount_list",
  tr: "sf_transport_accounts",
  bus: "sf_bus_occupancy",
  adj: "sf_adjustments",
  rcpt: "sf_receipts",
  pend: "sf_pending_creation",
};
const B = (r: Row) => (r["balance"] ?? {}) as Row;
const cls = (r: Row) => (r["cls"] ?? {}) as Row;
const yr = (v: unknown) => (v ? fy(String(v)) : "—");
const payState = (r: Row) => {
  const b = B(r);
  if (r["status"] === "exempt" || r["exempt"]) return tx("sf.293");
  if (num(b["credit"]) > 0) return tx("sf.452");
  if (num(b["net"]) === 0) return tx("sf.293");
  if (num(b["remaining"]) <= 0) return tx("sf.295");
  if (num(b["recorded"]) > 0) return tx("sf.296");
  return tx("sf.297");
};
const live = (d: Row[]) => d.filter((r) => r["status"] !== "void");
const base = (r: Row): Omit<Rec, "amount" | "cells"> => ({
  sid: String(r["student_id"] ?? ""),
  name: String(r["name"] ?? ""),
  grade: String(cls(r)["grade"] ?? ""),
  stage: String(cls(r)["stage"] ?? ""),
  term: num(r["term"]) || undefined,
  kind: r["kind"] ? String(r["kind"]) : r["fee_kind"] ? String(r["fee_kind"]) : undefined,
});

const OB_H = lazyList(() => [
  tx("sf.000"),
  tx("sf.124"),
  tx("sf.426"),
  tx("sf.113"),
  tx("sf.131"),
  tx("sf.241"),
  tx("sf.291"),
  tx("sf.292"),
  tx("sf.004"),
  tx("sf.080"),
  tx("sf.084"),
]);
const obRec = (r: Row): Rec => {
  const b = B(r);
  return {
    ...base(r),
    pay: payState(r),
    amount: num(b["remaining"]),
    cells: [
      String(r["name"]),
      [cls(r)["grade"], cls(r)["section"]].filter(Boolean).join(" / "),
      yr(r["year"]),
      TERM_LABEL(num(r["term"])),
      KIND_LABEL[String(r["kind"])] ?? "",
      money(b["gross"]),
      money(b["discount"]),
      money(b["net"]),
      money(b["recorded"]),
      money(b["remaining"]),
      payState(r),
    ],
  };
};
const obs = (f: (r: Row) => boolean) => (d: Row[]) => live(d).filter(f).map(obRec);
/** per-student totals from obligation lines (one row per student) */
const perStudent = (
  d: Row[],
  f: (t: {
    rem: number;
    credit: number;
    rec: number;
    net: number;
    exempt: boolean;
    overdue: boolean;
    prev: number;
    r: Row;
  }) => boolean,
): Rec[] => {
  const m = new Map<
    string,
    {
      rem: number;
      credit: number;
      rec: number;
      net: number;
      exempt: boolean;
      overdue: boolean;
      prev: number;
      r: Row;
    }
  >();
  for (const r of live(d)) {
    const k = String(r["student_id"]);
    const t = m.get(k) ?? {
      rem: 0,
      credit: 0,
      rec: 0,
      net: 0,
      exempt: false,
      overdue: false,
      prev: 0,
      r,
    };
    const b = B(r);
    t.rem += num(b["remaining"]);
    t.credit += num(b["credit"]);
    t.rec += num(b["recorded"]);
    t.net += num(b["net"]);
    t.exempt ||= r["status"] === "exempt";
    t.overdue ||= !!r["overdue"];
    if (r["previous"]) t.prev += num(b["remaining"]);
    m.set(k, t);
  }
  return [...m.values()].filter(f).map((t) => ({
    ...base(t.r),
    kind: undefined,
    term: undefined,
    amount: t.rem,
    cells: [
      String(t.r["name"]),
      [cls(t.r)["grade"], cls(t.r)["section"]].filter(Boolean).join(" / "),
      t.r["placed"] ? tx("sf.453") : tx("sf.454"),
      money(t.net),
      money(t.rec),
      money(t.rem),
      money(t.prev),
      money(t.credit),
    ],
  }));
};
const ST_H = lazyList(() => [
  tx("sf.000"),
  tx("sf.124"),
  tx("sf.455"),
  tx("sf.292"),
  tx("sf.004"),
  tx("sf.080"),
  tx("sf.456"),
  tx("sf.452"),
]);
/** grouped totals (no student rows) */
const grouped =
  (label: string, key: (r: Row) => string, val: (r: Row) => number) =>
  (d: Row[]): Rec[] => {
    const m = new Map<string, { n: number; v: number }>();
    for (const r of d) {
      const k = key(r) || "—";
      const t = m.get(k) ?? { n: 0, v: 0 };
      t.n++;
      t.v += val(r);
      m.set(k, t);
    }
    return [...m.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, t]) => ({ amount: t.v, cells: [k, t.n, money(t.v)] }))
      .map((x) => ({ ...x, name: label }));
  };
const G_H = (l: string) => [l, tx("sf.457"), tx("sf.087")];
const COL_H = lazyList(() => [
  tx("sf.031"),
  tx("sf.085"),
  tx("sf.000"),
  tx("sf.124"),
  tx("sf.348"),
  tx("sf.271"),
  tx("sf.088"),
  tx("sf.458"),
  "بوابة الدفع",
  "مرجع المعاملة",
  tx("sf.087"),
]);
const okCol = (d: Row[]) => d.filter((r) => r["status"] !== "reversed");
const colRec = (r: Row): Rec => ({
  ...base(r),
  date: String(r["paid_at"]),
  method: String(r["method"]),
  actor: String(r["actor"]),
  amount: num(r["amount"]),
  cells: [
    String(r["paid_at"]),
    String(r["receipt"] ?? "—"),
    String(r["name"]),
    [cls(r)["grade"], cls(r)["section"]].filter(Boolean).join(" / "),
    `${KIND_LABEL[String(r["kind"])] ?? ""} — ${TERM_LABEL(num(r["term"]))}`,
    `${yr(r["year"])}${r["previous"] ? " (" + tx("sf.547") + ")" : ""}`,
    METHOD_LABEL[String(r["method"])] ?? String(r["method"]),
    String(r["actor"] || "—"),
    gatewayPayment(r)?.name ?? "—",
    gatewayPayment(r)?.transaction ?? String(r["ref"] || "—"),
    money(r["amount"]),
  ],
});
const DISC_H = lazyList(() => [
  tx("sf.000"),
  tx("sf.124"),
  tx("sf.426"),
  tx("sf.113"),
  tx("sf.291"),
  tx("sf.078"),
  tx("sf.132"),
  tx("sf.402"),
  tx("sf.084"),
]);
const discRec = (r: Row): Rec => ({
  ...base(r),
  amount: num(r["amount"]),
  cells: [
    String(r["name"]),
    String(cls(r)["grade"] ?? ""),
    yr(r["year"]),
    TERM_LABEL(num(r["term"])),
    String(r["discount"]),
    KIND_LABEL[String(r["fee_kind"])] ?? "",
    money(r["amount"]),
    r["automatic"] ? tx("sf.180") : tx("sf.386"),
    r["active"] ? tx("sf.388") : r["manual_override"] ? tx("sf.459") : tx("sf.090"),
  ],
});
const TR_H = lazyList(() => [
  tx("sf.000"),
  tx("sf.124"),
  tx("sf.243"),
  tx("sf.113"),
  tx("sf.128"),
  tx("sf.241"),
  tx("sf.291"),
  tx("sf.004"),
  tx("sf.080"),
  tx("sf.084"),
]);
const trRec = (r: Row): Rec => {
  const b = B(r);
  return {
    ...base(r),
    kind: "transport",
    amount: num(b["remaining"]),
    cells: [
      String(r["name"]),
      String(cls(r)["grade"] ?? ""),
      String(r["bus"] ?? "—"),
      TERM_LABEL(num(r["term"])),
      r["active"] ? (TRANSPORT_LABEL[String(r["transport_type"])] ?? "—") : tx("sf.068"),
      money(b["gross"]),
      money(b["discount"]),
      money(b["recorded"]),
      money(b["remaining"]),
      `${r["exempt"] ? tx("sf.293") : payState(r)}${r["overdue"] ? " · " + tx("sf.299") : ""}`,
    ],
  };
};
const ADJ_H = lazyList(() => [
  tx("sf.460"),
  tx("sf.031"),
  tx("sf.000"),
  tx("sf.131"),
  tx("sf.461"),
  tx("sf.462"),
  tx("sf.431"),
  tx("sf.038"),
]);
const ADJ: Record<string, string> = lazyMap(() => ({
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
  carry_apply: tx("sf.463"),
}));
const adj =
  (f: (r: Row) => boolean) =>
  (d: Row[]): Rec[] =>
    d.filter(f).map((r) => ({
      ...base(r),
      date: String(r["created_at"]).slice(0, 10),
      actor: String(r["actor"]),
      amount: r["action"] === "credit_apply" || r["action"] === "credit_refund" ? num(r["new"]) : 0,
      cells: [
        String(r["number"]),
        String(r["created_at"]).slice(0, 10),
        String(r["name"] ?? "—"),
        ADJ[String(r["action"])] ?? String(r["action"]),
        r["old"] == null ? "—" : money(r["old"]),
        r["new"] == null ? "—" : money(r["new"]),
        String(r["actor"] || "—"),
        String(r["reason"] ?? "—"),
      ],
    }));
const RC_H = lazyList(() => [
  tx("sf.085"),
  tx("sf.258"),
  tx("sf.000"),
  tx("sf.273"),
  tx("sf.464"),
  tx("sf.276"),
  tx("sf.277"),
  tx("sf.084"),
]);
// totals use the part of each receipt belonging to the selected year (server year_amount), so a two-year receipt is never counted twice
const rc =
  (f: (r: Row) => boolean) =>
  (d: Row[]): Rec[] =>
    d.filter(f).map((r) => {
      const s = (r["snapshot"] ?? {}) as Row;
      return {
        sid: String(r["student_id"] ?? s["student"]?.id ?? ""),
        name: String(s["student"]?.name ?? ""),
        date: String(s["paid_at"]),
        method: String(s["method"]),
        actor: String(s["actor"] ?? ""),
        amount: r["status"] === "cancelled" ? 0 : num(r["year_amount"] ?? s["amount"]),
        cells: [
          String(r["number"]),
          String(s["paid_at"]),
          String(s["student"]?.name ?? ""),
          money(s["amount"]),
          money(r["status"] === "cancelled" ? 0 : (r["year_amount"] ?? s["amount"])),
          METHOD_LABEL[String(s["method"])] ?? "",
          String(s["ref"] || "—"),
          r["status"] === "cancelled" ? tx("sf.090") : tx("sf.269"),
        ],
      };
    });

const T = "tuition",
  TR = "transport";
export const REPORTS: Rep[] = lazyList(() => [
  // 1 fees & obligations
  {
    key: "fees_tuition",
    group: tx("sf.309"),
    title: tx("sf.465"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !r["previous"] && r["kind"] === T),
  },
  {
    key: "fees_transport",
    group: tx("sf.309"),
    title: tx("sf.466"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !r["previous"] && r["kind"] === TR),
  },
  {
    key: "fees_net",
    group: tx("sf.309"),
    title: tx("sf.467"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !r["previous"]),
  },
  {
    key: "dues",
    group: tx("sf.309"),
    title: tx("sf.468"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => num(B(r)["remaining"]) > 0),
  },
  {
    key: "overdue",
    group: tx("sf.309"),
    title: tx("sf.333"),
    src: "ob",
    headers: [...OB_H, tx("sf.304")],
    build: (d) =>
      live(d)
        .filter((r) => r["overdue"])
        .map((r) => {
          const x = obRec(r);
          x.cells.push(num(r["days_late"]));
          return x;
        }),
  },
  {
    key: "dues_stage",
    group: tx("sf.309"),
    title: tx("sf.469"),
    src: "ob",
    headers: G_H(tx("sf.123")),
    build: (d) =>
      grouped(
        "",
        (r) => String(cls(r)["stage"] ?? ""),
        (r) => num(B(r)["remaining"]),
      )(live(d)),
  },
  {
    key: "dues_grade",
    group: tx("sf.309"),
    title: tx("sf.470"),
    src: "ob",
    headers: G_H(tx("sf.124")),
    build: (d) =>
      grouped(
        "",
        (r) => String(cls(r)["grade"] ?? ""),
        (r) => num(B(r)["remaining"]),
      )(live(d)),
  },
  {
    key: "dues_term",
    group: tx("sf.309"),
    title: tx("sf.471"),
    src: "ob",
    headers: G_H(tx("sf.113")),
    build: (d) =>
      grouped(
        "",
        (r) => `${yr(r["year"])} — ${TERM_LABEL(num(r["term"]))}`,
        (r) => num(B(r)["remaining"]),
      )(live(d)),
  },
  {
    key: "pending",
    group: tx("sf.309"),
    title: tx("sf.227"),
    src: "pend",
    headers: [tx("sf.000"), tx("sf.124"), tx("sf.239"), tx("sf.038")],
    build: (d) =>
      d.map((r) => ({
        sid: String(r["student_id"]),
        name: String(r["name"]),
        amount: 0,
        cells: [
          String(r["name"]),
          String(r["grade"] ?? ""),
          String(r["section"] ?? ""),
          r["reason"] === "no_price" ? tx("sf.233") : String(r["reason"] ?? ""),
        ],
      })),
  },
  {
    key: "no_due",
    group: tx("sf.309"),
    title: tx("sf.472"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => r["status"] === "pending" && !r["due_date"] && num(B(r)["remaining"]) > 0),
  },
  // 2 collections
  {
    key: "col_all",
    group: tx("sf.313"),
    title: tx("sf.473"),
    src: "col",
    headers: COL_H,
    build: (d) => okCol(d).map(colRec),
  },
  {
    key: "col_day",
    group: tx("sf.313"),
    title: tx("sf.337"),
    src: "col",
    headers: G_H(tx("sf.474")),
    build: (d) =>
      grouped(
        "",
        (r) => String(r["paid_at"]),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_month",
    group: tx("sf.313"),
    title: tx("sf.336"),
    src: "col",
    headers: G_H(tx("sf.475")),
    build: (d) =>
      grouped(
        "",
        (r) => String(r["paid_at"]).slice(0, 7),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_year",
    group: tx("sf.313"),
    title: tx("sf.476"),
    src: "col",
    headers: G_H(tx("sf.426")),
    build: (d) =>
      grouped(
        "",
        (r) => yr(r["year"]),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_stage",
    group: tx("sf.313"),
    title: tx("sf.477"),
    src: "col",
    headers: G_H(tx("sf.123")),
    build: (d) =>
      grouped(
        "",
        (r) => String(cls(r)["stage"] ?? ""),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_grade",
    group: tx("sf.313"),
    title: tx("sf.478"),
    src: "col",
    headers: G_H(tx("sf.124")),
    build: (d) =>
      grouped(
        "",
        (r) => String(cls(r)["grade"] ?? ""),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_term",
    group: tx("sf.313"),
    title: tx("sf.479"),
    src: "col",
    headers: G_H(tx("sf.113")),
    build: (d) =>
      grouped(
        "",
        (r) => TERM_LABEL(num(r["term"])),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_kind",
    group: tx("sf.313"),
    title: tx("sf.480"),
    src: "col",
    headers: G_H(tx("sf.131")),
    build: (d) =>
      grouped(
        "",
        (r) => KIND_LABEL[String(r["kind"])] ?? "",
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_method",
    group: tx("sf.313"),
    title: tx("sf.481"),
    src: "col",
    headers: G_H(tx("sf.276")),
    build: (d) =>
      grouped(
        "",
        (r) => METHOD_LABEL[String(r["method"])] ?? "",
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_actor",
    group: tx("sf.313"),
    title: tx("sf.482"),
    src: "col",
    headers: G_H(tx("sf.458")),
    build: (d) =>
      grouped(
        "",
        (r) => String(r["actor"] ?? ""),
        (r) => num(r["amount"]),
      )(okCol(d)),
  },
  {
    key: "col_cur",
    group: tx("sf.313"),
    title: tx("sf.483"),
    src: "col",
    headers: COL_H,
    build: (d) =>
      okCol(d)
        .filter((r) => !r["previous"])
        .map(colRec),
  },
  {
    key: "col_prev",
    group: tx("sf.313"),
    title: tx("sf.484"),
    src: "col",
    headers: COL_H,
    build: (d) =>
      okCol(d)
        .filter((r) => r["previous"])
        .map(colRec),
  },
  // 3 student states
  {
    key: "st_paid",
    group: tx("sf.323"),
    title: tx("sf.485"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.net > 0 && t.rem <= 0),
  },
  {
    key: "st_partial",
    group: tx("sf.323"),
    title: tx("sf.486"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.rec > 0 && t.rem > 0),
  },
  {
    key: "st_unpaid",
    group: tx("sf.323"),
    title: tx("sf.487"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.rec <= 0 && t.rem > 0),
  },
  {
    key: "st_exempt",
    group: tx("sf.323"),
    title: tx("sf.488"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.exempt),
  },
  {
    key: "st_overdue",
    group: tx("sf.323"),
    title: tx("sf.489"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.overdue),
  },
  {
    key: "st_prev",
    group: tx("sf.323"),
    title: tx("sf.490"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.prev > 0),
  },
  {
    key: "st_credit",
    group: tx("sf.323"),
    title: tx("sf.491"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => t.credit > 0),
  },
  {
    key: "st_left",
    group: tx("sf.323"),
    title: tx("sf.492"),
    src: "ob",
    headers: ST_H,
    build: (d) => perStudent(d, (t) => !t.r["placed"] && t.rem > 0),
  },
  // 4 discounts
  {
    key: "d_all",
    group: tx("sf.116"),
    title: tx("sf.223"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"]).map(discRec),
  },
  {
    key: "d_tuition",
    group: tx("sf.116"),
    title: tx("sf.493"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"] && r["fee_kind"] === T).map(discRec),
  },
  {
    key: "d_transport",
    group: tx("sf.116"),
    title: tx("sf.394"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"] && r["fee_kind"] === TR).map(discRec),
  },
  {
    key: "d_sibling",
    group: tx("sf.116"),
    title: tx("sf.129"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"] && r["sibling"]).map(discRec),
  },
  {
    key: "d_auto",
    group: tx("sf.116"),
    title: tx("sf.494"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"] && r["automatic"]).map(discRec),
  },
  {
    key: "d_manual",
    group: tx("sf.116"),
    title: tx("sf.495"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["active"] && !r["automatic"]).map(discRec),
  },
  {
    key: "d_edited",
    group: tx("sf.116"),
    title: tx("sf.496"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["edited"]).map(discRec),
  },
  {
    key: "d_off",
    group: tx("sf.116"),
    title: tx("sf.497"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => !r["active"]).map(discRec),
  },
  {
    key: "d_exc",
    group: tx("sf.116"),
    title: tx("sf.498"),
    src: "disc",
    headers: DISC_H,
    build: (d) => d.filter((r) => r["manual_override"]).map(discRec),
  },
  // 5 transport
  {
    key: "t_subs",
    group: tx("sf.257"),
    title: tx("sf.499"),
    src: "tr",
    headers: TR_H,
    build: (d) => d.filter((r) => r["active"]).map(trRec),
  },
  {
    key: "t_type",
    group: tx("sf.257"),
    title: tx("sf.500"),
    src: "tr",
    headers: G_H(tx("sf.128")),
    build: (d) =>
      grouped(
        "",
        (r) => TRANSPORT_LABEL[String(r["transport_type"])] ?? "",
        (r) => num(B(r)["net"]),
      )(d.filter((r) => r["active"])),
  },
  {
    key: "t_fees",
    group: tx("sf.257"),
    title: tx("sf.501"),
    src: "tr",
    headers: TR_H,
    build: (d) => d.map(trRec),
  },
  {
    key: "t_late",
    group: tx("sf.257"),
    title: tx("sf.409"),
    src: "tr",
    headers: TR_H,
    build: (d) => d.filter((r) => r["overdue"]).map(trRec),
  },
  {
    key: "t_exempt",
    group: tx("sf.257"),
    title: tx("sf.502"),
    src: "tr",
    headers: TR_H,
    build: (d) => d.filter((r) => r["exempt"]).map(trRec),
  },
  {
    key: "t_bus",
    group: tx("sf.257"),
    title: tx("sf.503"),
    src: "bus",
    headers: [
      tx("sf.243"),
      tx("sf.244"),
      tx("sf.034"),
      tx("sf.245"),
      tx("sf.246"),
      tx("sf.247"),
      tx("sf.248"),
      tx("sf.249"),
      tx("sf.250"),
    ],
    build: (d) =>
      d.map((b) => ({
        amount: 0,
        cells: [
          String(b["code"]),
          num(b["capacity"]),
          num(b["students"]),
          num(b["round_trip"]),
          num(b["outbound"]),
          num(b["return"]),
          num(b["free_out"]),
          num(b["free_ret"]),
          `${num(b["occupancy"])}%`,
        ],
      })),
  },
  {
    key: "t_roster",
    group: tx("sf.257"),
    title: tx("sf.504"),
    src: "tr",
    headers: TR_H,
    build: (d) =>
      d
        .filter((r) => r["active"])
        .sort((a, b) => String(a["bus"]).localeCompare(String(b["bus"])))
        .map(trRec),
  },
  // 6 previous balances
  {
    key: "p_debit",
    group: tx("sf.098"),
    title: tx("sf.505"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !!r["previous"] && num(B(r)["remaining"]) > 0),
  },
  {
    key: "p_credit",
    group: tx("sf.098"),
    title: tx("sf.061"),
    src: "ob",
    headers: [...OB_H, tx("sf.006")],
    build: (d) =>
      live(d)
        .filter((r) => num(B(r)["credit"]) > 0)
        .map((r) => {
          const x = obRec(r);
          x.amount = num(B(r)["credit"]);
          x.cells.push(money(B(r)["credit"]));
          return x;
        }),
  },
  {
    key: "p_carried",
    group: tx("sf.098"),
    title: tx("sf.506"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !!r["previous"] && !!r["carried"]),
  },
  {
    key: "p_not",
    group: tx("sf.098"),
    title: tx("sf.507"),
    src: "ob",
    headers: OB_H,
    build: obs((r) => !!r["previous"] && !r["carried"]),
  },
  {
    key: "p_year",
    group: tx("sf.098"),
    title: tx("sf.508"),
    src: "ob",
    headers: G_H(tx("sf.076")),
    build: (d) =>
      grouped(
        "",
        (r) => yr(r["year"]),
        (r) => num(B(r)["remaining"]),
      )(live(d).filter((r) => r["previous"])),
  },
  {
    key: "p_col",
    group: tx("sf.098"),
    title: tx("sf.509"),
    src: "col",
    headers: COL_H,
    build: (d) =>
      okCol(d)
        .filter((r) => r["previous"])
        .map(colRec),
  },
  {
    key: "p_use",
    group: tx("sf.098"),
    title: tx("sf.510"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "credit_apply"),
  },
  {
    key: "p_ref",
    group: tx("sf.098"),
    title: tx("sf.511"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "credit_refund"),
  },
  // 7 documents & control
  {
    key: "r_all",
    group: tx("sf.512"),
    title: tx("sf.099"),
    src: "rcpt",
    headers: RC_H,
    build: rc(() => true),
  },
  {
    key: "r_off",
    group: tx("sf.512"),
    title: tx("sf.513"),
    src: "rcpt",
    headers: RC_H,
    build: rc((r) => r["status"] === "cancelled"),
  },
  {
    key: "c_rev",
    group: tx("sf.512"),
    title: tx("sf.514"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "collection_reverse"),
  },
  {
    key: "c_fee",
    group: tx("sf.512"),
    title: tx("sf.515"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "reprice"),
  },
  {
    key: "c_tr",
    group: tx("sf.512"),
    title: tx("sf.516"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "transport_edit" || r["action"] === "transport_exempt"),
  },
  {
    key: "c_trc",
    group: tx("sf.512"),
    title: tx("sf.517"),
    src: "adj",
    headers: ADJ_H,
    build: adj((r) => r["action"] === "transport_cancel"),
  },
  {
    key: "c_adj",
    group: tx("sf.512"),
    title: tx("sf.221"),
    src: "adj",
    headers: ADJ_H,
    build: adj(() => true),
  },
]);
const GROUPS = lazyList(() => [...new Set(REPORTS.map((r) => r.group))]);

/** «التقارير المالية»: grouped catalog; every report is computed from the same sf_* lines (no report-only balances). */
export function ReportsCatalog({ schoolId, yearId }: { schoolId: string; yearId: string }) {
  const tx = useT();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Rep | null>(null);
  if (open)
    return (
      <ReportView rep={open} schoolId={schoolId} yearId={yearId} onBack={() => setOpen(null)} />
    );
  const list = REPORTS.filter((r) => !q || r.title.includes(q) || r.group.includes(q));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-lg font-bold">{tx("sf.215")}</h2>
          <p className="text-xs text-muted-foreground">
            {tx("sf.m09", { p0: REPORTS.length, p1: GROUPS.length })}
          </p>
        </div>
        <div className="relative ms-auto w-72">
          <Search className="absolute end-2 top-2.5 size-4 text-muted-foreground" />
          <Input placeholder={tx("sf.518")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {GROUPS.map((g) => {
        const items = list.filter((r) => r.group === g);
        return items.length ? (
          <div key={g} className="space-y-2">
            <h3 className="text-sm font-semibold text-primary">{g}</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setOpen(r)}
                  className="flex items-center gap-2 rounded-xl border bg-card p-3 text-start text-sm transition-colors hover:border-primary hover:bg-muted/40"
                >
                  <FileBarChart className="size-4 shrink-0 text-primary" />
                  {r.title}
                </button>
              ))}
            </div>
          </div>
        ) : null;
      })}
      {!list.length && <p className="text-sm text-muted-foreground">{tx("sf.521")}</p>}
    </section>
  );
}

// grade names repeat across stages, so the grade filter is keyed by stage + grade
const gk = (r: Rec) => [r.stage, r.grade].filter(Boolean).join(" — ");

function ReportView({
  rep,
  schoolId,
  yearId,
  onBack,
}: {
  rep: Rep;
  schoolId: string;
  yearId: string;
  onBack: () => void;
}) {
  const tx = useT();
  const [term, setTerm] = useState(1);
  const args: Record<string, unknown> =
    rep.src === "rcpt"
      ? {
          _school: schoolId,
          _q: null,
          _from: null,
          _to: null,
          _method: null,
          _year: yearId || null,
        }
      : rep.src === "bus"
        ? { _school: schoolId, _year: yearId, _term: term }
        : { _school: schoolId, _year: yearId || null };
  const d = useQuery({
    queryKey: [...SF_KEY, "rep", rep.src, schoolId, yearId, rep.src === "bus" ? term : 0],
    queryFn: async () => {
      const { data, error } = await db.rpc(RPC[rep.src], args);
      if (error) throw error;
      return data as Row[];
    },
    retry: false,
  });
  const match = useStudentSearch(schoolId);
  const [f, setF] = useState({
    s: "",
    stage: "",
    grade: "",
    term: "",
    kind: "",
    pay: "",
    method: "",
    actor: "",
    from: "",
    to: "",
  });
  const [open, setOpen] = useState<Rec | null>(null);
  const recs = useMemo(() => rep.build(d.data ?? []), [rep, d.data]);
  const rows = recs.filter(
    (r) =>
      (!f.s || (r.sid ? match(f.s, r.sid, r.name, ...r.cells) : r.cells.join(" ").includes(f.s))) &&
      (!f.stage || r.stage === f.stage) &&
      (!f.grade || gk(r) === f.grade) &&
      (!f.term || String(r.term) === f.term) &&
      (!f.kind || r.kind === f.kind) &&
      (!f.pay || r.pay === f.pay) &&
      (!f.method || r.method === f.method) &&
      (!f.actor || r.actor === f.actor) &&
      (!f.from || (r.date ?? "") >= f.from) &&
      (!f.to || (r.date ?? "9") <= f.to),
  );
  const opts = (k: keyof Rec) =>
    [
      ...new Set(
        recs
          .map((r) => r[k])
          .filter(Boolean)
          .map(String),
      ),
    ].sort();
  const sel = (k: keyof typeof f, label: string, o: [string, string][]) =>
    o.length > 1 ? (
      <select
        aria-label={label}
        className={selectCls("min-w-28", true)}
        value={f[k]}
        onChange={(e) =>
          setF({
            ...f,
            [k]: e.target.value,
            ...(k === "stage" ? { grade: "" } : {}),
          })
        }
      >
        <option value="">
          {label}: {tx("sf.m_all")}
        </option>
        {o.map(([a, b]) => (
          <option key={a} value={a}>
            {b}
          </option>
        ))}
      </select>
    ) : null;
  const rs = useRowSelect(rows.length);
  const out = rs.pick(rows).map((r) => r.cells);
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const meta = {
    title: rep.title,
    totals: true,
    filters: Object.values(f).filter(Boolean),
  };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onBack}>
          {tx("sf.522")}
        </Button>
        <h2 className="text-lg font-bold">{rep.title}</h2>
        <span className="text-xs text-muted-foreground">{rep.group}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
        <Input
          className="w-64"
          placeholder={tx("sf.532")}
          value={f.s}
          onChange={(e) => setF({ ...f, s: e.target.value })}
        />
        {rep.src === "bus" && (
          <select
            aria-label={tx("sf.113")}
            className={selectCls("min-w-28", true)}
            value={term}
            onChange={(e) => setTerm(Number(e.target.value))}
          >
            <option value={1}>{tx("sf.095")}</option>
            <option value={2}>{tx("sf.096")}</option>
          </select>
        )}
        {sel(
          "stage",
          tx("sf.123"),
          opts("stage").map((x) => [x, x]),
        )}
        {sel(
          "grade",
          tx("sf.124"),
          [...new Set(recs.filter((r) => r.grade && (!f.stage || r.stage === f.stage)).map(gk))]
            .sort()
            .map((x) => [x, x]),
        )}
        {sel(
          "term",
          tx("sf.113"),
          opts("term").map((x) => [x, TERM_LABEL(Number(x))]),
        )}
        {sel(
          "kind",
          tx("sf.078"),
          opts("kind").map((x) => [x, KIND_LABEL[x] ?? x]),
        )}
        {sel(
          "pay",
          tx("sf.519"),
          opts("pay").map((x) => [x, x]),
        )}
        {sel(
          "method",
          tx("sf.088"),
          opts("method").map((x) => [x, METHOD_LABEL[x] ?? x]),
        )}
        {sel(
          "actor",
          tx("sf.458"),
          opts("actor").map((x) => [x, x]),
        )}
        {recs.some((r) => r.date) && (
          <>
            <Input
              type="date"
              aria-label={tx("sf.281")}
              className="w-36"
              value={f.from}
              onChange={(e) => setF({ ...f, from: e.target.value })}
            />
            <Input
              type="date"
              aria-label={tx("sf.282")}
              className="w-36"
              value={f.to}
              onChange={(e) => setF({ ...f, to: e.target.value })}
            />
          </>
        )}
        <span className="ms-auto flex items-center gap-1">
          {rs.note}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void exportPdf(meta, rep.headers, out).catch((e) => toast.error(arabicError(e)))
            }
          >
            PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, rep.headers, out)}>
            Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => printReport(meta, rep.headers, out)}>
            {tx("sf.045")}
          </Button>
        </span>
      </div>
      {d.isLoading ? (
        <LoadingState />
      ) : d.error ? (
        <ErrorState message={arabicError(d.error)} onRetry={() => d.refetch()} />
      ) : (
        <>
          <p className="text-sm">
            {tx("sf.523")} <b>{rows.length}</b>
            {total ? (
              <>
                {" "}
                {tx("sf.524")} <b>{money(total)}</b>
              </>
            ) : null}
          </p>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="p-2">{rs.head}</th>
                  {rep.headers.map((h) => (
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
                    {r.cells.map((c, j) => (
                      <td key={j} className="p-2">
                        {c}
                      </td>
                    ))}
                    <td className="p-2">
                      {r.sid && (
                        <Button size="sm" variant="outline" onClick={() => setOpen(r)}>
                          {tx("sf.525")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.526")}</p>
            )}
          </div>
        </>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          dir="rtl"
          className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
        >
          <DialogHeader>
            <DialogTitle>{open?.name}</DialogTitle>
          </DialogHeader>
          {open?.sid && <StudentFinance studentId={open.sid} initialYear={yearId} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
