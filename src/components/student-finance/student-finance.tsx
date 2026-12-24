import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bus,
  CreditCard,
  Percent,
  Receipt,
  RotateCcw,
  History,
  Users,
  Wallet,
  CircleCheck,
  type LucideIcon,
} from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { LoadingState, ErrorState } from "@/components/states";
import { WafeqAccountDocuments } from "./wafeq-account-documents";
import { StatementButton } from "./statement";
import { arabicError } from "@/lib/session";
import { SF_KEY, num, validAllocation, type Obligation } from "@/lib/student-finance/labels";
import {
  channelSelection,
  collectionNeedsEvidence,
  type CollectionChannel,
} from "@/lib/student-finance/channel-policy";
import {
  COLLECTION_STATUS,
  KIND_LABEL,
  METHODS,
  METHOD_LABEL,
  TERM_LABEL,
  TRANSPORT_LABEL,
  TRANSPORT_TYPES,
  money,
  paymentState,
  lazyMap,
  fy,
} from "./sf-i18n";
import { t as tx, useT } from "@/i18n";
import { GatewayDetails } from "./gateway-details";
import { CollectionProgress } from "./collection-progress";
import { WafeqStudentInvoices } from "./wafeq-invoices";
import { useServerFn } from "@tanstack/react-start";
import { processRecordedStudentCollection } from "@/lib/wafeq-financial.functions";
import {
  completeCollectionHandoff,
  recordCollectionOnce,
} from "@/lib/student-finance/collection-handoff";
import { distributeCollection } from "@/lib/student-finance/allocation";
import {
  readStudentCollectionHistory,
  receiptYearLabel,
} from "@/lib/student-finance/receipt-history";

export type Prev = {
  carry_id: string;
  direction: "debit" | "credit";
  carried_amount: number;
  carried_at: string;
  year: string;
  school: string;
  days_late: number | null;
  obligation: Obligation & { due_date?: string | null };
};
export type Fin = {
  student: Row;
  caps: Record<string, boolean>;
  years: Row[];
  obligations: Obligation[];
  previous: Prev[];
  credit_moves: Row[];
  transport: Row[];
  discounts: Row[];
  collections: Row[];
  summary: Record<string, Row>;
  events: Row[];
  available_discounts: Row[];
  buses: Row[];
};

const EVENT_LABEL: Record<string, string> = lazyMap(() => ({
  transfer_attach: tx("sf.567"),
  obligation_create: tx("sf.568"),
  discount_apply: tx("sf.569"),
  transport_save: tx("sf.570"),
  collection_record: tx("sf.571"),
  collection_reverse: tx("sf.572"),
  discount_edit: tx("sf.144"),
  discount_remove: tx("sf.573"),
  exception_clear: tx("sf.417"),
  transport_edit: tx("sf.418"),
  transport_exempt: tx("sf.419"),
  transport_cancel: tx("sf.574"),
  sibling_ineligible: tx("sf.575"),
  reprice: tx("sf.576"),
  auto_no_price: tx("sf.577"),
  auto_create_failed: tx("sf.287"),
  carry_apply: tx("sf.578"),
  credit_apply: tx("sf.422"),
  credit_refund: tx("sf.423"),
  due_apply: tx("sf.579"),
  intake_term_skip: "إيقاف رسوم فصل غير مسجل عند التسجيل",
  transfer_pending: "حوالة أُرسلت لمراجعة المحاسب",
  transfer_approved: "مراجعة حوالة",
  transfer_rejected: "رفض حوالة",
}));

