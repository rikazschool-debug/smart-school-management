// HR money (P6 decisions/advances/custody link) + payroll (P7) shared labels and the employee's own «مالياتي» tab.
// Every figure comes from hr_* RPCs; the server decides scope and separation of duties.
import type React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FileDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { exportPdf } from "@/lib/export";
import { rpc } from "@/components/hr/shared";

export type PayItem = {
  kind: "earning" | "deduction";
  label: string;
  amount: number;
  source: string;
  ref?: string;
};
export type Advance = {
  id: string;
  employee_id: string;
  employee?: string;
  employee_no?: string;
  school?: string | null;
  amount: number;
  installments: number;
  installment_amount: number;
  start_month: string;
  reason: string;
  self_request: boolean;
  status: string;
  rev: number;
  requested_by: string;
  requested_at: string;
  decided_by: string;
  decided_at: string | null;
  decision_reason: string | null;
  payment_status: string;
  payment_ref: string | null;
  paid_at: string | null;
  outstanding: number;
  repaid: number;
  moves: {
    kind: string;
    amount: number;
    month: string | null;
    at: string;
    reason: string | null;
  }[];
  can: { approve?: boolean; cancel?: boolean; pay?: boolean };
};
export type Custody = {
  id: string;
  ref: string;
  purpose: string;
  status: string;
  amount: number;
  currency: string;
  settle_due: string | null;
  book: number | null;
  available: number | null;
};
export type Slip = {
  id: string;
  month: string;
  gross: number;
  deductions: number;
  net: number;
  currency: string | null;
  published_at: string;
  payment_status: string;
};

