import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Plus, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { FileList, Uploader } from "@/components/homework/files";
import { Pill } from "@/components/admin/shared";
import { fmt } from "@/components/procurement/shared";
import { PeoplePicker } from "@/components/people-picker";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  METHOD,
  day,
  sar,
  todayRiyadh,
  type PcMe,
  type Row,
} from "@/components/procurement/shared";
import { LogList, useInvalidate } from "@/components/procurement/custody";
import { SettlementSheet } from "@/components/procurement/settlement-sheet";
import {
  ActionBox,
  BackLink,
  BalanceFlow,
  DateRange,
  DetailHeader,
  FField,
  Field,
  FormActions,
  FormCard,
  FormSection,
  Pager,
  Panel,
  SearchBox,
  TD,
  TDN,
  TH,
  THEAD,
  THN,
  TRC,
  TableCard,
  Toolbar,
} from "@/components/procurement/ui";
import { useT, tr, tl } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

export const R_KIND: Record<string, string> = lazyI18n(() => ({
  topup: tr("ws22.pc.requests.1"),
  settlement: tr("ws22.pc.requests.2"),
  purchase: tr("ws22.pc.requests.3"),
  adjust: tr("ws22.pc.requests.4"),
  transfer: tr("ws22.pc.requests.5"),
  need: tr("ws22.pc.needs.9"),
}));
export const R_STATUS: Record<string, string> = lazyI18n(() => ({
  draft: tr("ws22.pc.custody.108"),
  submitted: tr("ws22.pc.branchoverview.4"),
  approved: tr("ws22.pc.custody.107"),
  rejected: tr("ws22.pc.custody.110"),
  cancelled: tr("ws22.mt.needpanel.6"),
  done: tr("ws22.pc.requests.6"),
  awaiting_assignment: tr("ws22.mt.shared.4"),
  in_progress: tr("ws22.pc.needs.1"),
  closed_partial: tr("ws22.pc.needs.3"),
}));
const R_TONE: Record<string, "muted" | "warn" | "ok" | "bad"> = {
  draft: "muted",
  submitted: "warn",
  approved: "ok",
  rejected: "bad",
  cancelled: "muted",
  done: "ok",
};
const files = (fs: Row[]) => (fs ?? []).map((f: Row) => ({ ...f, size_bytes: f.size ?? 0 }));
const run = async (p: PromiseLike<{ error: unknown }>, ok?: string) => {
  const { error } = await p;
  if (error) {
    toast.error(arabicError(error));
    return false;
  }
  if (ok) toast.success(ok);
  return true;
};
const PAGE = 20;
const amountText = (r: Row) =>
  r.amount != null
    ? sar(r.amount)
    : r.custody_amount != null
      ? tr("ws22.pc.requests.7", { custody_amount: sar(r.custody_amount) })
      : "—";