/** Finance tab inside the existing student side panel. Every action is re-checked by sf_* RPCs. */
export function StudentFinance({
  studentId,
  startCollect = false,
  initialYear,
}: {
  studentId: string;
  startCollect?: boolean;
  initialYear?: string;
}) {
  const tx = useT();
  const qc = useQueryClient();
  // undefined = not chosen yet → the student's current academic year once known; "" = all years
  const [year, setYear] = useState<string | undefined>(initialYear);
  const q = useQuery({
    queryKey: [...SF_KEY, "student", studentId, year ?? "?"],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_get", {
        _student: studentId,
        _year: year || null,
      });
      if (error) throw error;
      return data as Fin;
    },
    retry: false,
  });
  useEffect(() => {
    if (year === undefined && q.data) {
      const cur = q.data.years.find((y) => y["is_current"]) ?? q.data.years[0];
      setYear(cur ? String(cur["id"]) : "");
    }
  }, [year, q.data]);
  const [dlg, setDlg] = useState<"collect" | "discount" | "transport" | null>(null);
  const [creditFor, setCreditFor] = useState<{
    p: Prev;
    refund: boolean;
  } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: SF_KEY });
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (startCollect && !started && year !== undefined && q.data?.caps["collect"]) {
      setStarted(true);
      setDlg("collect");
    }
  }, [startCollect, started, q.data, year]);
  const tq = useQuery({
    queryKey: [...SF_KEY, "transfer-files", studentId],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_transfer_files", {
        _student: studentId,
      });
      if (error) throw error;
      return data as TransferFile[];
    },
    retry: false,
  });
  const history = useQuery({
    enabled: !!q.data,
    queryKey: [...SF_KEY, "collection-history", studentId, q.data?.years],
    queryFn: () =>
      readStudentCollectionHistory(
        q.data!.years,
        async (id) => {
          const result = await db.rpc("year_allowed", { _year: id });
          if (result.error) throw result.error;
          return result.data === true;
        },
        async (id) => {
          const result = await db.rpc("sf_get", {
            _student: studentId,
            _year: id,
          });
          if (result.error) throw result.error;
          return result.data as Fin;
        },
      ),
    retry: false,
  });
  if (q.isLoading || (year === undefined && !q.error)) return <LoadingState />;
  if (q.error)
    return (
      <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
        {(q.error as { code?: string }).code === "42501" ? tx("sf.580") : arabicError(q.error)}
      </p>
    );
  const f = q.data;
  if (!f) return null;
  const yearId = year || (f.years[0]?.["id"] as string) || "";
  const collections = history.data?.collections ?? f.collections;
  const a = f.summary["annual"] ?? {};
  const prev = f.previous ?? [];
  const prevRem = prev.reduce((s, p) => s + num(p.obligation.balance.remaining), 0),
    prevCredit = prev.reduce((s, p) => s + num(p.obligation.balance.credit), 0);
  const placed = f.student["placed"] !== false;
  const cell = (kind: string, term: number) =>
    f.obligations.find((o) => o.kind === kind && o.term === term && (!year || o.year_id === year));
  const run = async (fn: () => Promise<{ error: unknown }>, ok: string) => {
    const { error } = await fn();
    if (error) toast.error(arabicError(error));
    else {
      toast.success(ok);
      void refresh();
    }
  };

  return (
    <div dir="rtl" className="space-y-4 text-start">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={tx("sf.063")}
          className={selectCls("min-w-40", true)}
          value={year ?? ""}
          onChange={(e) => setYear(e.target.value)}
        >
          {f.years.map((y) => (
            <option key={y["id"]} value={y["id"]}>
              {fy(y["name"])}
              {y["is_current"] ? tx("sf.016") : ""}
            </option>
          ))}
          <option value="">{tx("sf.631")}</option>
        </select>
        <StatementButton
          students={[{ id: studentId, name: String(f.student["name"]) }]}
          title={tx("sf.t07", { p0: String(f.student["name"]) })}
        />
        <WafeqStudentInvoices key={studentId} studentId={studentId} obligations={f.obligations} />
        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
          {tx("sf.632")}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [tx("sf.581"), a["gross"]],
          [tx("sf.054"), a["discount"]],
          [tx("sf.056"), a["net"]],
          [tx("sf.057"), a["recorded"]],
          [tx("sf.058"), a["remaining"]],
          ...(year
            ? [
                [tx("sf.582"), prevRem],
                [tx("sf.060"), num(a["remaining"]) + prevRem],
              ]
            : []),
          [tx("sf.583"), num(a["credit"]) + prevCredit],
          [tx("sf.584"), null],
        ].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 font-bold">
              {v === null ? `${num(a["collection_percent"])}%` : money(v)}
            </div>
          </div>
        ))}
      </div>
      {!placed && !f.obligations.length && (
        <p className="rounded-xl border border-dashed bg-muted/30 p-3 text-sm text-muted-foreground">
          {tx("sf.069")}
        </p>
      )}
      <FeeTable
        rows={(["tuition", "transport"] as const)
          .flatMap((k) => [1, 2].map((t) => ({ k, t, o: cell(k, t) })))
          .filter((r) => r.k === "tuition" || (!!r.o && r.o.status !== "void"))}
      />
      <div className="flex flex-wrap gap-2">
        {f.caps["setup"] && yearId && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              run(
                () =>
                  db.rpc("sf_create_tuition", {
                    _student: studentId,
                    _year: yearId,
                  }),
                tx("sf.585"),
              )
            }
          >
            <Receipt className="size-4" /> {tx("sf.633")}
          </Button>
        )}
        {f.caps["transport"] && (
          <Button size="sm" variant="outline" onClick={() => setDlg("transport")}>
            <Bus className="size-4" /> {tx("sf.634")}
          </Button>
        )}
        {f.caps["discount"] && (
          <Button
            size="sm"
            variant="outline"
            disabled={!f.obligations.length}
            onClick={() => setDlg("discount")}
          >
            <Percent className="size-4" /> {tx("sf.569")}
          </Button>
        )}
        {f.caps["collect"] && (
          <Button
            size="sm"
            disabled={!f.obligations.some((o) => num(o.balance.remaining) > 0) && prevRem <= 0}
            onClick={() => setDlg("collect")}
          >
            <CreditCard className="size-4" /> {tx("sf.635")}
          </Button>
        )}
      </div>

      {year && (
        <PreviousBalances
          prev={prev}
          canSetup={!!f.caps["setup"]}
          onCredit={(p, refund) => setCreditFor({ p, refund })}
        />
      )}
      {f.credit_moves?.length > 0 && (
        <Section title={tx("sf.586")}>
          {f.credit_moves.map((m) => (
            <div key={m["id"]} className="flex flex-wrap gap-2 text-xs">
              <b>{m["kind"] === "refund" ? tx("sf.587") : tx("sf.588")}</b>
              <span>{money(m["amount"])}</span>
              <span className="text-muted-foreground">
                {new Date(m["created_at"]).toLocaleDateString("ar-SA-u-nu-latn", {
                  timeZone: "Asia/Riyadh",
                })}
              </span>
              {m["reason"] && <span className="text-muted-foreground">— {m["reason"]}</span>}
            </div>
          ))}
        </Section>
      )}

      <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
        <Section title={tx("sf.257")} count={f.transport.length}>
          {f.transport.length ? (
            f.transport.map((t) => (
              <div key={t["id"]} className="flex flex-wrap gap-2 text-xs">
                <b>{TERM_LABEL(t["term"])}</b>
                {t["active"] ? (
                  <>
                    <span>{TRANSPORT_LABEL[t["transport_type"]]}</span>
                    <span>
                      {tx("sf.243")} {t["bus"]?.code ?? "—"} ({t["bus"]?.plate ?? ""})
                    </span>
                    <span>
                      {tx("sf.032")} {t["starts"]}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">{tx("sf.068")}</span>
                )}
                <span className="w-full break-words">العنوان: {t["address"] || "—"}</span>
                {t["exempt"] && <span className="rounded bg-muted px-1">{tx("sf.293")}</span>}
              </div>
            ))
          ) : (
            <EmptyDetail text={tx("sf.589")} />
          )}
        </Section>

        {yearId && <Siblings studentId={studentId} yearId={yearId} />}
      </div>

      <Section title={tx("sf.223")} count={f.discounts.length}>
        {f.discounts.length ? (
          f.discounts.map((d) => (
            <div key={d["id"]} className="flex flex-wrap items-center gap-2 text-xs">
              <b>{d["name"]}</b>
              <span>
                {KIND_LABEL[d["kind"]]} — {TERM_LABEL(d["term"])}
              </span>
              <span>{money(d["amount"])}</span>
              {!d["active"] && (
                <span className="rounded bg-muted px-1">
                  {tx("sf.m_inactive")}
                  {d["manual_override"] ? tx("sf.590") : ""}
                </span>
              )}
              {f.caps["setup"] && (
                <span className="ms-auto flex gap-1">
                  {d["active"] && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const amt = await askText(tx("sf.591"), {
                          required: true,
                          initial: String(d["amount"]),
                        });
                        if (amt === null) return;
                        const r = await askText(tx("sf.592"), {
                          required: true,
                        });
                        if (r)
                          void run(
                            () =>
                              db.rpc("sf_override", {
                                _student: studentId,
                                _action: "discount_edit",
                                _id: d["id"],
                                _amount: Number(amt),
                                _reason: r,
                              }),
                            tx("sf.593"),
                          );
                      }}
                    >
                      {tx("sf.127")}
                    </Button>
                  )}
                  {d["active"] && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const r = await askText(tx("sf.594"), {
                          required: true,
                        });
                        if (r)
                          void run(
                            () =>
                              db.rpc("sf_override", {
                                _student: studentId,
                                _action: "discount_remove",
                                _id: d["id"],
                                _amount: null,
                                _reason: r,
                              }),
                            tx("sf.595"),
                          );
                      }}
                    >
                      {tx("sf.209")}
                    </Button>
                  )}
                  {d["manual_override"] && !d["active"] && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const r = await askText(tx("sf.596"), {
                          required: true,
                        });
                        if (r)
                          void run(
                            () =>
                              db.rpc("sf_override", {
                                _student: studentId,
                                _action: "exception_clear",
                                _id: d["id"],
                                _amount: null,
                                _reason: r,
                              }),
                            tx("sf.597"),
                          );
                      }}
                    >
                      {tx("sf.636")}
                    </Button>
                  )}
                </span>
              )}
            </div>
          ))
        ) : (
          <EmptyDetail text={tx("sf.598")} />
        )}
      </Section>

      <PendingTransfers
        school={String(f.student["school_id"] ?? "")}
        studentId={studentId}
        onChange={() => void refresh()}
      />
      <Section title={tx("sf.599")} count={collections.length}>
        {history.error && (
          <p role="alert">تعذرت قراءة السدادات التاريخية: {arabicError(history.error)}</p>
        )}
        {collections.length ? (
          collections.map((c) => (
            <div key={c["id"]} className="rounded-lg border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <b className="text-lg tabular-nums">{money(c["amount"])}</b>
                    <span
                      className={`rounded-md px-2 py-1 text-xs font-medium ${c["status"] === "reversed" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}
                    >
                      {COLLECTION_STATUS[c["status"]] ?? c["status"]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>{c["method_snapshot"]?.["name"] ?? METHOD_LABEL[c["method"]]}</span>
                    <span className="tabular-nums" dir="ltr">
                      {c["paid_at"]}
                    </span>
                    {c["ref"] && (
                      <span>
                        {tx("sf.637")} <bdi>{c["ref"]}</bdi>
                      </span>
                    )}
                  </div>
                  <GatewayDetails row={c} />
                  {!!c["wafeq_id"] && (
                    <p className="text-xs">
                      سند وافق المحفوظ: <bdi>{String(c["wafeq_id"])}</bdi>
                    </p>
                  )}
                  {f.caps["collect"] && (
                    <CollectionProgress studentId={studentId} collectionId={String(c["id"])} />
                  )}
                </div>
                <WafeqAccountDocuments
                  mode="receipts"
                  students={[{ id: studentId, name: String(f.student["name"]) }]}
                  {...(typeof c["wafeq_id"] === "string" && c["wafeq_id"]
                    ? { paymentId: c["wafeq_id"] }
                    : {})}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2 empty:hidden">
                {c["method"] === "bank" && (
                  <TransferFiles
                    files={(tq.data ?? []).filter((x) => x.collection_id === c["id"])}
                  />
                )}
                {c["method"] === "bank" &&
                  f.caps["collect"] &&
                  c["status"] !== "reversed" &&
                  (tq.data ?? []).filter((x) => x.collection_id === c["id"]).length < 3 && (
                    <TransferPick
                      label={tx("sf.567")}
                      onPick={async (fl) => {
                        const failed = await attachTransfer(c["id"], fl);
                        if (failed) toast.error(failed);
                        else toast.success(tx("sf.600"));
                        void refresh();
                      }}
                    />
                  )}
                {f.caps["setup"] && c["status"] !== "reversed" && !c["accounting_confirmed"] && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto"
                    onClick={async () => {
                      const r = await askText(tx("sf.601"), {
                        required: true,
                      });
                      if (r)
                        void run(
                          () =>
                            db.rpc("sf_reverse", {
                              _student: studentId,
                              _collection: c["id"],
                              _reason: r,
                            }),
                          tx("sf.602"),
                        );
                    }}
                  >
                    <RotateCcw className="size-4" /> {tx("sf.528")}
                  </Button>
                )}
              </div>
            </div>
          ))
        ) : (
          <EmptyDetail text={tx("sf.603")} />
        )}
        <p className="text-[11px] text-muted-foreground">{tx("sf.638")}</p>
      </Section>

      {f.events.length > 0 && (
        <Section title={tx("sf.604")} count={f.events.length}>
          <ol className="ms-2 border-s border-border">
            {[...f.events]
              .reverse()
              .slice(0, 30)
              .map((e) => (
                <li key={e["id"]} className="relative ps-5 py-3 first:pt-1 last:pb-1">
                  <span
                    aria-hidden
                    className="absolute -start-1 top-4 size-2 rounded-full bg-primary ring-4 ring-background"
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="text-sm font-medium">
                      {EVENT_LABEL[e["action"]] ?? e["action"]}
                    </span>
                    <time
                      className="text-xs tabular-nums text-muted-foreground"
                      dateTime={e["created_at"]}
                    >
                      {new Date(e["created_at"]).toLocaleString("ar-SA-u-nu-latn", {
                        timeZone: "Asia/Riyadh",
                      })}
                    </time>
                  </div>
                  {e["reason"] && (
                    <p className="mt-1 break-words text-xs text-muted-foreground">{e["reason"]}</p>
                  )}
                </li>
              ))}
          </ol>
        </Section>
      )}

      {creditFor && (
        <CreditDialog
          f={f}
          studentId={studentId}
          p={creditFor.p}
          refund={creditFor.refund}
          onClose={() => setCreditFor(null)}
          onDone={() => {
            setCreditFor(null);
            void refresh();
          }}
        />
      )}
      {dlg === "collect" && (
        <CollectDialog
          f={f}
          studentId={studentId}
          onClose={() => setDlg(null)}
          onDone={() => {
            setDlg(null);
            void refresh();
          }}
        />
      )}
      {dlg === "discount" && (
        <DiscountDialog
          f={f}
          studentId={studentId}
          onClose={() => setDlg(null)}
          onDone={() => {
            setDlg(null);
            void refresh();
          }}
        />
      )}
      {dlg === "transport" && yearId && (
        <TransportDialog
          f={f}
          studentId={studentId}
          yearId={yearId}
          onClose={() => setDlg(null)}
          onDone={() => {
            setDlg(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function Siblings({ studentId, yearId }: { studentId: string; yearId: string }) {
  const tx = useT();
  const q = useQuery({
    queryKey: [...SF_KEY, "siblings", studentId, yearId],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_siblings", {
        _student: studentId,
        _year: yearId,
      });
      if (error) throw error;
      return data as Row[];
    },
    retry: false,
  });
  const others = (q.data ?? []).filter((x) => x["id"] !== studentId);
  return (
    <Section title={tx("sf.605")} count={others.length}>
      {q.isLoading ? (
        <p className="text-xs text-muted-foreground">{tx("sf.639")}</p>
      ) : others.length ? (
        <>
          {!(q.data ?? []).find((x) => x["id"] === studentId)?.["rank"] && (
            <p className="text-xs font-semibold text-destructive">{tx("sf.640")}</p>
          )}
          {others.map((x) => (
            <div key={x["id"]} className="flex flex-wrap gap-2 text-xs">
              <b>{x["name"]}</b>
              <span>{x["school"]}</span>
              <span>{[x["stage"], x["grade"]].filter(Boolean).join(" — ") || tx("sf.606")}</span>
              <span>{x["rank"] ? tx("sf.t45", { p0: x["rank"] }) : tx("sf.607")}</span>
              <span>
                {num(x["sibling_discount"]) > 0
                  ? tx("sf.t46", { p0: money(x["sibling_discount"]) })
                  : tx("sf.608")}
              </span>
            </div>
          ))}
        </>
      ) : (
        <EmptyDetail text={tx("sf.609")} />
      )}
    </Section>
  );
}

const DETAIL_ICONS: [string, LucideIcon][] = [
  ["sf.098", Wallet],
  ["sf.586", Wallet],
  ["sf.257", Bus],
  ["sf.605", Users],
  ["sf.223", Percent],
  ["sf.599", Receipt],
  ["sf.604", History],
];

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  const Icon = DETAIL_ICONS.find(([k]) => tx(k) === title)?.[1] ?? Wallet;
  return (
    <section className="min-w-0 space-y-3 border-t py-4">
      <div className="flex items-center gap-2.5">
        <Icon aria-hidden className="size-4 shrink-0 text-primary" />
        <h4 className="text-sm font-bold">{title}</h4>
        {count !== undefined && count > 0 && (
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function EmptyDetail({ text }: { text: string }) {
  return (
    <div className="flex min-h-16 items-center gap-2 rounded-lg bg-muted/30 px-3 py-4 text-xs text-muted-foreground">
      <CircleCheck aria-hidden className="size-4 shrink-0" />
      <p>{text}</p>
    </div>
  );
}

type TransferFile = {
  id: string;
  collection_id: string;
  name: string;
  mime: string;
  path: string;
};
const BUCKET = "rikaz-files";
const TRANSFER_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
/** Optional bank-transfer proof: the server creates the file record (sf_transfer_attach) before the upload. Returns an error message or null. */
async function attachTransfer(collectionId: string, files: File[]): Promise<string | null> {
  let failed = 0;
  for (const file of files) {
    const r = await db.rpc("sf_transfer_attach", {
      _collection: collectionId,
      _name: file.name,
      _mime: file.type,
      _size: file.size,
    });
    if (r.error) return arabicError(r.error);
    const up = await db.storage.from(BUCKET).upload((r.data as { path: string }).path, file, {
      contentType: file.type,
    });
    if (up.error) failed++;
  }
  return failed ? tx("sf.t47", { p0: failed }) : null;
}
function TransferPick({ label, onPick }: { label: string; onPick: (f: File[]) => void }) {
  const tx = useT();
  return (
    <label className="cursor-pointer rounded border border-dashed px-2 py-0.5 text-[11px] text-primary hover:bg-muted">
      {label}
      <input
        type="file"
        className="hidden"
        accept={TRANSFER_TYPES.join(",")}
        onChange={(e) => {
          const fl = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (fl.some((x) => !TRANSFER_TYPES.includes(x.type))) {
            toast.error(tx("sf.610"));
            return;
          }
          if (fl.length) onPick(fl);
        }}
      />
    </label>
  );
}
function TransferFiles({ files }: { files: TransferFile[] }) {
  const tx = useT();
  const open = async (x: TransferFile) => {
    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(x.path, 60);
    if (error || !data) {
      toast.error(tx("sf.611"));
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };
  return (
    <>
      {files.map((x, i) => (
        <Button
          key={x.id}
          size="sm"
          variant="outline"
          className="h-6 px-2 text-[11px]"
          onClick={() => void open(x)}
        >
          {tx("sf.641")}
          {files.length > 1 ? ` ${i + 1}` : ""}
        </Button>
      ))}
    </>
  );
}

const obLabel = (o: Obligation) => `${KIND_LABEL[o.kind]} — ${TERM_LABEL(o.term)}`;

type CollectionRecovery = {
  key: string;
  state: "editing" | "uncertain" | "recorded";
  collectionId?: string;
};
function readCollectionRecovery(raw: string | null): CollectionRecovery | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CollectionRecovery>;
    if (
      typeof value.key !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(value.key) ||
      !["editing", "uncertain", "recorded"].includes(String(value.state))
    )
      return null;
    if (
      value.state === "recorded" &&
      (typeof value.collectionId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.collectionId))
    )
      return null;
    return {
      key: value.key,
      state: value.state,
      ...(value.collectionId ? { collectionId: value.collectionId } : {}),
    } as CollectionRecovery;
  } catch {
    return null;
  }
}

function CollectDialog({
  f,
  studentId,
  onClose,
  onDone,
}: {
  f: Fin;
  studentId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const tx = useT();
  const notify = useServerFn(processRecordedStudentCollection),
    qc = useQueryClient();
  const recoveryStorageKey = `sf:collection-recovery:${studentId}`;
  const [key, setKey] = useState<string>(() => crypto.randomUUID());
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState(false);
  const prevYear = new Map((f.previous ?? []).map((p) => [p.obligation.id, p.year]));
  const open = [...f.obligations, ...(f.previous ?? []).map((p) => p.obligation)].filter(
    (o, i, all) =>
      o.status === "pending" &&
      num(o.balance.remaining) > 0 &&
      all.findIndex((x) => x.id === o.id) === i,
  );
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [v, setV] = useState({
    method: "cash",
    paid_at: new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Riyadh",
    }),
    ref: "",
    payer: "",
    notes: "",
    collection_confirmed: false,
  });
  const [distributionAmount, setDistributionAmount] = useState("");
  const [distribution, setDistribution] = useState<ReturnType<typeof distributeCollection> | null>(
    null,
  );
  const creditStatus = useQuery({
    queryKey: [...SF_KEY, "credit-status", studentId, String(f.student["school_id"])],
    queryFn: async () => {
      const r = await db.rpc(
        "sf_collection_credit_status" as never,
        { _student: studentId, _school: f.student["school_id"] } as never,
      );
      if (r.error) throw r.error;
      return r.data as unknown as { ready: boolean; reason: string | null };
    },
    retry: false,
  });
  const [payerName, setPayerName] = useState("");
  const [newPayer, setNewPayer] = useState(false);
  const [cashReference, setCashReference] = useState(false);
  const payers = useQuery({
    queryKey: [...SF_KEY, "payers", studentId],
    queryFn: async () => {
      const result = await db.rpc("sf_payers_for" as never, { _student: studentId } as never);
      if (result.error) throw result.error;
      const value = (result.data ?? {}) as {
        saved?: { id: string; name: string }[];
        default_name?: string | null;
      };
      return {
        saved: Array.isArray(value.saved) ? value.saved : [],
        default_name: value.default_name ?? null,
      };
    },
  });
  useEffect(() => {
    if (payers.data?.default_name) setPayerName((name) => name || payers.data!.default_name!);
  }, [payers.data]);
  const payerOptions = [
    ...new Set(
      [
        payers.data?.default_name,
        ...(payers.data?.saved ?? []).map((p) => p.name),
        ...(!newPayer && payerName ? [payerName] : []),
      ].filter((name): name is string => !!name),
    ),
  ];
  const [receipt, setReceipt] = useState<Row | null>(null);
  const [recordedId, setRecordedId] = useState(""),
    [receiptBusy, setReceiptBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [officialReceiptId, setOfficialReceiptId] = useState("");
  const [transfer, setTransfer] = useState<File[]>([]);
  useEffect(() => {
    try {
      const saved = readCollectionRecovery(sessionStorage.getItem(recoveryStorageKey));
      const restored = saved ?? { key, state: "editing" as const };
      if (saved) {
        setKey(saved.key);
        if (saved.state === "uncertain") setUncertain(true);
        if (saved.state === "recorded" && saved.collectionId) setRecordedId(saved.collectionId);
      }
      sessionStorage.setItem(recoveryStorageKey, JSON.stringify(restored));
      setRecoveryReady(true);
      setRecoveryError(false);
    } catch {
      setRecoveryReady(false);
      setRecoveryError(true);
    }
    // Restore once for this student; later changes are persisted by the explicit submit/recovery actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recoveryStorageKey]);
  const saveRecovery = (state: CollectionRecovery["state"], collectionId?: string) => {
    setRecoveryReady(false);
    try {
      const value: CollectionRecovery = {
        key,
        state,
        ...(collectionId ? { collectionId } : {}),
      };
      sessionStorage.setItem(recoveryStorageKey, JSON.stringify(value));
      setRecoveryReady(true);
      setRecoveryError(false);
    } catch {
      setRecoveryError(
        true,
      ); /* The form stays disabled because reload-safe recovery is unavailable. */
    }
  };
  const finish = (done: boolean) => {
    try {
      sessionStorage.removeItem(recoveryStorageKey);
    } catch {
      /* A completed server record remains idempotent by its original key. */
    }
    if (done) onDone();
    else onClose();
  };
  // payer is always the signed-in employee recording the payment (enforced by the server); shown read-only
  const me = useQuery({
    queryKey: ["my-profile-name"],
    queryFn: async () => {
      const { data: u } = await db.auth.getUser();
      if (!u.user) return "";
      const { data } = await db
        .from("profiles")
        .select("full_name")
        .eq("id", u.user.id)
        .maybeSingle();
      return String(data?.["full_name"] ?? "");
    },
  });
  useEffect(() => {
    if (me.data) setV((x) => ({ ...x, payer: me.data! }));
  }, [me.data]);
  // Authorized collection outlets/methods for this employee (server-filtered; the insert trigger re-checks).
  const ch = useQuery({
    queryKey: [...SF_KEY, "my-channels", String(f.student["school_id"] ?? "")],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "sf_my_channels" as never,
        { _school: f.student["school_id"] } as never,
      );
      if (error) throw error;
      return data as unknown as {
        enforced: boolean;
        configured?: boolean;
        outlets: CollectionChannel[];
      };
    },
  });
  const [outletId, setOutletId] = useState("");
  const [methodId, setMethodId] = useState("");
  const selected = channelSelection(ch.data, ch.isError, ch.isPending, outletId, methodId);
  const { outlets, outlet, method: chMethod, useChannels } = selected;
  useEffect(() => {
    if (useChannels && chMethod && v.method !== chMethod.base_method)
      setV((x) => ({
        ...x,
        method: chMethod.base_method,
        collection_confirmed: false,
      }));
  }, [useChannels, chMethod, v.method]);
  const needsEvidence = collectionNeedsEvidence(chMethod?.config ?? {});
  const channelOk =
    recoveryReady && selected.ok && (!needsEvidence || (v.collection_confirmed && !!v.ref.trim()));
  const rows = open
    .filter((o) => amounts[o.id])
    .map((o) => ({ obligation_id: o.id, amount: Number(amounts[o.id]) }));
  const creditAmount = distribution ? Number(distribution.excess) : 0;
  const ok =
    channelOk &&
    (creditAmount === 0 || creditStatus.data?.ready === true) &&
    payerName.trim().length <= 160 &&
    (!distribution || distribution.canConfirm) &&
    rows.length > 0 &&
    rows.every((r) =>
      validAllocation(r.amount, num(open.find((o) => o.id === r.obligation_id)?.balance.remaining)),
    );
  const total = rows.reduce((s, r) => s + r.amount, 0) + creditAmount;
  const findRecorded = async () => {
    const r = await db.rpc("sf_get", { _student: studentId });
    const account = r.data as unknown as { collections?: Row[] } | null;
    const matches =
      account?.collections?.filter(
        (c) => c["student_id"] === studentId && c["request_key"] === key,
      ) ?? [];
    const id = matches[0]?.["id"];
    return {
      data: matches.length === 1 && typeof id === "string" ? { id } : null,
      error: r.error ?? (matches.length > 1 ? new Error("collection_identity_conflict") : null),
    };
  };
  const m = useMutation({
    mutationFn: async () => {
      if (!channelOk) throw new Error("وسيلة القبض غير متاحة؛ تحقق من المنفذ والصلاحيات أولًا");
      if (creditAmount > 0 && creditStatus.data?.ready !== true)
        throw new Error(creditStatus.data?.reason ?? "تعذر التحقق من معالجة الرصيد الدائن في وافق");
      // a bank transfer is recorded like any payment (balance + receipt at once) and also queued for the accountant's review; other methods need no review
      const data = await recordCollectionOnce({
        record: async () =>
          await db.rpc(
            (v.method === "bank" ? "sf_transfer_submit" : "sf_collect") as "sf_collect",
            {
              _student: studentId,
              _request_key: key,
              _p: {
                ...v,
                ...(payerName.trim() ? { payer_name: payerName.trim() } : {}),
                ...(useChannels && outlet && chMethod
                  ? { outlet_id: outlet.id, method_id: chMethod.id }
                  : {}),
                ...(creditAmount > 0 && distribution
                  ? {
                      credit_amount: distribution.excess,
                      received_amount: distribution.received,
                    }
                  : {}),
                allocations: rows,
              },
            },
          ),
        findExisting: findRecorded,
      });
      // the transfer image is optional and attached after the payment exists; a failed upload never undoes the payment
      if (v.method === "bank" && transfer.length) {
        const failed = await attachTransfer(String(data), transfer);
        if (failed) toast.error(failed);
      }
      // the receipt number is issued automatically with the payment; read it back to show it at once
      return completeCollectionHandoff(String(data), {
        notify: () => notify({ data: { studentId, collectionId: String(data) } }),
        readReceipt: async () => {
          const r = await db.rpc("sf_student_receipts", {
            _student: studentId,
          });
          return { data: r.data as Row[] | null, error: r.error };
        },
      });
    },
    onSuccess: (result) => {
      saveRecovery("recorded", result.collectionId);
      setUncertain(false);
      setRecordedId(result.collectionId);
      setOfficialReceiptId(result.officialDocumentId ?? "");
      void qc.invalidateQueries({ queryKey: SF_KEY });
      void qc.invalidateQueries({ queryKey: ["wafeq"] });
      if (v.method === "bank") toast.info("أُرسلت الحوالة لمراجعة المحاسب");
      toast.success("سُجل السداد في ركاز؛ تأكيد السند من وافق مستقل");
      result.warnings.forEach((w) => toast.warning(w));
      if (result.receipt) setReceipt(result.receipt);
    },
    onError: (e) => {
      if (e instanceof Error && e.message === "collection_result_unknown") {
        saveRecovery("uncertain");
        setUncertain(true);
        toast.warning("نتيجة التسجيل غير محسومة. تحقق من السداد المسجل دون إعادة إرساله.");
      } else toast.error(arabicError(e));
    },
  });
  if (uncertain)
    return (
      <Dialog open onOpenChange={() => {}}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>نتيجة السداد غير محسومة</DialogTitle>
          </DialogHeader>
          <p>لا يُسمح بتسجيله مرة أخرى قبل التحقق من النتيجة الأصلية.</p>
          <Button
            disabled={receiptBusy}
            onClick={async () => {
              setReceiptBusy(true);
              try {
                const r = await findRecorded();
                if (r.error) throw r.error;
                if (r.data) {
                  const id = r.data.id;
                  const result = await completeCollectionHandoff(id, {
                    notify: () => notify({ data: { studentId, collectionId: id } }),
                    readReceipt: async () => {
                      const saved = await db.rpc("sf_student_receipts", {
                        _student: studentId,
                      });
                      return {
                        data: saved.data as Row[] | null,
                        error: saved.error,
                      };
                    },
                  });
                  saveRecovery("recorded", id);
                  setRecordedId(id);
                  setOfficialReceiptId(result.officialDocumentId ?? "");
                  setReceipt(result.receipt);
                  setUncertain(false);
                  result.warnings.forEach((w) => toast.warning(w));
                  void qc.invalidateQueries({ queryKey: SF_KEY });
                  void qc.invalidateQueries({ queryKey: ["wafeq"] });
                } else toast.warning("لم تظهر نتيجة مؤكدة بعد؛ لا تُعد تسجيل السداد.");
              } catch {
                toast.warning("تعذر التحقق؛ لم يُرسل سداد آخر.");
              } finally {
                setReceiptBusy(false);
              }
            }}
          >
            تحقق من السداد المسجل
          </Button>
        </DialogContent>
      </Dialog>
    );
  if (recordedId && !receipt)
    return (
      <Dialog open onOpenChange={(o) => !o && finish(true)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>سُجل السداد بالفعل</DialogTitle>
          </DialogHeader>
          <p>
            {officialReceiptId
              ? "حُفظ سند وافق؛ يمكنك عرضه وطباعة نسخته الرسمية دون إعادة تسجيل السداد."
              : "تعذرت قراءة نسخة السند الآن. لا تُعد تسجيل السداد؛ أعد قراءة السند الموجود فقط."}
          </p>
          <bdi>{recordedId}</bdi>
          {officialReceiptId && <p>تأكد ارتباط سند في وافق؛ يُعرض رقمه الرسمي عند فتح السند.</p>}
          <WafeqAccountDocuments
            mode="receipts"
            students={[{ id: studentId, name: String(f.student["name"]) }]}
            {...(officialReceiptId ? { paymentId: officialReceiptId } : {})}
          />
          <div className="flex gap-2">
            <Button
              disabled={receiptBusy}
              onClick={async () => {
                setReceiptBusy(true);
                try {
                  const r = await db.rpc("sf_student_receipts", {
                    _student: studentId,
                  });
                  if (r.error) throw r.error;
                  const saved = (r.data as Row[] | null)?.find(
                    (x) => x["collection_id"] === recordedId,
                  );
                  if (saved) setReceipt(saved);
                  else toast.info("لم تظهر نسخة السند بعد؛ يبقى السداد محفوظًا.");
                } catch (e) {
                  toast.error(arabicError(e));
                } finally {
                  setReceiptBusy(false);
                }
              }}
            >
              إعادة قراءة السند
            </Button>
            <Button variant="outline" onClick={() => finish(true)}>
              إغلاق
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  if (receipt)
    return (
      <Dialog open onOpenChange={(o) => !o && finish(true)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>سُجل السداد في ركاز</DialogTitle>
          </DialogHeader>
          <p>
            هذا تأكيد تسجيل داخلي وليس سند قبض رسميًا. السند وأرقامه ومبالغه تُقرأ من وافق فقط بعد
            تأكيده.
          </p>
          <WafeqAccountDocuments
            students={[{ id: studentId, name: String(f.student["name"]) }]}
            mode="receipts"
            {...(officialReceiptId ? { paymentId: officialReceiptId } : {})}
          />
          <Button onClick={() => finish(true)}>إغلاق</Button>
        </DialogContent>
      </Dialog>
    );
  const carried = (o: Obligation) => prevYear.has(o.id);
  const distribute = () => {
    try {
      const preview = distributeCollection(
        distributionAmount,
        open.map((o) => ({
          id: o.id,
          kind: o.kind,
          remaining: String(o.balance.remaining),
          carried: carried(o),
        })),
        true,
      );
      setDistribution(preview);
      setAmounts(
        Object.fromEntries(
          preview.rows
            .filter((row) => Number(row.allocated) > 0)
            .map((row) => [row.id, row.allocated]),
        ),
      );
    } catch (e) {
      setDistribution(null);
      toast.error(arabicError(e));
    }
  };
  const remainingAll = open.reduce((s, o) => s + num(o.balance.remaining), 0);
  return (
    <Dialog open onOpenChange={(o) => !o && !m.isPending && finish(false)}>
      <DialogContent
        dir="rtl"
        className="flex max-h-[92dvh] w-[96vw] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-4xl"
      >
        <DialogHeader className="border-b bg-muted/30 px-4 py-5 pe-12 sm:px-6 sm:pe-12">
          <DialogTitle className="flex min-w-0 items-center gap-3 text-lg">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <CreditCard className="size-5" />
            </span>
            <span className="min-w-0 break-words">
              {tx("sf.635")}
              <span className="mt-1 block text-sm font-normal text-muted-foreground">
                {f.student["name"]}
              </span>
            </span>
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto bg-muted/20 px-4 py-5 sm:px-6">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{tx("sf.643")}</p>
              <p className="mt-2 text-xl font-bold tabular-nums">{money(remainingAll)}</p>
            </div>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="text-xs text-muted-foreground">{tx("sf.644")}</p>
              <p className="mt-2 text-xl font-bold tabular-nums text-primary">{money(total)}</p>
            </div>
          </div>
          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h4 className="min-w-0 text-sm font-bold">{tx("sf.645")}</h4>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDistribution(null);
                  setAmounts(
                    Object.fromEntries(open.map((o) => [o.id, String(o.balance.remaining)])),
                  );
                }}
              >
                {tx("sf.646")}
              </Button>
            </div>
            <div className="grid gap-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="grid gap-2 text-sm font-medium">
                مبلغ السداد
                <Input
                  className="h-11 bg-background"
                  aria-label="مبلغ توزيع السداد"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="0.00"
                  value={distributionAmount}
                  onChange={(e) => {
                    setDistributionAmount(e.target.value);
                    setDistribution(null);
                    setAmounts({});
                  }}
                />
              </label>
              <Button className="h-11" type="button" variant="outline" onClick={distribute}>
                توزيع مبلغ السداد
              </Button>
              <p className="text-xs leading-6 text-muted-foreground sm:col-span-2">
                الرسوم المرحلة من العام السابق أولًا، ثم النقل، ثم الدراسة، ثم باقي الرسوم. تجاوز
                موعد الاستحقاق وحده لا يجعل رسوم العام الحالي رسومًا مرحلة.
              </p>
              {distribution && (
                <p className="text-sm font-semibold sm:col-span-2">
                  المستلم {distribution.received} · المخصص للفواتير {distribution.allocated} ·
                  الرصيد الدائن {distribution.excess}
                </p>
              )}
              {creditAmount > 0 && creditStatus.data?.ready !== true && (
                <p role="alert" className="text-sm text-destructive sm:col-span-2">
                  {creditStatus.data?.reason ?? "تعذر التحقق من معالجة الرصيد الدائن في وافق"}؛
                  المعاينة متاحة، والتأكيد متوقف دون تغيير أي مبلغ.
                </p>
              )}
            </div>
            <div className="divide-y rounded-lg border bg-card">
              {open.map((o) => (
                <div
                  key={o.id}
                  className={
                    "grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center " +
                    (carried(o) ? "rounded-lg border border-destructive/40 bg-destructive/5" : "")
                  }
                >
                  <div className="min-w-0 space-y-1.5">
                    <p className="text-sm font-semibold">
                      {obLabel(o)}{" "}
                      {carried(o) && (
                        <span className="ms-2 inline-block rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
                          مرحلة من عام سابق
                        </span>
                      )}
                    </p>
                    {distribution && (
                      <p className="text-xs">
                        المخصص {distribution.rows.find((r) => r.id === o.id)?.allocated} · المتبقي
                        بعد السداد {distribution.rows.find((r) => r.id === o.id)?.after}
                      </p>
                    )}
                    {prevYear.has(o.id) && (
                      <span className="inline-block rounded-md bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                        {tx("sf.t26", { p0: fy(prevYear.get(o.id)) })}
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {tx("sf.080")}{" "}
                      <b className="ms-1 tabular-nums text-foreground">
                        {money(o.balance.remaining)}
                      </b>
                    </p>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:w-56">
                    <div className="min-w-0">
                      <Input
                        aria-label={tx("sf.t49", { p0: obLabel(o) })}
                        className="h-11 w-full text-end tabular-nums"
                        dir="ltr"
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        value={amounts[o.id] ?? ""}
                        onChange={(e) => {
                          setDistribution(null);
                          setAmounts({ ...amounts, [o.id]: e.target.value });
                        }}
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-11 shrink-0"
                      onClick={() => {
                        setDistribution(null);
                        setAmounts({
                          ...amounts,
                          [o.id]: String(o.balance.remaining),
                        });
                      }}
                    >
                      {tx("sf.647")}
                    </Button>
                  </div>
                </div>
              ))}
              {!open.length && (
                <p className="p-4 text-center text-sm text-muted-foreground">{tx("sf.648")}</p>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{tx("sf.649")}</p>
          </section>
          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <h4 className="text-sm font-bold">{tx("sf.650")}</h4>
            {recoveryError && (
              <p role="alert" className="text-sm text-destructive">
                تعذر حفظ معرف استعادة السداد مؤقتًا؛ التسجيل متوقف لحماية العملية من التكرار.
              </p>
            )}
            {ch.isPending && (
              <p role="status" className="text-sm">
                جارٍ قراءة وسائل ومنافذ القبض المصرح بها…
              </p>
            )}
            {ch.isError && (
              <ErrorState
                message="تعذر قراءة وسائل ومنافذ القبض؛ التسجيل متوقف دون الرجوع للقائمة العامة."
                onRetry={() => void ch.refetch()}
              />
            )}
            {!ch.isPending && !ch.isError && useChannels && !outlets.length && (
              <p role="alert" className="text-sm text-destructive">
                لا توجد وسيلة مفعّلة في منفذ مصرح لك به في هذا الفرع. راجع تهيئة وسائل القبض
                وصلاحياتها.
              </p>
            )}
            {needsEvidence && (
              <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={v.collection_confirmed}
                  onChange={(e) => setV({ ...v, collection_confirmed: e.target.checked })}
                />
                تأكدت من تحصيل المبلغ فعليًا، وأدخلت مرجع التحصيل. لا يُقبل وعد بالدفع أو شيك غير
                محصل.
              </label>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {useChannels ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="co">منفذ القبض</Label>
                    <select
                      id="co"
                      className={selectCls("h-11 w-full")}
                      value={outlet?.id ?? ""}
                      onChange={(e) => {
                        setOutletId(e.target.value);
                        setMethodId("");
                        setV((x) => ({ ...x, collection_confirmed: false }));
                      }}
                    >
                      {outlets.length !== 1 && <option value="">اختر المنفذ</option>}
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                    {!outlets.length && (
                      <p className="text-xs text-destructive">
                        لا توجد منافذ قبض مصرح لك بها في هذا الفرع.
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cm">{tx("sf.088")}</Label>
                    <select
                      id="cm"
                      className={selectCls("h-11 w-full")}
                      disabled={!outlet}
                      value={chMethod?.id ?? ""}
                      onChange={(e) => {
                        setMethodId(e.target.value);
                        setV((x) => ({ ...x, collection_confirmed: false }));
                      }}
                    >
                      {(outlet?.methods.length ?? 0) !== 1 && (
                        <option value="">اختر الوسيلة</option>
                      )}
                      {(outlet?.methods ?? []).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : !ch.isPending && !ch.isError && ch.data && !ch.data.configured ? (
                <div className="space-y-1">
                  <Label htmlFor="cm">{tx("sf.088")}</Label>
                  <select
                    id="cm"
                    className={selectCls("h-11 w-full")}
                    value={v.method}
                    onChange={(e) => setV({ ...v, method: e.target.value })}
                  >
                    {METHODS.map((x) => (
                      <option key={x.value} value={x.value}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="cd">{tx("sf.258")}</Label>
                <Input
                  id="cd"
                  className="h-11"
                  dir="ltr"
                  type="date"
                  value={v.paid_at}
                  onChange={(e) => setV({ ...v, paid_at: e.target.value })}
                />
              </div>
              {v.method !== "cash" || needsEvidence || cashReference ? (
                <div className="space-y-2">
                  <Label htmlFor="cr">{tx("sf.m_refno")}</Label>
                  <Input
                    id="cr"
                    className="h-11"
                    dir="ltr"
                    placeholder="مرجع عملية التحصيل"
                    value={v.ref}
                    onChange={(e) => setV({ ...v, ref: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    مرجع التحصيل، وليس رقم سند القبض؛ رقم السند يصدر بعد التسجيل.
                  </p>
                </div>
              ) : (
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCashReference(true)}
                  >
                    إضافة مرجع للسداد النقدي (اختياري)
                  </Button>
                </div>
              )}
              <div className="space-y-3 rounded-xl border bg-muted/20 p-4 sm:col-span-2">
                <Label htmlFor="payer-select">اختيار المسدد</Label>
                <select
                  id="payer-select"
                  className={selectCls("h-11 w-full bg-background")}
                  value={newPayer ? "__new__" : payerName}
                  onChange={(e) => {
                    const isNew = e.target.value === "__new__";
                    setNewPayer(isNew);
                    setPayerName(isNew ? "" : e.target.value);
                  }}
                >
                  <option value="">اختر المسدد</option>
                  {payerOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="__new__">إضافة مسدد جديد</option>
                </select>
                <div className="grid gap-2">
                  <Label htmlFor="payer-name">اسم المسدد</Label>
                  <Input
                    id="payer-name"
                    className={"h-11 " + (!newPayer ? "bg-muted/40" : "bg-background")}
                    readOnly={!newPayer}
                    placeholder={
                      newPayer ? "أدخل اسم المسدد الجديد" : "يظهر الاسم بعد اختياره من القائمة"
                    }
                    maxLength={160}
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                  />
                </div>
                {newPayer && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!payerName.trim()}
                    onClick={async () => {
                      const result = await db.rpc(
                        "sf_payer_save" as never,
                        {
                          _student: studentId,
                          _name: payerName.trim(),
                        } as never,
                      );
                      if (result.error) toast.error(arabicError(result.error));
                      else {
                        setNewPayer(false);
                        void payers.refetch();
                        toast.success("حُفظ المسدد للاستخدام لاحقًا");
                      }
                    }}
                  >
                    حفظ المسدد
                  </Button>
                )}
                <p className="text-xs leading-5 text-muted-foreground">
                  يثبّت الاسم المختار في السند، دون تغيير ولي الأمر أو العميل المحاسبي.
                </p>
                {payers.error && (
                  <p role="alert" className="text-xs text-destructive">
                    تعذر جلب المسددين؛ يمكنك إدخال الاسم دون تغيير بيانات الأسرة.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp">{tx("sf.265")}</Label>
                <Input id="cp" value={v.payer} readOnly disabled className="h-11 bg-muted" />
              </div>
              {v.method === "bank" && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 sm:col-span-2">
                  يتغيّر الرصيد ويصدر سند القبض فور التسجيل، ثم تُرسل الحوالة لمراجعة المحاسب. إذا
                  رفضها المحاسب يُلغى السند ويعود المبلغ إلى رصيد الطالب.
                </p>
              )}
              {v.method === "bank" && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2 text-xs sm:col-span-2">
                  <span className="text-muted-foreground">{tx("sf.652")}</span>
                  {transfer.map((x, i) => (
                    <span
                      key={i}
                      className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5"
                    >
                      {x.name}
                      <button
                        type="button"
                        aria-label={tx("sf.t50", { p0: x.name })}
                        className="text-destructive"
                        onClick={() => setTransfer(transfer.filter((_, j) => j !== i))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {transfer.length < 3 && (
                    <TransferPick
                      label={transfer.length ? tx("sf.614") : tx("sf.615")}
                      onPick={(fl) => setTransfer([...transfer, ...fl].slice(0, 3))}
                    />
                  )}
                </div>
              )}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cn">{tx("sf.160")}</Label>
                <Input
                  id="cn"
                  className="h-11"
                  value={v.notes}
                  onChange={(e) => setV({ ...v, notes: e.target.value })}
                />
              </div>
            </div>
          </section>
        </div>
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t bg-background px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6">
          <div>
            <div className="text-xs text-muted-foreground">{tx("sf.653")}</div>
            <div className="text-xl font-bold text-primary">{money(total)}</div>
            {!ok && rows.length > 0 && (
              <div className="text-xs text-destructive">{tx("sf.654")}</div>
            )}
          </div>
          <Button
            variant="ghost"
            className="h-11 shrink-0"
            disabled={m.isPending}
            onClick={onClose}
          >
            {tx("sf.528")}
          </Button>
          <Button
            className="col-span-2 h-11 gap-2 sm:col-span-1 sm:min-w-40"
            disabled={!ok || m.isPending}
            onClick={async () => {
              if (await ask(tx("sf.t51", { p0: money(total) }))) m.mutate();
            }}
          >
            {m.isPending ? tx("sf.616") : tx("sf.617")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DiscountDialog({
  f,
  studentId,
  onClose,
  onDone,
}: {
  f: Fin;
  studentId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const tx = useT();
  const [disc, setDisc] = useState("");
  const [obs, setObs] = useState<string[]>([]);
  const [preview, setPreview] = useState<Row[] | null>(null);
  const d = f.available_discounts.find((x) => x["id"] === disc);
  const eligible = f.obligations.filter(
    (o) =>
      o.status === "pending" &&
      (!d || d["kind"] === "both" || d["kind"] === o.kind) &&
      (!d || (d["terms"] as number[]).includes(o.term)),
  );
  const args = { _student: studentId, _discount: disc, _obligations: obs };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("sf.m14", { p0: f.student["name"] })}</DialogTitle>
        </DialogHeader>
        <select
          aria-label={tx("sf.291")}
          className={selectCls("w-full")}
          value={disc}
          onChange={(e) => {
            setDisc(e.target.value);
            setObs([]);
            setPreview(null);
          }}
        >
          <option value="">{tx("sf.655")}</option>
          {f.available_discounts.map((x) => (
            <option key={x["id"]} value={x["id"]}>
              {x["name"]} — {x["value_type"] === "percent" ? `${x["value"]}%` : money(x["value"])}
            </option>
          ))}
        </select>
        {d && (
          <div className="space-y-1">
            {eligible.map((o) => (
              <label key={o.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={obs.includes(o.id)}
                  onChange={(e) => {
                    setPreview(null);
                    setObs(e.target.checked ? [...obs, o.id] : obs.filter((x) => x !== o.id));
                  }}
                />
                {obLabel(o)} — {money(o.balance.net)}
              </label>
            ))}
            {!eligible.length && <p className="text-xs text-muted-foreground">{tx("sf.656")}</p>}
          </div>
        )}
        {preview && (
          <div className="rounded-lg border p-2 text-xs">
            {preview.map((p) => (
              <div key={p["obligation_id"]}>
                {KIND_LABEL[p["kind"]]} — {TERM_LABEL(p["term"])}:{" "}
                {tx("sf.m15", {
                  p0: money(p["discount"]),
                  p1: money(p["balance"]?.net),
                  p2: money(p["balance"]?.remaining),
                })}
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!disc || !obs.length}
            onClick={async () => {
              const { data, error } = await db.rpc("sf_discount_preview", args);
              if (error) toast.error(arabicError(error));
              else setPreview(data as Row[]);
            }}
          >
            {tx("sf.657")}
          </Button>
          <Button
            disabled={!preview}
            onClick={async () => {
              const { error } = await db.rpc("sf_discount_apply", args);
              if (error) toast.error(arabicError(error));
              else {
                toast.success(tx("sf.618"));
                onDone();
              }
            }}
          >
            {tx("sf.658")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TransportDialog({
  f,
  studentId,
  yearId,
  initialTerm,
  onClose,
  onDone,
}: {
  f: Fin;
  studentId: string;
  yearId: string;
  initialTerm?: 1 | 2;
  onClose: () => void;
  onDone: () => void;
}) {
  const tx = useT();
  const editableTerms: (1 | 2)[] = initialTerm ? [initialTerm] : [1, 2];
  const cur = (t: number) => f.transport.find((x) => x["term"] === t && x["year_id"] === yearId);
  const init = (t: number) => ({
    active: !!cur(t)?.["active"],
    bus_id: String(cur(t)?.["bus_id"] ?? ""),
    transport_type: String(cur(t)?.["transport_type"] ?? "round_trip"),
    address: String(cur(t)?.["address"] ?? ""),
  });
  const [subscribed, setSubscribed] = useState(
    f.transport.some((x) => x["active"] && x["year_id"] === yearId),
  );
  const [terms, setTerms] = useState({ 1: init(1), 2: init(2) });
  const [starts, setStarts] = useState(
    String(
      initialTerm
        ? (cur(initialTerm)?.["starts"] ??
            new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" }))
        : new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const buses = f.buses.filter((b) => b["op_status"] === "available");
  const save = async () => {
    setBusy(true);
    for (const t of editableTerms) {
      const v = terms[t];
      const active = subscribed && v.active;
      if (!active && !cur(t)?.["active"]) continue;
      const { error } = await db.rpc("sf_transport_save", {
        _student: studentId,
        _year: yearId,
        _term: t,
        _p: {
          active,
          bus_id: active ? v.bus_id : null,
          transport_type: active ? v.transport_type : null,
          starts,
          ...(active ? { address: v.address.trim() } : {}),
        },
      });
      if (error) {
        toast.error(`${TERM_LABEL(t)}: ${arabicError(error)}`);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    toast.success(tx("sf.619"));
    onDone();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("sf.m16", { p0: f.student["name"] })}</DialogTitle>
        </DialogHeader>
        <select
          aria-label={tx("sf.620")}
          className={selectCls("w-full")}
          value={subscribed ? "1" : "0"}
          onChange={(e) => setSubscribed(e.target.value === "1")}
        >
          <option value="0">{tx("sf.659")}</option>
          <option value="1">{tx("sf.660")}</option>
        </select>
        {subscribed && (
          <>
            <div className="space-y-1">
              <Label htmlFor="ts">{tx("sf.661")}</Label>
              <Input
                id="ts"
                type="date"
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
              />
            </div>
            {editableTerms.map((t) => (
              <fieldset key={t} className="space-y-2 rounded-lg border p-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={terms[t].active}
                    onChange={(e) =>
                      setTerms({
                        ...terms,
                        [t]: { ...terms[t], active: e.target.checked },
                      })
                    }
                  />
                  {TERM_LABEL(t)}
                </label>
                {terms[t].active && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label={tx("sf.t52", { p0: TERM_LABEL(t) })}
                      className={selectCls("w-full")}
                      value={terms[t].bus_id}
                      onChange={(e) =>
                        setTerms({
                          ...terms,
                          [t]: { ...terms[t], bus_id: e.target.value },
                        })
                      }
                    >
                      <option value="">{tx("sf.662")}</option>
                      {buses.map((b) => (
                        <option key={b["id"]} value={b["id"]}>
                          {b["code"]} — {b["plate"]} ({tx("sf.m_cap", { p0: b["capacity"] })})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={tx("sf.t53", { p0: TERM_LABEL(t) })}
                      className={selectCls("w-full")}
                      value={terms[t].transport_type}
                      onChange={(e) =>
                        setTerms({
                          ...terms,
                          [t]: { ...terms[t], transport_type: e.target.value },
                        })
                      }
                    >
                      {TRANSPORT_TYPES.map((x) => (
                        <option key={x.value} value={x.value}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                    <label className="col-span-2 space-y-1 text-sm">
                      <span>العنوان</span>
                      <Input
                        aria-label={`العنوان ${TERM_LABEL(t)}`}
                        value={terms[t].address}
                        maxLength={500}
                        onChange={(e) =>
                          setTerms({
                            ...terms,
                            [t]: { ...terms[t], address: e.target.value },
                          })
                        }
                      />
                    </label>
                  </div>
                )}
              </fieldset>
            ))}
            {!buses.length && <p className="text-xs text-destructive">{tx("sf.663")}</p>}
            <p className="text-xs text-muted-foreground">{tx("sf.664")}</p>
          </>
        )}
        <Button
          disabled={
            busy || (subscribed && editableTerms.some((t) => terms[t].active && !terms[t].bus_id))
          }
          onClick={save}
        >
          {tx("sf.211")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Landscape fee table: one row per fee item and term, amounts from the server balance only. */
function FeeTable({
  rows,
}: {
  rows: { k: "tuition" | "transport"; t: number; o?: Obligation | undefined }[];
}) {
  const tx = useT();
  const H = [
    tx("sf.348"),
    tx("sf.113"),
    tx("sf.621"),
    tx("sf.116"),
    tx("sf.292"),
    tx("sf.004"),
    tx("sf.080"),
    tx("sf.084"),
  ];
  const sum = (f: (o: Obligation) => unknown) =>
    rows.reduce((s, r) => s + (r.o ? num(f(r.o)) : 0), 0);
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            {H.map((h, i) => (
              <th
                key={h}
                className={`p-3 font-semibold ${i > 1 && i < 7 ? "text-end" : "text-start"}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ k, t, o }) => {
            const rem = o ? num(o.balance.remaining) : 0;
            return (
              <tr key={`${k}${t}`} className="border-t transition-colors hover:bg-muted/30">
                <td className="p-3 font-medium">{KIND_LABEL[k]}</td>
                <td className="p-3 text-muted-foreground">{TERM_LABEL(t)}</td>
                {o ? (
                  <>
                    <td className="p-3 text-end tabular-nums">{money(o.balance.gross)}</td>
                    <td className="p-3 text-end tabular-nums text-primary">
                      {num(o.balance.discount) ? `− ${money(o.balance.discount)}` : "—"}
                    </td>
                    <td className="p-3 text-end font-semibold tabular-nums">
                      {money(o.balance.net)}
                    </td>
                    <td className="p-3 text-end tabular-nums">{money(o.balance.recorded)}</td>
                    <td
                      className={`p-3 text-end font-bold tabular-nums ${rem > 0 ? "text-destructive" : "text-primary"}`}
                    >
                      {money(rem)}
                    </td>
                  </>
                ) : (
                  <td colSpan={5} className="p-3 text-center text-muted-foreground">
                    {tx("sf.665")}
                  </td>
                )}
                <td className="p-3">
                  <span
                    className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${o && rem <= 0 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
                  >
                    {paymentState(o)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 bg-muted/40 font-bold">
          <tr>
            <td className="p-3" colSpan={2}>
              {tx("sf.097")}
            </td>
            <td className="p-3 text-end tabular-nums">{money(sum((o) => o.balance.gross))}</td>
            <td className="p-3 text-end tabular-nums text-primary">
              {money(sum((o) => o.balance.discount))}
            </td>
            <td className="p-3 text-end tabular-nums">{money(sum((o) => o.balance.net))}</td>
            <td className="p-3 text-end tabular-nums">{money(sum((o) => o.balance.recorded))}</td>
            <td className="p-3 text-end tabular-nums text-destructive">
              {money(sum((o) => o.balance.remaining))}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** «الأرصدة السابقة»: carried items with the live balance of the original obligation (one source, no new debt). */
function PreviousBalances({
  prev,
  canSetup,
  onCredit,
}: {
  prev: Prev[];
  canSetup: boolean;
  onCredit: (p: Prev, refund: boolean) => void;
}) {
  const tx = useT();
  const H = [
    tx("sf.076"),
    tx("sf.077"),
    tx("sf.348"),
    tx("sf.302"),
    tx("sf.004"),
    tx("sf.080"),
    tx("sf.006"),
    tx("sf.622"),
    "",
  ];
  return (
    <Section title={tx("sf.098")}>
      {!prev.length ? (
        <EmptyDetail text={tx("sf.623")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="bg-muted/50">
              <tr>
                {H.map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prev.map((p) => {
                const b = p.obligation.balance;
                return (
                  <tr key={p.carry_id} className="border-t">
                    <td className="p-2">{fy(p.year)}</td>
                    <td className="p-2">{p.school}</td>
                    <td className="p-2">{obLabel(p.obligation)}</td>
                    <td className="p-2 tabular-nums">{money(b.net)}</td>
                    <td className="p-2 tabular-nums">{money(b.recorded)}</td>
                    <td
                      className={`p-2 font-semibold tabular-nums ${num(b.remaining) > 0 ? "text-destructive" : ""}`}
                    >
                      {money(b.remaining)}
                    </td>
                    <td className="p-2 tabular-nums">{money(b.credit)}</td>
                    <td className="p-2">
                      {p.days_late ? (
                        <span className="text-destructive">
                          {tx("sf.299")} {tx("sf.m_days", { p0: p.days_late })}
                        </span>
                      ) : num(b.remaining) > 0 ? (
                        tx("sf.082")
                      ) : num(b.credit) > 0 ? (
                        tx("sf.452")
                      ) : (
                        tx("sf.295")
                      )}
                    </td>
                    <td className="p-2">
                      {canSetup && num(b.credit) > 0 && (
                        <span className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => onCredit(p, false)}>
                            {tx("sf.666")}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => onCredit(p, true)}>
                            {tx("sf.587")}
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-muted-foreground">{tx("sf.667")}</p>
        </div>
      )}
    </Section>
  );
}

/** Owner-only credit use (pay a selected item) or refund; the server checks the available credit and the target remaining. */
function CreditDialog({
  f,
  studentId,
  p,
  refund,
  onClose,
  onDone,
}: {
  f: Fin;
  studentId: string;
  p: Prev;
  refund: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const tx = useT();
  const key = useMemo(() => crypto.randomUUID(), []);
  const avail = num(p.obligation.balance.credit);
  const targets = f.obligations.filter(
    (o) => o.status === "pending" && num(o.balance.remaining) > 0 && o.id !== p.obligation.id,
  );
  const [target, setTarget] = useState(targets[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState("bank");
  const [busy, setBusy] = useState(false);
  const max = refund
    ? avail
    : Math.min(avail, num(targets.find((o) => o.id === target)?.balance.remaining));
  const v = Number(amount);
  const ok = validAllocation(v, max) && reason.trim().length >= 3 && (refund || !!target);
  const save = async () => {
    if (!(await ask(tx(refund ? "sf.m_cfmref" : "sf.m_cfmuse", { p0: money(v) })))) return;
    setBusy(true);
    const { error } = refund
      ? await db.rpc("sf_credit_refund", {
          _student: studentId,
          _request_key: key,
          _source: p.obligation.id,
          _amount: v,
          _method: method,
          _reason: reason,
        })
      : await db.rpc("sf_credit_use", {
          _student: studentId,
          _request_key: key,
          _source: p.obligation.id,
          _target: target,
          _amount: v,
          _reason: reason,
        });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(refund ? tx("sf.624") : tx("sf.625"));
      onDone();
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {refund ? tx("sf.423") : tx("sf.422")} — {f.student["name"]}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          {tx("sf.m17", { p0: obLabel(p.obligation), p1: fy(p.year) })} <b>{money(avail)}</b>
        </p>
        {!refund &&
          (targets.length ? (
            <select
              aria-label={tx("sf.626")}
              className={selectCls("w-full")}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              {targets.map((o) => (
                <option key={o.id} value={o.id}>
                  {tx("sf.m_dash", {
                    p0: obLabel(o),
                    p1: tx("sf.080"),
                    p2: money(o.balance.remaining),
                  })}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-destructive">{tx("sf.668")}</p>
          ))}
        {refund && (
          <select
            aria-label={tx("sf.627")}
            className={selectCls("w-full")}
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="bank">{tx("sf.252")}</option>
            <option value="cash">{tx("sf.251")}</option>
            <option value="other">{tx("sf.256")}</option>
          </select>
        )}
        <div className="flex gap-2">
          <Input
            aria-label={tx("sf.087")}
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={tx("sf.t54", { p0: max })}
          />
          <Button variant="ghost" onClick={() => setAmount(String(max))}>
            {tx("sf.647")}
          </Button>
        </div>
        <Input
          aria-label={tx("sf.038")}
          placeholder={tx("sf.628")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Button disabled={!ok || busy} onClick={() => void save()}>
          {refund ? tx("sf.629") : tx("sf.630")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Bank transfers are already recorded (balance + receipt); this is the accountant's review. Rejecting (server: sf_transfer_decide) cancels the receipt and restores the balance. */
function PendingTransfers({
  school,
  studentId,
  onChange,
}: {
  school: string;
  studentId: string;
  onChange: () => void;
}) {
  const notify = useServerFn(processRecordedStudentCollection);
  const q = useQuery({
    queryKey: ["sf-transfers", school, studentId],
    enabled: !!school,
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "sf_transfers_list" as never,
        { _school: school, _student: studentId } as never,
      );
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  const [busy, setBusy] = useState("");
  const rows = (q.data ?? []).filter((r) => r["status"] !== "approved");
  if (!rows.length) return null;
  const decide = async (r: Row, approve: boolean) => {
    // transfers recorded before Dec 2 2026 have no payment yet (collection_id empty): approving records it now, rejecting cancels nothing
    const old = !r["collection_id"];
    const reason = approve
      ? null
      : await askText(
          old
            ? `سبب رفض الحوالة (${money(r["amount"])})`
            : `سبب رفض الحوالة (${money(r["amount"])}) — سيُلغى سند القبض ويعود المبلغ إلى رصيد الطالب`,
          { required: true },
        );
    if (!approve && !reason) return;
    if (
      approve &&
      !(await ask(
        old
          ? `اعتماد حوالة بمبلغ ${money(r["amount"])}؟ سُجّلت قبل تغيير النظام: سيُحدَّث الرصيد ويصدر سند القبض الآن.`
          : `تأكيد مراجعة حوالة بمبلغ ${money(r["amount"])}؟ الرصيد وسند القبض مسجّلان ولن يتغيّرا.`,
        { ok: old ? "اعتماد" : "تأكيد المراجعة" },
      ))
    )
      return;
    setBusy(String(r["id"]));
    const { data, error } = await db.rpc(
      "sf_transfer_decide" as never,
      { _id: r["id"], _approve: approve, _reason: reason } as never,
    );
    setBusy("");
    if (error) return void toast.error(arabicError(error));
    if (approve && data)
      try {
        await notify({ data: { studentId, collectionId: String(data) } });
      } catch {
        toast.warning("اعتُمدت الحوالة؛ تعذرت متابعة الربط الآن. لا تُعد تسجيل السداد.");
      }
    toast.success(
      approve
        ? old
          ? "اعتُمدت الحوالة وصدر سند القبض"
          : "تمت مراجعة الحوالة"
        : old
          ? "رُفضت الحوالة"
          : "رُفضت الحوالة وأُلغي سند القبض",
    );
    void q.refetch();
    onChange();
  };
  return (
    <Section title="الحوالات البنكية" count={rows.length}>
      {rows.map((r) => (
        <div
          key={r["id"]}
          className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 text-sm"
        >
          <b className="tabular-nums">{money(r["amount"])}</b>
          <span
            className={
              r["status"] === "pending"
                ? "rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900"
                : "rounded-full bg-muted px-2 py-0.5 text-xs"
            }
          >
            {r["status"] === "pending"
              ? r["collection_id"]
                ? "بانتظار مراجعة المحاسب"
                : "بانتظار الاعتماد — لم يُسجَّل سدادها بعد"
              : r["collection_id"]
                ? "مرفوضة — أُلغي السند"
                : "مرفوضة"}
          </span>
          <span className="text-xs text-muted-foreground" dir="ltr">
            {r["paid_at"]}
          </span>
          {r["ref"] && <bdi className="text-xs">{r["ref"]}</bdi>}
          {r["reason"] && <span className="text-xs text-muted-foreground">{r["reason"]}</span>}
          {r["status"] === "pending" && r["can_decide"] && (
            <span className="ms-auto flex gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => void decide(r, true)}>
                {r["collection_id"] ? "تأكيد المراجعة" : "اعتماد"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={() => void decide(r, false)}
              >
                رفض
              </Button>
            </span>
          )}
        </div>
      ))}
    </Section>
  );
}