export const RUN_STATUS: Record<string, string> = lz({
  draft: "mon.29",
  finance_review: "mon.30",
  approved: "mon.31",
});
export const POST_STATUS: Record<string, string> = lz({
  pending_link: "mon.32",
  posted: "mon.33",
});
export const PAY_STATUS: Record<string, string> = lz({
  pending_link: "mon.32",
  paid: "mon.34",
});
export const ADV_STATUS: Record<string, string> = lz({
  requested: "mon.35",
  approved: "mon.36",
  rejected: "mon.37",
  cancelled: "mon.38",
  closed: "mon.39",
});
export const DEC_STATUS: Record<string, string> = lz({
  draft: "mon.40",
  approved: "mon.41",
  cancelled: "mon.42",
});
export const KIND_L: Record<string, string> = lz({
  earning: "mon.43",
  deduction: "mon.44",
});
export const SRC_L: Record<string, string> = lz({
  contract: "mon.45",
  decision: "mon.46",
  advance: "mon.47",
  leave: "mon.48",
  overtime: "mon.49",
  gosi: "mon.50",
});
export const sar = (n: number | string | null | undefined, cur = "SAR") =>
  tr("mon.52", {
    p: Number(n ?? 0).toLocaleString(localeOf(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
    p2: cur === "SAR" ? tr("mon.51") : cur,
  });
export const CAT_L: Record<string, string> = lz({
  general: "mon.53",
  bonus: "mon.54",
  penalty: "mon.55",
  promotion: "mon.56",
  comp_change: "mon.57",
  overtime: "mon.58",
  settlement: "mon.59",
});
export { AR_MONTHS, mon, thisMonth, nextMonth } from "@/lib/month";
import { mon, nextMonth } from "@/lib/month";
import { localeOf } from "@/i18n";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

export function Pill({
  tone,
  children,
}: {
  tone: "ok" | "wait" | "bad" | "muted";
  children: React.ReactNode;
}) {
  const c =
    tone === "ok"
      ? "bg-success/10 text-success"
      : tone === "wait"
        ? "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning-ink"
        : tone === "bad"
          ? "bg-destructive/10 text-destructive"
          : "bg-muted text-muted-foreground";
  return <span className={"inline-block rounded px-1.5 text-xs " + c}>{children}</span>;
}
export const advTone = (s: string) =>
  (s === "approved" || s === "closed"
    ? "ok"
    : s === "requested"
      ? "wait"
      : s === "rejected"
        ? "bad"
        : "muted") as "ok" | "wait" | "bad" | "muted";

export function AdvanceCard({
  a,
  self,
  onAct,
}: {
  a: Advance;
  self?: boolean;
  onAct?: ((action: string) => void) | undefined;
}) {
  const tr = useTr();
  return (
    <div className="space-y-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 font-bold">
          {!self && a.employee ? `${a.employee} — ` : ""}
          {tr("mon.25")} {sar(a.amount)}
        </p>
        <Pill tone={advTone(a.status)}>{ADV_STATUS[a.status] ?? a.status}</Pill>
        {a.status === "approved" && (
          <Pill tone={a.payment_status === "paid" ? "ok" : "wait"}>
            {tr("mon.1", { p: PAY_STATUS[a.payment_status] })}
          </Pill>
        )}
      </div>
      <p className="text-muted-foreground">
        {tr("mon.2", {
          installments: a.installments,
          p: sar(a.installment_amount),
          p2: mon(a.start_month),
          reason: a.reason,
        })}
      </p>
      {(a.status === "approved" || a.status === "closed") && (
        <p>
          {tr("mon.3")} <b>{sar(a.repaid)}</b> {tr("mon.4")} <b>{sar(a.outstanding)}</b>
          {a.payment_ref ? (
            <>
              {" "}
              {tr("mon.5")} <bdi dir="ltr">{a.payment_ref}</bdi>
            </>
          ) : null}
        </p>
      )}
      {a.status === "approved" && a.payment_status !== "paid" && (
        <p className="text-xs text-muted-foreground">{tr("mon.6")}</p>
      )}
      {a.decision_reason && (
        <p className="text-xs text-muted-foreground">
          {tr("mon.7", { decision_reason: a.decision_reason })}
        </p>
      )}
      {a.moves.filter((m) => m.kind === "installment").length > 0 && (
        <ul className="text-xs text-muted-foreground">
          {a.moves
            .filter((m) => m.kind === "installment")
            .map((m, i) => (
              <li key={i}>{tr("mon.8", { p: mon(m.month), p2: sar(-m.amount) })}</li>
            ))}
        </ul>
      )}
      {onAct && (
        <div className="flex flex-wrap gap-2">
          {a.can.approve && (
            <>
              <Button size="sm" onClick={() => onAct("approve")}>
                {tr("mon.9")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => onAct("reject")}>
                {tr("mon.10")}
              </Button>
            </>
          )}
          {a.can.pay && (
            <Button size="sm" variant="outline" onClick={() => onAct("pay")}>
              {tr("mon.11")}
            </Button>
          )}
          {a.can.cancel && (
            <Button size="sm" variant="ghost" onClick={() => onAct("cancel")}>
              {tr("mon.12")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export async function slipPdf(
  org: string,
  s: {
    month: string;
    employee: string;
    employee_no: string;
    items: PayItem[];
    gross: number;
    deductions: number;
    net: number;
    currency: string | null;
    payment_status: string;
  },
) {
  const cur = s.currency ?? "SAR";
  await exportPdf(
    {
      title: tr("mon.21", { p: mon(s.month), employee: s.employee }),
      school: org,
      filters: [tr("mon.60", { employee_no: s.employee_no })],
      note: tr("mon.1", { p: PAY_STATUS[s.payment_status] }),
    },
    [tr("mon.61"), tr("mon.62"), tr("mon.63"), tr("mon.26")],
    [
      ...s.items.map((i) => [
        i.label,
        KIND_L[i.kind]!,
        SRC_L[i.source] ?? i.source,
        sar(i.amount, cur),
      ]),
      [tr("mon.64"), "", "", sar(s.gross, cur)],
      [tr("mon.65"), "", "", sar(s.deductions, cur)],
      [tr("mon.22"), "", "", sar(s.net, cur)],
    ],
  );
}

type Mine = {
  has_file: boolean;
  active: boolean;
  advances: Advance[];
  custodies: Custody[];
  payslips: Slip[];
};
/** «مالياتي»: the signed-in employee's own advances, installments, custodies and published payslips only. */
export function MyMoney({ org }: { org: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-my-money", org],
    queryFn: () => rpc<Mine>("hr_my_money", { _org: org }),
  });
  const [form, setForm] = useState<{
    amount: string;
    installments: string;
    start_month: string;
    reason: string;
  } | null>(null);
  const [slip, setSlip] = useState<string | null>(null);
  const req = useMutation({
    mutationFn: () => rpc("hr_advance_request", { _org: org, _p: form }),
    onSuccess: () => {
      toast.success(tr("mon.66"));
      setForm(null);
      qc.invalidateQueries({ queryKey: ["hr-my-money"] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const cancel = useMutation({
    mutationFn: async (a: Advance) => {
      const r = await askText(tr("mon.67"), { required: true });
      if (!r) return false;
      await rpc("hr_advance_act", {
        _id: a.id,
        _rev: a.rev,
        _action: "cancel",
        _reason: r,
        _ref: null,
      });
      return true;
    },
    onSuccess: (d) => {
      if (d) {
        toast.success(tr("mon.68"));
        qc.invalidateQueries({ queryKey: ["hr-my-money"] });
      }
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <Section
        title={tr("mon.69")}
        desc={tr("mon.70")}
        action={
          d.active && !form ? (
            <Button
              size="sm"
              onClick={() =>
                setForm({
                  amount: "",
                  installments: "1",
                  start_month: nextMonth(),
                  reason: "",
                })
              }
            >
              <Plus className="size-4" />
              {tr("mon.13")}
            </Button>
          ) : undefined
        }
      >
        {form && (
          <form
            className="mb-3 grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!req.isPending) req.mutate();
            }}
          >
            <div>
              <Label htmlFor="adv-amt">{tr("mon.14")}</Label>
              <Input
                id="adv-amt"
                inputMode="decimal"
                dir="ltr"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="adv-n">{tr("mon.15")}</Label>
              <Input
                id="adv-n"
                type="number"
                min={1}
                dir="ltr"
                value={form.installments}
                onChange={(e) => setForm({ ...form, installments: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="adv-m">{tr("mon.16")}</Label>
              <Input
                id="adv-m"
                type="month"
                dir="ltr"
                value={form.start_month}
                onChange={(e) => setForm({ ...form, start_month: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="adv-r">{tr("mon.17")}</Label>
              <Input
                id="adv-r"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={req.isPending}>
                {tr("mon.18")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                {tr("mon.12")}
              </Button>
            </div>
          </form>
        )}
        {d.advances.length === 0 ? (
          <EmptyState title={tr("mon.71")} hint={tr("mon.72")} />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {d.advances.map((a) => (
              <li key={a.id}>
                <AdvanceCard a={a} self onAct={a.can.cancel ? () => cancel.mutate(a) : undefined} />
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={tr("mon.73")} desc={tr("mon.74")}>
        {d.custodies.length === 0 ? (
          <EmptyState title={tr("mon.75")} hint="" />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {d.custodies.map((c) => (
              <li key={c.id} className="rounded-xl border bg-card p-3 text-sm">
                <p className="font-bold">
                  <bdi dir="ltr">{c.ref}</bdi> — {c.purpose}
                </p>
                <p className="text-muted-foreground">
                  {tr("mon.26")} {sar(c.amount)} {tr("mon.27")} {sar(c.book)}
                  {c.settle_due ? tr("mon.76", { settle_due: c.settle_due }) : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={tr("mon.77")} desc={tr("mon.78")}>
        {d.payslips.length === 0 ? (
          <EmptyState title={tr("mon.79")} hint="" />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {d.payslips.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSlip(s.id)}
                  className="w-full rounded-xl border bg-card p-3 text-start text-sm hover:border-primary"
                >
                  <span className="block font-bold">{tr("mon.19", { p: mon(s.month) })}</span>
                  <span className="block text-muted-foreground">
                    {tr("mon.20", {
                      p: sar(s.net, s.currency ?? "SAR"),
                      p2: PAY_STATUS[s.payment_status],
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {slip && <SlipPanel id={slip} onClose={() => setSlip(null)} />}
      </Section>
    </div>
  );
}

type SlipD = {
  id: string;
  month: string;
  employee: string;
  employee_no: string;
  job_title: string | null;
  org: string;
  items: PayItem[];
  gross: number;
  deductions: number;
  net: number;
  currency: string | null;
  payment_status: string;
  payment_ref: string | null;
};
function SlipPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const tr = useTr();
  const q = useQuery({
    queryKey: ["hr-slip", id],
    queryFn: () => rpc<SlipD>("hr_my_payslip", { _id: id }),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const s = q.data!;
  const cur = s.currency ?? "SAR";
  return (
    <section
      aria-label={tr("mon.19", { p: mon(s.month) })}
      className="mt-3 space-y-2 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="flex items-center gap-2">
        <p className="flex-1 font-bold">
          {tr("mon.21", { p: mon(s.month), employee: s.employee })}
        </p>
        <Button size="icon" variant="ghost" aria-label={tr("mon.80")} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {s.items.map((i, k) => (
              <tr key={k} className="border-b">
                <td className="py-1">{i.label}</td>
                <td className="text-muted-foreground">{SRC_L[i.source] ?? i.source}</td>
                <td className={"text-end " + (i.kind === "deduction" ? "text-destructive" : "")}>
                  {i.kind === "deduction" ? "−" : ""}
                  {sar(i.amount, cur)}
                </td>
              </tr>
            ))}
            <tr>
              <td className="pt-2 font-bold">{tr("mon.22")}</td>
              <td />
              <td className="pt-2 text-end font-bold">{sar(s.net, cur)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {tr("mon.28")} {PAY_STATUS[s.payment_status]}
        {s.payment_ref ? (
          <>
            {" "}
            {tr("mon.23")} <bdi dir="ltr">{s.payment_ref}</bdi>
          </>
        ) : null}
      </p>
      <Button size="sm" variant="outline" onClick={() => void slipPdf(s.org, s)}>
        <FileDown className="size-4" />
        {tr("mon.24")}
      </Button>
    </section>
  );
}