export function RequestList({
  orgId,
  me,
  open,
  onNew,
  orgName,
}: {
  orgId: string;
  me: PcMe;
  open: (id: string) => void;
  onNew?: (() => void) | undefined;
  orgName: string;
}) {
  const tt = useT();
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const args = {
    _org: orgId,
    _kind: kind || null,
    _status: status || null,
    _q: q || null,
    _custody: null,
    _from: from || null,
    _to: to || null,
  };
  const list = useQuery({
    queryKey: ["pc-requests", args, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_request_list", {
        ...args,
        _limit: PAGE,
        _offset: page * PAGE,
      });
      if (error) throw error;
      return data as { total: number; rows: Row[] };
    },
  });
  async function exp(kindX: "xlsx" | "pdf" | "print") {
    const { data, error } = await db.rpc("pc_request_list", {
      ...args,
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const rows = (data.rows as Row[]).map((r) => [
      r.ref,
      R_KIND[r.kind] ?? r.kind,
      r.custody_ref ?? "",
      r.creator,
      r.purpose,
      r.amount == null ? "" : Number(r.amount),
      R_STATUS[r.status] ?? r.status,
      day(r.created_at),
    ]);
    const meta = {
      title: tt("ws22.pc.requests.8"),
      school: orgName,
      filters: [
        kind && R_KIND[kind],
        status && R_STATUS[status],
        q && tt("ws22.mt.requests.13", { p: q }),
      ].filter(Boolean) as string[],
    };
    const h = [
      tt("ws22.mt.requests.20"),
      tt("ws22.mt.requests.79"),
      tt("ws22.mt.requests.22"),
      tt("ws22.pc.expensegrid.12"),
      tt("ws22.pc.custody.84"),
      tt("ws22.pc.archive.8"),
      tt("ws22.pc.archive.3"),
      tt("ws22.mt.requests.26"),
      tt("ws22.mt.requests.29"),
    ];
    if (kindX === "xlsx") exportXlsx(meta, h, rows);
    else if (kindX === "pdf") await exportPdf(meta, h, rows);
    else {
      if (!rows.length) {
        toast.error(tt("ws22.pc.exportbuttons.1"));
        return;
      }
      try {
        printReport(meta, h, rows);
      } catch (e) {
        toast.error(arabicError(e));
      }
    }
  }
  const total = list.data?.total ?? 0;
  return (
    <div className="space-y-3">
      <Toolbar
        actions={
          <>
            {me.caps.export && (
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
            )}
            {onNew && (
              <Button size="sm" onClick={onNew}>
                <Plus className="size-4" />
                {tt("ws22.mt.opshome.14")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox
          placeholder={tt("ws22.pc.requests.9")}
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(0);
          }}
        />
        <Field label={tt("ws22.mt.requests.79")}>
          <select
            className={selectCls("w-44", true)}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{tt("ws22.pc.requests.10")}</option>
            {Object.entries(R_KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tt("ws22.mt.requests.26")}>
          <select
            className={selectCls("w-40", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{tt("ws22.pc.custody.23")}</option>
            <option value="open">{tt("ws22.pc.custody.24")}</option>
            {Object.entries(R_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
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
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState title={tt("ws22.pc.requests.11")} hint={tt("ws22.pc.requests.12")} />
      ) : (
        <>
          <ul className="divide-y rounded-2xl border bg-card md:hidden">
            {list.data.rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="w-full space-y-1 px-3 py-3 text-start hover:bg-muted/40"
                  onClick={() => open(r.id)}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{R_KIND[r.kind]}</span>
                    <span className="ms-auto">
                      <Pill tone={R_TONE[r.status] ?? "muted"}>{R_STATUS[r.status]}</Pill>
                    </span>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{r.purpose}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-mono">{r.ref}</span>
                    {r.custody_ref && <span className="font-mono">{r.custody_ref}</span>}
                    <span>{r.creator}</span>
                    <span className="ms-auto text-sm font-medium tabular-nums text-foreground">
                      {amountText(r)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <TableCard
            className="hidden md:block"
            caption={
              <span>
                <b className="text-foreground tabular-nums">{total}</b> {tt("ws22.pc.requests.13")}
              </span>
            }
          >
            <table className="w-full text-sm">
              <thead className={THEAD}>
                <tr>
                  {[
                    tt("ws22.mt.requests.20"),
                    tt("ws22.mt.requests.79"),
                    tt("ws22.mt.requests.22"),
                    tt("ws22.pc.expensegrid.12"),
                    tt("ws22.pc.custody.84"),
                    tt("ws22.pc.archive.8"),
                  ].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                  <th className={THN}>{tt("ws22.pc.archive.3")}</th>
                  <th className={TH}>{tt("ws22.mt.requests.26")}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((r) => (
                  <tr key={r.id} className={TRC} onClick={() => open(r.id)}>
                    <td className={`${TD} font-mono text-xs`}>{r.ref}</td>
                    <td className={`${TD} font-medium`}>{R_KIND[r.kind]}</td>
                    <td className={TD}>{r.school ?? "—"}</td>
                    <td className={`${TD} font-mono text-xs`}>{r.custody_ref ?? "—"}</td>
                    <td className={TD}>{r.creator}</td>
                    <td className={`${TD} max-w-56 truncate`}>{r.purpose}</td>
                    <td className={TDN}>{amountText(r)}</td>
                    <td className={TD}>
                      <Pill tone={R_TONE[r.status] ?? "muted"}>{R_STATUS[r.status]}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </>
      )}
      <Pager page={page} total={total} size={PAGE} setPage={setPage} />
    </div>
  );
}

export function RequestForm({
  orgId,
  me,
  kind: kind0,
  custodyId,
  initial,
  onDone,
  onCancel,
}: {
  orgId: string;
  me: PcMe;
  kind?: string | undefined;
  custodyId?: string | undefined;
  initial?: Row;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const tt = useT();
  // custody money actions are the accountant's (disburse); the holder only files a settlement (server re-checks in pc_request_save)
  const kinds = Object.keys(R_KIND).filter(
    (k) =>
      me.is_owner ||
      (me.caps.disburse ? ["topup", "adjust", "transfer", "settlement"] : ["settlement"]).includes(
        k,
      ),
  );
  const [kind, setKind] = useState<string>(
    initial?.kind ?? (kind0 && kinds.includes(kind0) ? kind0 : (kinds[0] ?? "settlement")),
  );
  const [custody, setCustody] = useState<string>(initial?.custody_id ?? custodyId ?? "");
  const [amount, setAmount] = useState(initial?.amount != null ? String(initial.amount) : "");
  const [purpose, setPurpose] = useState(initial?.purpose ?? "");
  const [supplier, setSupplier] = useState(initial?.supplier ?? "");
  const [cat, setCat] = useState(initial?.category_id ?? "");
  const [school, setSchool] = useState(initial?.school_id ?? me.create_schools[0] ?? "");
  const [to, setTo] = useState<string[]>(initial?.to_holder ? [initial.to_holder] : []);
  const [sign, setSign] = useState<"-" | "+">(
    initial?.amount != null && Number(initial.amount) > 0 ? "+" : "-",
  );
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const inv = useInvalidate();
  const custodies = useQuery({
    queryKey: ["pc-req-custodies", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_custody_list", {
        _org: orgId,
        _status: null,
        _q: null,
        _school: null,
        _mine: false,
        _limit: 200,
        _offset: 0,
      });
      if (error) throw error;
      return (data.rows as Row[]).filter((c) =>
        ["approved", "disbursed", "settling"].includes(c.status),
      );
    },
  });
  const sel = custodies.data?.find((c) => c.id === custody);
  const needsAmount = ["topup", "purchase", "adjust"].includes(kind);
  // these request kinds act on an existing custody
  const onCustody = ["topup", "settlement", "adjust", "transfer"].includes(kind);
  const [err, setErr] = useState<Record<string, string>>({});
  const clr = (k: string) =>
    setErr((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  async function save(submit: boolean) {
    const e: Record<string, string> = {};
    if (onCustody && !custody) e["custody"] = tl("اختر العهدة");
    if (needsAmount && !(Math.abs(Number(amount)) > 0)) e["amount"] = tl("أدخل مبلغًا أكبر من صفر");
    if (kind === "transfer" && !to[0]) e["to"] = tl("اختر المستلم الجديد");
    setErr(e);
    if (Object.keys(e).length) {
      toast.error(tl("راجع الحقول المحددة بالأحمر"));
      return;
    }
    setBusy(true);
    const amt = needsAmount
      ? kind === "adjust"
        ? Number(`${sign}${Math.abs(Number(amount))}`)
        : Number(amount)
      : null;
    const d = {
      kind,
      custody_id: custody || null,
      amount: amt,
      purpose,
      supplier: supplier || null,
      category_id: cat || null,
      school_id: custody ? null : school,
      to_holder: to[0] ?? null,
    };
    const { data, error } = await db.rpc("pc_request_save", {
      _org: orgId,
      _id: initial?.id ?? null,
      _d: d,
      _rev: initial?.rev ?? 0,
      _key: initial ? null : key,
    });
    if (error) {
      setBusy(false);
      toast.error(arabicError(error));
      return;
    }
    const id = data as string;
    if (submit) {
      const g = await db.rpc("pc_request_get", { _id: id });
      if (!g.error)
        await run(
          db.rpc("pc_request_action", {
            _id: id,
            _action: "submit",
            _rev: g.data.rev,
            _reason: null,
          }),
          tt("ws22.mt.requests.50"),
        );
    } else toast.success(tt("ws22.pc.requests.14"));
    setBusy(false);
    inv();
    onDone(id);
  }
  const hint: Record<string, string> = {
    topup: tt("ws22.pc.requests.15"),
    settlement: tt("ws22.pc.requests.16"),
    purchase: tt("ws22.pc.requests.17"),
    adjust: tt("ws22.pc.requests.18"),
    transfer: tt("ws22.pc.requests.19"),
  };
  return (
    <FormCard
      className="max-w-none"
      title={
        initial
          ? tt("ws22.pc.custody.42", { ref: initial.ref })
          : custodyId
            ? (R_KIND[kind] ?? kind)
            : tt("ws22.mt.opshome.14")
      }
      subtitle={hint[kind]}
    >
      {!initial && (
        <FormSection title={tl("نوع الطلب")} cols={1}>
          <div className="flex flex-wrap gap-2">
            {Object.entries(R_KIND)
              .filter(([k]) => kinds.includes(k))
              .map(([k, v]) => (
                <Button
                  key={k}
                  size="sm"
                  variant={kind === k ? "default" : "outline"}
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setErr({});
                  }}
                >
                  {v}
                </Button>
              ))}
          </div>
        </FormSection>
      )}
      <FormSection title={needsAmount ? tl("العهدة والمبلغ") : tl("العهدة")}>
        <FField
          className="sm:col-span-2"
          label={
            <>
              {tt("ws22.pc.expensegrid.12")}
              {kind === "purchase" ? tt("ws22.pc.expense.53") : ""}
            </>
          }
          required={onCustody}
          error={err["custody"]}
          hint={
            sel
              ? tt("ws22.pc.requests.21", {
                  book: sar(sel.bal.book),
                  pending: sar(sel.bal.pending),
                  available: sar(sel.bal.available),
                })
              : undefined
          }
        >
          <select
            aria-label={tt("ws22.pc.expensegrid.12")}
            className={selectCls()}
            value={custody}
            disabled={!!initial || !!custodyId}
            onChange={(e) => {
              setCustody(e.target.value);
              clr("custody");
            }}
          >
            <option value="">{tt("ws22.pc.expensegrid.13")}</option>
            {(custodies.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {tt("ws22.pc.expensegrid.14", {
                  ref: c.ref,
                  holder: c.holder,
                  available: sar(c.bal.available),
                })}
              </option>
            ))}
          </select>
        </FField>
        {kind === "purchase" && !custody && (
          <FField label={tt("ws22.mt.requests.22")}>
            <select
              className={selectCls()}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              {me.schools
                .filter((s) => me.create_schools.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </FField>
        )}
        {needsAmount && (
          <FField
            group
            label={
              kind === "purchase"
                ? tt("ws22.pc.requests.22")
                : kind === "adjust"
                  ? tt("ws22.pc.requests.23")
                  : tt("ws22.pc.requests.24")
            }
            required
            error={err["amount"]}
          >
            <div className="flex gap-2">
              {kind === "adjust" && (
                <select
                  className={selectCls("w-28")}
                  value={sign}
                  onChange={(e) => setSign(e.target.value as "-" | "+")}
                  aria-label={tt("ws22.pc.requests.25")}
                >
                  <option value="-">{tt("ws22.pc.requests.26")}</option>
                  <option value="+">{tt("ws22.pc.requests.27")}</option>
                </select>
              )}
              <Input
                aria-label={tl("المبلغ")}
                inputMode="decimal"
                dir="ltr"
                className="text-end"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  clr("amount");
                }}
                placeholder="0.00"
              />
            </div>
          </FField>
        )}
        {/* top-up / adjustment: the custody balance before and after, updated while typing */}
        {sel && (kind === "topup" || kind === "adjust") && (
          <div className="sm:col-span-2">
            <BalanceFlow
              before={Number(sel.bal.book)}
              amount={
                (kind === "adjust" && sign === "-" ? -1 : 1) * (Math.abs(Number(amount)) || 0)
              }
              labels={[
                tl("الرصيد قبل العملية"),
                kind === "topup" ? tl("مبلغ التعزيز") : tl("مبلغ التسوية"),
                tl("الرصيد بعد العملية"),
              ]}
              format={sar}
            />
          </div>
        )}
      </FormSection>
      <FormSection title={tl("التفاصيل")}>
        {kind === "purchase" && (
          <>
            <FField label={tt("ws22.pc.requests.28")}>
              <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            </FField>
            {me.categories.length > 0 && (
              <FField label={tt("ws22.mt.requests.23")}>
                <select
                  className={selectCls()}
                  value={cat}
                  onChange={(e) => setCat(e.target.value)}
                >
                  <option value="">{tt("ws22.pc.expense.26")}</option>
                  {me.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FField>
            )}
          </>
        )}
        <FField
          className="sm:col-span-2"
          label={kind === "adjust" ? tt("ws22.pc.requests.29") : tt("ws22.pc.archive.8")}
        >
          <Textarea
            aria-label={kind === "adjust" ? tt("ws22.pc.requests.29") : tt("ws22.pc.archive.8")}
            rows={2}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
          />
        </FField>
        {kind === "transfer" && (
          <FField
            group
            className="sm:col-span-2"
            label={tt("ws22.pc.requests.30")}
            required
            error={err["to"]}
          >
            <PeoplePicker
              purpose="pc_transfer"
              school={sel?.school_id ?? null}
              org={orgId}
              value={to}
              onChange={(v) => {
                setTo(v);
                clr("to");
              }}
              single
              label={tt("ws22.pc.requests.30")}
              compact
              exclude={sel ? [sel.holder_id] : []}
            />
          </FField>
        )}
      </FormSection>
      <FormActions>
        <Button disabled={busy} onClick={() => void save(true)}>
          {tt("ws22.pc.requests.31")}
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => void save(false)}>
          {tt("ws22.pc.custody.58")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {tt("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}

function TopupDisburse({ r, onDone }: { r: Row; onDone: () => void }) {
  const tt = useT();
  const [method, setMethod] = useState("transfer");
  const [ext, setExt] = useState("");
  const [doc, setDoc] = useState(todayRiyadh());
  const [note, setNote] = useState("");
  const [file, setFile] = useState("");
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const inv = useInvalidate();
  return (
    <ActionBox title={tt("ws22.pc.requests.32", { amount: sar(r.amount) })}>
      <p className="text-xs text-muted-foreground">
        {tl("يُسجَّل الصرف باسمك ووقت العملية في سجل الحركات.")}
      </p>
      <FormSection title={tl("بيانات الصرف")} cols={3}>
        <FField label={tt("ws22.pc.custody.60")} required>
          <select
            className={selectCls()}
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            {Object.entries(METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </FField>
        <FField
          label={tt("ws22.pc.requests.33")}
          required={method !== "cash"}
          hint={method === "cash" ? tl("اختياري للصرف النقدي") : undefined}
        >
          <Input value={ext} onChange={(e) => setExt(e.target.value)} />
        </FField>
        <FField label={tt("ws22.pc.custody.63")} required>
          <Input
            type="date"
            max={todayRiyadh()}
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
          />
        </FField>
        <FField label={tt("ws22.pc.custody.64")} className="sm:col-span-2 lg:col-span-3">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </FField>
      </FormSection>
      <FormSection title={tl("إثبات الصرف")} desc={tl("اختياري")} cols={1}>
        <div className="flex flex-wrap items-center gap-2">
          <Uploader
            label={tt("ws22.pc.requests.34")}
            create={async (f) => {
              const { data, error } = await db.rpc("create_pc_file", {
                _entity: "request",
                _id: r.id,
                _name: f.name,
                _mime: f.type,
                _size: f.size,
              });
              if (error) throw error;
              return data[0];
            }}
            release={(id) => db.rpc("pc_file_remove", { _file: id })}
            onDone={inv}
          />
          {r.files.length > 0 && (
            <select
              className={selectCls("max-w-sm")}
              value={file}
              onChange={(e) => setFile(e.target.value)}
              aria-label={tt("ws22.pc.custody.67")}
            >
              <option value="">{tl("— بدون إثبات —")}</option>
              {(r.files as Row[]).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </FormSection>
      <FormActions>
        <Button
          disabled={busy || (method !== "cash" && !ext.trim())}
          onClick={async () => {
            if (
              !(await ask(
                tt("ws22.pc.requests.35", {
                  amount: sar(r.amount),
                  holder: r.holder,
                }),
              ))
            )
              return;
            setBusy(true);
            const ok = await run(
              db.rpc("pc_topup_disburse", {
                _id: r.id,
                _rev: r.rev,
                _method: method,
                _external_ref: ext || null,
                _file: file || null,
                _doc_date: doc,
                _note: note || null,
                _key: key,
              }),
              tt("ws22.pc.requests.36"),
            );
            setBusy(false);
            if (ok) {
              inv();
              onDone();
            }
          }}
        >
          {tt("ws22.pc.custody.69")}
        </Button>
      </FormActions>
    </ActionBox>
  );
}

export function RequestDetail({
  id,
  me,
  back,
  openCustody,
  openExpense,
  edit,
}: {
  id: string;
  me: PcMe;
  back: () => void;
  openCustody: (id: string) => void;
  openExpense: (id: string) => void;
  edit: (r: Row) => void;
}) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["pc-request", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_request_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const [pay, setPay] = useState(false);
  const inv = useInvalidate();
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const r = q.data!;
  const act = async (action: string, msg: string, prompt?: string) => {
    let reason: string | null = null;
    if (prompt) {
      reason = await askText(prompt, { required: true });
      if (!reason) return;
    } else if (
      action === "approve" &&
      !(await ask(
        tt("ws22.pc.requests.38", {
          kind: R_KIND[r.kind] ?? "",
          ref: r.ref,
          amount: r.amount != null ? tt("ws22.pc.requests.37", { amount: sar(r.amount) }) : "",
        }),
      ))
    )
      return;
    if (
      await run(
        db.rpc("pc_request_action", {
          _id: r.id,
          _action: action,
          _rev: r.rev,
          _reason: reason,
        }),
        msg,
      )
    )
      inv();
  };
  return (
    <div className="space-y-4">
      <BackLink onClick={back} label={tt("ws22.pc.requests.39")} />
      <DetailHeader
        refText={
          <>
            {r.ref} · {R_KIND[r.kind]}
          </>
        }
        title={r.purpose}
        status={<Pill tone={R_TONE[r.status] ?? "muted"}>{R_STATUS[r.status]}</Pill>}
        facts={[
          ...(r.custody_id
            ? [
                [
                  tt("ws22.pc.expensegrid.12"),
                  <button
                    key="c"
                    className="text-primary"
                    onClick={() => openCustody(r.custody_id)}
                  >
                    {r.custody_ref} ({r.holder})
                  </button>,
                ] as [string, React.ReactNode],
              ]
            : []),
          [tt("ws22.mt.requests.22"), r.school],
          [tt("ws22.pc.custody.84"), r.creator],
          [tt("ws22.mt.requests.29"), fmt(r.created_at)],
          ...(r.amount != null
            ? [
                [
                  tt("ws22.pc.archive.3"),
                  <b
                    key="a"
                    className={`tabular-nums ${Number(r.amount) < 0 ? "text-destructive" : ""}`}
                  >
                    {sar(r.amount)}
                    {r.kind === "adjust"
                      ? Number(r.amount) < 0
                        ? tt("ws22.pc.requests.40")
                        : tt("ws22.pc.requests.41")
                      : ""}
                  </b>,
                ] as [string, React.ReactNode],
              ]
            : []),
          ...(r.supplier
            ? [
                [
                  tt("ws22.pc.requests.28"),
                  `${r.supplier}${r.category ? ` · ${r.category}` : ""}`,
                ] as [string, React.ReactNode],
              ]
            : []),
          ...(r.to_holder_name
            ? [
                [
                  tt("ws22.pc.requests.30"),
                  <span key="t">
                    {r.to_holder_name}
                    {r.new_custody_ref ? (
                      <>
                        {" "}
                        ·{" "}
                        <button
                          className="text-primary"
                          onClick={() => openCustody(r.new_custody_id)}
                        >
                          {r.new_custody_ref}
                        </button>
                      </>
                    ) : null}
                  </span>,
                ] as [string, React.ReactNode],
              ]
            : []),
          ...(r.bal
            ? [
                [
                  tt("ws22.pc.requests.42"),
                  tt("ws22.pc.requests.43", {
                    book: sar(r.bal.book),
                    available: sar(r.bal.available),
                  }),
                ] as [string, React.ReactNode],
              ]
            : []),
          ...(r.decider
            ? [
                [
                  tt("ws22.pc.custody.86"),
                  `${r.decider} — ${fmt(r.decided_at)}${r.decision_reason ? ` «${r.decision_reason}»` : ""}`,
                ] as [string, React.ReactNode],
              ]
            : []),
        ]}
        actions={
          <>
            {r.can.edit && (
              <>
                <Button size="sm" variant="outline" onClick={() => edit(r)}>
                  {tt("ws22.mt.requests.198")}
                </Button>
                <Button size="sm" onClick={() => void act("submit", tt("ws22.mt.requests.50"))}>
                  {tt("ws22.mt.requests.167")}
                </Button>
              </>
            )}
            {r.can.decide && (
              <>
                <Button
                  size="sm"
                  onClick={() =>
                    void act(
                      "approve",
                      r.kind === "adjust" ? tt("ws22.pc.requests.44") : tt("ws22.pc.requests.45"),
                    )
                  }
                >
                  {tt("ws22.pc.custody.89")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void act("return", tt("ws22.mt.requests.131"), tt("ws22.pc.expense.69"))
                  }
                >
                  {tt("ws22.mt.shared.32")}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() =>
                    void act("reject", tt("ws22.pc.expense.70"), tt("ws22.pc.expense.71"))
                  }
                >
                  {tt("ws22.pc.custody.91")}
                </Button>
              </>
            )}
            {r.can.disburse && !pay && (
              <Button size="sm" onClick={() => setPay(true)}>
                {tt("ws22.pc.requests.46")}
              </Button>
            )}
            {r.can.accept && (
              <>
                <Button
                  size="sm"
                  onClick={async () => {
                    if (
                      (await ask(
                        tt("ws22.pc.requests.48", {
                          custody_ref: r.custody_ref,
                          book: sar(r.bal?.book),
                        }),
                      )) &&
                      (await run(
                        db.rpc("pc_transfer_accept", { _id: r.id }),
                        tt("ws22.pc.requests.49"),
                      ))
                    )
                      inv();
                  }}
                >
                  {tt("ws22.pc.requests.47")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void act("decline", tt("ws22.pc.requests.50"), tt("ws22.pc.requests.51"))
                  }
                >
                  {tt("ws22.mt.requests.91")}
                </Button>
              </>
            )}
            {r.can.cancel && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void act("cancel", tt("ws22.pc.expense.72"), tt("ws22.pc.expense.73"))
                }
              >
                {tt("ws22.mt.needpanel.23")}
              </Button>
            )}
          </>
        }
      >
        {r.status === "submitted" && !r.can.decide && me.caps.approve && (
          <p className="text-xs text-muted-foreground">{tt("ws22.pc.requests.52")}</p>
        )}
        {r.kind === "transfer" && r.status === "approved" && !r.can.accept && (
          <p className="text-xs text-muted-foreground">
            {tt("ws22.pc.requests.53")} {r.to_holder_name ?? tt("ws22.pc.requests.30")}
            {tt("ws22.pc.requests.54")}
          </p>
        )}
        {r.kind === "purchase" && r.status === "approved" && (
          <p className="text-xs text-muted-foreground">{tt("ws22.pc.requests.55")}</p>
        )}
      </DetailHeader>
      {pay && <TopupDisburse r={r} onDone={() => setPay(false)} />}
      {r.kind === "settlement" && r.custody_id && (
        <SettlementSheet
          orgId={r.org_id}
          custodyId={r.custody_id}
          me={me}
          open={openExpense}
          orgName={r.school ?? ""}
          readOnly={r.status !== "submitted" && r.status !== "approved"}
          title={tt("ws22.pc.requests.56", {
            custody_ref: r.custody_ref,
            school: r.school,
          })}
        />
      )}
      <Panel title={tt("ws22.mt.requests.169")} count={r.files.length}>
        <div className="space-y-2">
          <FileList
            files={files(r.files)}
            onRemove={
              r.can.edit
                ? async (f) => {
                    if (
                      await run(
                        db.rpc("pc_file_remove", { _file: f["id"] }),
                        tt("ws22.mt.requests.170"),
                      )
                    )
                      inv();
                  }
                : undefined
            }
          />
          {!r.files.length && (
            <p className="text-sm text-muted-foreground">{tt("ws22.mt.requests.171")}</p>
          )}
          {r.can.edit && (
            <Uploader
              label={tt("ws22.pc.requests.57")}
              create={async (f) => {
                const { data, error } = await db.rpc("create_pc_file", {
                  _entity: "request",
                  _id: r.id,
                  _name: f.name,
                  _mime: f.type,
                  _size: f.size,
                });
                if (error) throw error;
                return data[0];
              }}
              release={(fid) => db.rpc("pc_file_remove", { _file: fid })}
              onDone={inv}
            />
          )}
        </div>
      </Panel>
      {r.expenses.length > 0 && (
        <Panel title={tt("ws22.pc.requests.58")} count={r.expenses.length}>
          <div className="space-y-1">
            {(r.expenses as Row[]).map((e) => (
              <button
                key={e.id}
                className="block text-sm text-primary"
                onClick={() => openExpense(e.id)}
              >
                {e.ref} · {sar(e.total)}
              </button>
            ))}
          </div>
        </Panel>
      )}
      <LogList log={r.log} />
    </div>
  );
}

/** Settlement checklist + return / carry / close actions on a custody (all checks repeated on the server). */

/** Settlement checklist + return / carry / close actions on a custody (all checks repeated on the server). */
export function CustodyOps({
  c,
  me,
  openRequest,
}: {
  c: Row;
  me: PcMe;
  openRequest: (id: string) => void;
}) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["pc-caps", c.id, c.rev],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_custody_caps", { _id: c.id });
      if (error) throw error;
      return data as Row;
    },
  });
  const [mode, setMode] = useState<"" | "return" | "carry">("");
  const [requestKind, setRequestKind] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [file, setFile] = useState("");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const inv = useInvalidate();
  if (!q.data) return null;
  const k = q.data;
  const reset = () => {
    setMode("");
    setAmount("");
    setFile("");
    setTarget("");
    setReason("");
    setKey(crypto.randomUUID());
    inv();
  };
  const fs = (c.files as Row[]) ?? [];
  const anyReq = k.topup || k.settle || k.adjust || k.transfer || k.purchase;
  return (
    <div className="space-y-3">
      {(anyReq || k.return_cash || k.carry || k.close) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
          <span className="me-1 text-sm font-semibold">{tt("ws22.pc.requests.59")}</span>
          {k.topup && (
            <Button size="sm" variant="outline" onClick={() => setRequestKind("topup")}>
              {tt("ws22.pc.requests.60")}
            </Button>
          )}
          {k.purchase && (
            <Button size="sm" variant="outline" onClick={() => setRequestKind("purchase")}>
              {tt("ws22.pc.requests.61")}
            </Button>
          )}
          {k.settle && (
            <Button size="sm" variant="outline" onClick={() => setRequestKind("settlement")}>
              {tt("ws22.pc.requests.62")}
            </Button>
          )}
          {k.adjust && (
            <Button size="sm" variant="outline" onClick={() => setRequestKind("adjust")}>
              {tt("ws22.pc.requests.4")}
            </Button>
          )}
          {k.transfer && (
            <Button size="sm" variant="outline" onClick={() => setRequestKind("transfer")}>
              {tt("ws22.pc.requests.63")}
            </Button>
          )}
          {k.return_cash && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMode(mode === "return" ? "" : "return")}
            >
              {tt("ws22.pc.requests.64")}
            </Button>
          )}
          {k.carry && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMode(mode === "carry" ? "" : "carry")}
            >
              {tt("ws22.pc.requests.65")}
            </Button>
          )}
        </div>
      )}
      {requestKind && (
        <RequestForm
          key={requestKind}
          orgId={c.org_id}
          me={me}
          kind={requestKind}
          custodyId={c.id}
          onDone={() => {
            setRequestKind("");
            inv();
          }}
          onCancel={() => setRequestKind("")}
        />
      )}
      {mode === "return" && (
        <ActionBox
          title={tt("ws22.pc.requests.66", {
            holder: c.holder,
            available: sar(c.bal.available),
          })}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>{tt("ws22.pc.archive.3")}</Label>
              <Input
                aria-label={tt("ws22.pc.archive.3")}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>{tt("ws22.pc.requests.67")}</Label>
              <select
                aria-label={tt("ws22.pc.requests.67")}
                className={selectCls()}
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {Object.entries(METHOD).map(([x, v]) => (
                  <option key={x} value={x}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{tt("ws22.pc.custody.64")}</Label>
              <Input
                aria-label={tt("ws22.pc.custody.64")}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <Uploader
            label={tt("ws22.pc.requests.68")}
            create={async (f) => {
              const { data, error } = await db.rpc("create_pc_file", {
                _entity: "custody",
                _id: c.id,
                _name: f.name,
                _mime: f.type,
                _size: f.size,
              });
              if (error) throw error;
              return data[0];
            }}
            release={(id) => db.rpc("pc_file_remove", { _file: id })}
            onDone={inv}
          />
          {fs.length > 0 && (
            <select
              className={selectCls()}
              value={file}
              onChange={(e) => setFile(e.target.value)}
              aria-label={tt("ws22.pc.requests.69")}
            >
              <option value="">{tt("ws22.pc.requests.70")}</option>
              {fs.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          <Button
            disabled={!file || !Number(amount)}
            onClick={async () => {
              if (
                (await ask(
                  tt("ws22.pc.requests.71", {
                    amount: sar(amount),
                    holder: c.holder,
                  }),
                )) &&
                (await run(
                  db.rpc("pc_return_cash", {
                    _custody: c.id,
                    _amount: Number(amount),
                    _method: method,
                    _file: file,
                    _doc_date: todayRiyadh(),
                    _note: reason || null,
                    _key: key,
                  }),
                  tt("ws22.pc.requests.72"),
                ))
              )
                reset();
            }}
          >
            {tt("ws22.pc.expense.94")}
          </Button>
        </ActionBox>
      )}
      {mode === "carry" && (
        <ActionBox title={tt("ws22.pc.requests.73")}>
          {!k.carry_targets.length ? (
            <p className="text-sm text-muted-foreground">
              {tt("ws22.pc.requests.74", { holder: c.holder })}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label>{tt("ws22.pc.requests.75")}</Label>
                  <select
                    aria-label={tt("ws22.pc.requests.75")}
                    className={selectCls()}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="">{tt("ws22.pc.expensegrid.13")}</option>
                    {(k.carry_targets as Row[]).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.ref} · {t.purpose}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>
                    {tt("ws22.pc.requests.76", {
                      available: sar(c.bal.available),
                    })}
                  </Label>
                  <Input
                    aria-label={tl("مبلغ الترحيل")}
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div>
                  <Label>{tt("ws22.pc.expense.57")}</Label>
                  <Input
                    aria-label={tt("ws22.pc.expense.57")}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>
              </div>
              <Button
                disabled={!target || !Number(amount) || reason.trim().length < 3}
                onClick={async () => {
                  if (
                    (await ask(tt("ws22.pc.requests.78", { amount: sar(amount) }))) &&
                    (await run(
                      db.rpc("pc_carry", {
                        _from: c.id,
                        _to: target,
                        _amount: Number(amount),
                        _reason: reason,
                        _key: key,
                      }),
                      tt("ws22.pc.requests.79"),
                    ))
                  )
                    reset();
                }}
              >
                {tt("ws22.pc.requests.77")}
              </Button>
            </>
          )}
        </ActionBox>
      )}
      {c.status === "closed" &&
        (k.requests as Row[]).some((x) => x.kind === "transfer" && x.status === "done") &&
        (() => {
          const t = (k.requests as Row[]).find(
            (x) => x.kind === "transfer" && x.status === "done",
          )!;
          return (
            <Panel title={tt("ws22.pc.requests.80")}>
              <div className="space-y-2 text-sm">
                <p className="text-muted-foreground">{tt("ws22.pc.requests.81")}</p>
                <button className="text-primary" onClick={() => openRequest(t.id)}>
                  {tt("ws22.pc.requests.82", { ref: t.ref })}
                </button>
                {c.closed_at && (
                  <p className="text-muted-foreground">
                    {tt("ws22.pc.requests.83", {
                      closed_at: fmt(c.closed_at),
                      closed_by: k.closed_by,
                    })}
                  </p>
                )}
              </div>
            </Panel>
          );
        })()}
      {k.settlement &&
        (c.status === "settling" ||
          (c.status === "closed" &&
            !(k.requests as Row[]).some((x) => x.kind === "transfer" && x.status === "done"))) && (
          <Panel
            title={c.status === "closed" ? tt("ws22.pc.requests.84") : tt("ws22.pc.requests.85")}
          >
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {tt("ws22.pc.requests.86", {
                  approved: k.settlement.expenses.approved,
                  net: sar(k.settlement.expenses.net),
                  vat: sar(k.settlement.expenses.vat),
                  total: sar(k.settlement.expenses.total),
                  returned: sar(k.settlement.bal.returned),
                  carried: sar(k.settlement.bal.carried),
                  adjusted: sar(k.settlement.bal.adjusted),
                })}
              </p>
              <ul className="space-y-1 text-sm">
                {(k.settlement.items as Row[]).map((x) => (
                  <li key={x.key} className={x.ok ? "text-primary" : "text-destructive"}>
                    {x.ok ? "✓" : "✗"} {x.label}
                    {!x.ok && x.value != null
                      ? ` (${x.key === "balance" || x.key === "pending" ? sar(x.value) : x.value})`
                      : ""}
                  </li>
                ))}
              </ul>
              {c.closed_at && (
                <p className="text-sm text-muted-foreground">
                  {tt("ws22.pc.requests.83", {
                    closed_at: fmt(c.closed_at),
                    closed_by: k.closed_by,
                  })}
                </p>
              )}
              {k.close && (
                <Button
                  size="sm"
                  disabled={!k.settlement.ok}
                  onClick={async () => {
                    const why = await askText(tt("ws22.pc.requests.88"), {
                      required: true,
                    });
                    if (
                      why &&
                      (await run(
                        db.rpc("pc_custody_close", {
                          _id: c.id,
                          _rev: c.rev,
                          _reason: why,
                        }),
                        tt("ws22.pc.requests.89"),
                      ))
                    )
                      inv();
                  }}
                >
                  {tt("ws22.pc.requests.87")}
                </Button>
              )}
              {c.status === "settling" && !k.close && me.caps.approve && (
                <p className="text-xs text-muted-foreground">{tt("ws22.pc.requests.90")}</p>
              )}
            </div>
          </Panel>
        )}
      {k.requests.length > 0 && (
        <Panel title={tt("ws22.pc.requests.91")} count={k.requests.length} flush>
          <ul className="divide-y text-sm">
            {(k.requests as Row[]).map((r) => (
              <li
                key={r.id}
                className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-2.5 hover:bg-muted/40"
                onClick={() => openRequest(r.id)}
              >
                <span className="font-mono text-xs">{r.ref}</span>
                <span>{R_KIND[r.kind]}</span>
                <span className="text-muted-foreground">{r.purpose}</span>
                <span className="ms-auto tabular-nums">{amountText(r)}</span>
                <Pill tone={R_TONE[r.status] ?? "muted"}>{R_STATUS[r.status]}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
