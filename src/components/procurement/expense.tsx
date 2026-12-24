import { CustomFieldInput } from "@/components/procurement/custom-field";
import { tl } from "@/i18n";
import { SupplierPick } from "@/components/procurement/suppliers";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Plus, Printer, Trash2 } from "lucide-react";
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
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  E_STATUS,
  TONE,
  calcLine,
  day,
  num,
  sar,
  todayRiyadh,
  usePcForms,
  type PcMe,
  type Row,
} from "@/components/procurement/shared";
import { LogList, useInvalidate } from "@/components/procurement/custody";
import {
  BackLink,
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
  TFOOT,
  TH,
  THEAD,
  THN,
  TR,
  TRC,
  TableCard,
  Toolbar,
} from "@/components/procurement/ui";
import { useMyNeeds } from "@/components/procurement/needs";
import { useT } from "@/i18n";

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

export function ExpenseList({
  orgId,
  me,
  open,
  orgName,
  onNew,
}: {
  orgId: string;
  me: PcMe;
  open: (id: string) => void;
  orgName: string;
  onNew?: (() => void) | undefined;
}) {
  const t = useT();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [school, setSchool] = useState("");
  const [cat, setCat] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const args = {
    _org: orgId,
    _status: status || null,
    _q: q || null,
    _school: school || null,
    _custody: null,
    _category: cat || null,
    _from: from || null,
    _to: to || null,
  };
  const list = useQuery({
    queryKey: ["pc-expenses", args, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_expense_list", {
        ...args,
        _limit: PAGE,
        _offset: page * PAGE,
      });
      if (error) throw error;
      return data as { total: number; sums: Row; rows: Row[] };
    },
  });
  const reset = () => setPage(0);
  async function exp(kind: "xlsx" | "pdf" | "print") {
    const { data, error } = await db.rpc("pc_expense_list", {
      ...args,
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const rows = (data.rows as Row[]).map((e) => [
      e.ref,
      day(e.purchase_date),
      e.custody_ref ?? t("ws22.pc.expensegrid.11"),
      e.creator,
      e.supplier,
      e.invoice_no ?? "",
      e.description,
      e.category ?? "",
      E_STATUS[e.status] ?? e.status,
      Number(e.net),
      Number(e.vat),
      Number(e.total),
    ]);
    const meta = {
      title: t("ws22.pc.expense.1"),
      school: orgName,
      filters: [
        status && t("ws22.mt.requests.5", { status: E_STATUS[status] ?? status }),
        q && t("ws22.mt.requests.13", { p: q }),
        from && t("ws22.mt.requests.11", { from }),
        to && t("ws22.mt.requests.12", { to }),
      ].filter(Boolean) as string[],
      note: t("ws22.pc.expense.2", {
        total: sar(data.sums.total),
        net: sar(data.sums.net),
        vat: sar(data.sums.vat),
      }),
    };
    const h = [
      t("ws22.mt.requests.20"),
      t("ws22.pc.expense.3"),
      t("ws22.pc.expensegrid.12"),
      t("ws22.pc.expense.4"),
      t("ws22.pc.expensegrid.16"),
      t("ws22.pc.expensegrid.17"),
      t("ws22.pc.custody.81"),
      t("ws22.mt.requests.23"),
      t("ws22.mt.requests.26"),
      t("ws22.pc.expense.5"),
      t("ws22.pc.expensegrid.19"),
      t("ws22.pc.branchoverview.10"),
    ];
    if (kind === "xlsx") exportXlsx(meta, h, rows);
    else if (kind === "pdf") await exportPdf(meta, h, rows);
    else {
      if (!rows.length) {
        toast.error(t("ws22.pc.exportbuttons.1"));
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
                {t("ws22.pc.expense.6")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox
          placeholder={t("ws22.pc.expense.7")}
          value={q}
          onChange={(v) => {
            setQ(v);
            reset();
          }}
        />
        <Field label={t("ws22.mt.requests.26")}>
          <select
            className={selectCls("w-40", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              reset();
            }}
          >
            <option value="">{t("ws22.pc.custody.23")}</option>
            <option value="pending">{t("ws22.pc.branchoverview.4")}</option>
            {Object.entries(E_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {me.schools.length > 1 && (
          <Field label={t("ws22.mt.requests.22")}>
            <select
              className={selectCls("w-36", true)}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                reset();
              }}
            >
              <option value="">{t("ws22.mt.requests.33")}</option>
              {me.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {me.categories.length > 0 && (
          <Field label={t("ws22.mt.requests.23")}>
            <select
              className={selectCls("w-36", true)}
              value={cat}
              onChange={(e) => {
                setCat(e.target.value);
                reset();
              }}
            >
              <option value="">{t("ws22.pc.expense.8")}</option>
              {me.categories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <DateRange
          from={from}
          to={to}
          setFrom={(v) => {
            setFrom(v);
            reset();
          }}
          setTo={(v) => {
            setTo(v);
            reset();
          }}
        />
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState
          title={t("ws22.pc.expense.9")}
          hint={onNew ? t("ws22.pc.expense.10") : t("ws22.pc.expense.11")}
        />
      ) : (
        <TableCard
          caption={
            <>
              <span>
                <b className="text-foreground tabular-nums">{total}</b> {t("ws22.pc.expense.12")}
              </span>
              <span>{t("ws22.pc.expense.13", { net: sar(list.data.sums.net) })}</span>
              <span>{t("ws22.pc.expense.14", { vat: sar(list.data.sums.vat) })}</span>
              <span>
                {t("ws22.pc.branchoverview.10")}{" "}
                <b className="text-foreground">{sar(list.data.sums.total)}</b>
              </span>
            </>
          }
        >
          <table className="w-full text-sm">
            <thead className={THEAD}>
              <tr>
                {[
                  t("ws22.mt.requests.20"),
                  t("ws22.mt.requests.29"),
                  t("ws22.mt.requests.22"),
                  t("ws22.pc.expensegrid.12"),
                  t("ws22.pc.expensegrid.16"),
                  t("ws22.pc.expense.15"),
                  t("ws22.pc.custody.81"),
                  t("ws22.mt.requests.26"),
                ].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
                <th className={THN}>{t("ws22.pc.expensegrid.19")}</th>
                <th className={THN}>{t("ws22.pc.branchoverview.10")}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.rows.map((e) => (
                <tr key={e.id} className={TRC} onClick={() => open(e.id)}>
                  <td className={`${TD} font-mono text-xs`}>{e.ref}</td>
                  <td className={`${TD} whitespace-nowrap`}>{day(e.purchase_date)}</td>
                  <td className={TD}>{e.school ?? "—"}</td>
                  <td className={`${TD} font-mono text-xs`}>
                    {e.custody_ref ?? t("ws22.pc.expensegrid.11")}
                  </td>
                  <td className={`${TD} font-medium`}>{e.supplier}</td>
                  <td className={TD}>{e.invoice_no ?? "—"}</td>
                  <td className={`${TD} max-w-48 truncate`}>{e.description}</td>
                  <td className={TD}>
                    <span className="flex flex-wrap gap-1">
                      <Pill tone={TONE[e.status] ?? "muted"}>{E_STATUS[e.status]}</Pill>
                      {e.dup_ref && <Pill tone="bad">{t("ws22.pc.expense.16")}</Pill>}
                    </span>
                  </td>
                  <td className={TDN}>{sar(e.vat)}</td>
                  <td className={`${TDN} font-semibold`}>{sar(e.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
      <Pager page={page} total={total} size={PAGE} setPage={setPage} />
    </div>
  );
}

type Line = {
  description: string;
  amount: string;
  taxable: boolean;
  need_line_id?: string;
  qty?: string;
};
export function ExpenseForm({
  orgId,
  me,
  custodyId,
  needId,
  initial,
  corrects,
  onDone,
  onCancel,
}: {
  needId?: string | undefined;
  orgId: string;
  me: PcMe;
  custodyId?: string | null | undefined;
  initial?: Row;
  corrects?: Row | undefined;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const custodies = useQuery({
    queryKey: ["pc-my-open", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_custody_list", {
        _org: orgId,
        _status: "open",
        _q: null,
        _school: null,
        _mine: false,
        _limit: 200,
        _offset: 0,
      });
      if (error) throw error;
      return data.rows as Row[];
    },
  });
  const ownSchools = me.schools.filter((s) => me.create_schools.includes(s.id));
  const [own, setOwn] = useState<boolean>(initial?.own_funds ?? false);
  const [custody, setCustody] = useState<string>(
    initial?.custody_id ?? corrects?.custody_id ?? custodyId ?? "",
  );
  const [school, setSchool] = useState<string>(initial?.school_id ?? ownSchools[0]?.id ?? "");
  const [ben, setBen] = useState<string>(initial?.benefit_school_id ?? "");
  const [d, setD] = useState({
    description:
      initial?.description ?? (corrects ? t("ws22.pc.expense.17", { ref: corrects.ref }) : ""),
    supplier: initial?.supplier ?? corrects?.supplier ?? "",
    supplier_id: initial?.supplier_id ?? corrects?.supplier_id ?? "",
    invoice_no: initial?.invoice_no ?? "",
    invoice_date: initial?.invoice_date ?? "",
    purchase_date: initial?.purchase_date ?? todayRiyadh(),
    category_id: initial?.category_id ?? corrects?.category_id ?? "",
    notes: initial?.notes ?? "",
    no_attachment_reason: initial?.no_attachment_reason ?? "",
  });
  const [tax, setTax] = useState<boolean>(initial?.tax_invoice ?? corrects?.tax_invoice ?? false);
  const [incl, setIncl] = useState<boolean>(
    initial?.vat_inclusive ?? corrects?.vat_inclusive ?? me.settings?.vat_inclusive ?? false,
  );
  const [lines, setLines] = useState<Line[]>(
    initial?.lines?.map((l: Row) => ({
      description: l.description,
      amount: String(l.amount),
      taxable: l.taxable,
      need_line_id: l.need_line_id ?? "",
      qty: l.qty == null ? "" : String(l.qty),
    })) ?? [{ description: "", amount: "", taxable: true }],
  );
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const [answers, setAnswers] = useState<Record<string, string>>(initial?.custom ?? {});
  const [pr, setPr] = useState<string>(initial?.purchase_request_id ?? needId ?? "");
  const needs = useMyNeeds(orgId);
  const need = needs.data?.find((n) => n.id === pr);
  const [prefilled, setPrefilled] = useState(!!initial);
  if (!prefilled && need) {
    setPrefilled(true);
    if (!own && !custody) setOwn(true);
    const rest = (need.lines as Row[]).filter((l) => Number(l.remaining) > 0);
    if (rest.length)
      setLines(
        rest.map((l) => ({
          description: l.description,
          amount: "",
          taxable: true,
          need_line_id: l.id,
          qty: String(l.remaining),
        })),
      );
  }
  const forms = usePcForms(orgId);
  const form = initial
    ? forms.data?.versions.find((v) => v.id === initial.form_id)
    : forms.data?.versions.find((v) => v.status === "published");
  const core = (form?.core ?? forms.data?.default_core ?? []) as Row[];
  const custom = (form?.fields ?? []) as Row[];
  const purchases = useQuery({
    queryKey: ["pc-purchase-open", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_request_list", {
        _org: orgId,
        _kind: "purchase",
        _status: "approved",
        _q: null,
        _custody: null,
        _limit: 100,
        _offset: 0,
      });
      if (error) throw error;
      return data.rows as Row[];
    },
  });
  const inv = useInvalidate();
  const rate = Number(initial?.vat_rate ?? me.settings?.vat_rate ?? 15);
  const sel = custodies.data?.find((c) => c.id === custody);
  const preview = useMemo(
    () => lines.map((l) => calcLine(Number(l.amount) || 0, tax && l.taxable, rate, incl)),
    [lines, tax, rate, incl],
  );
  const tot = preview.reduce(
    (a, p) => ({
      net: num(a.net + p.net),
      vat: num(a.vat + p.vat),
      total: num(a.total + p.total),
    }),
    { net: 0, vat: 0, total: 0 },
  );
  const set = (k: keyof typeof d, v: string) => setD({ ...d, [k]: v });
  // Errors sit beside their fields and the typed values stay; the server still validates and computes the saved totals.
  const [err, setErr] = useState<Record<string, string>>({});
  const clr = (k: string) =>
    setErr((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  async function save() {
    const e: Record<string, string> = {};
    if (!own && !custody) e["custody"] = tl("اختر العهدة التي يُخصم منها");
    if (!lines.some((l) => Number(l.amount) > 0)) e["lines"] = tl("أدخل مبلغ بند واحد على الأقل");
    setErr(e);
    if (Object.keys(e).length) {
      toast.error(tl("راجع الحقول المحددة بالأحمر"));
      return;
    }
    setBusy(true);
    const body = {
      ...d,
      own_funds: own,
      custody_id: own ? null : custody,
      school_id: own ? school : null,
      benefit_school_id: ben || null,
      corrects_id: corrects?.id ?? initial?.corrects_id ?? null,
      tax_invoice: tax,
      vat_inclusive: incl,
      category_id: d.category_id || null,
      custom: answers,
      purchase_request_id: pr || null,
      lines: lines.map((l) => ({
        description: l.description,
        amount: Number(l.amount),
        taxable: l.taxable,
        need_line_id: need ? l.need_line_id || null : null,
        qty: need && l.qty ? Number(l.qty) : null,
      })),
    };
    const { data, error } = await db.rpc("pc_expense_save", {
      _org: orgId,
      _id: initial?.id ?? null,
      _d: body,
      _rev: initial?.rev ?? 0,
      _key: initial ? null : key,
    });
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    toast.success(t("ws22.pc.expense.18"));
    inv();
    onDone(data as string);
  }
  const benOptions = sel
    ? me.schools.filter((s) => s.id === sel.school_id || (sel.school_ids ?? []).includes(s.id))
    : [];
  const L = (k: string, fallback: string) => {
    const c = core.find((x) => x.key === k);
    return c ? c.label + (c.required && !c.protected ? " *" : "") : fallback;
  };
  const H = (k: string) => {
    const h = core.find((x) => x.key === k)?.help;
    return h ? <p className="mt-0.5 text-xs text-muted-foreground">{h}</p> : null;
  };
  const blocks: Record<string, React.ReactNode> = {
    purchase_date: (
      <div key="purchase_date">
        <Label>{L("purchase_date", t("ws22.pc.expense.3"))}</Label>
        <Input
          type="date"
          max={todayRiyadh()}
          value={d.purchase_date}
          onChange={(e) => set("purchase_date", e.target.value)}
        />
        {H("purchase_date")}
      </div>
    ),
    supplier: (
      <div key="supplier" className="sm:col-span-2">
        <Label htmlFor="pc-supplier">{L("supplier", t("ws22.pc.expensegrid.16"))}</Label>
        <SupplierPick
          orgId={orgId}
          value={d.supplier_id}
          keep={
            d.supplier_id && !initial?.supplier_id
              ? null
              : initial?.supplier_id
                ? {
                    id: initial.supplier_id,
                    name: initial.supplier,
                    vat_no: initial.supplier_vat ?? null,
                  }
                : null
          }
          onChange={(x) => setD({ ...d, supplier_id: x?.id ?? "", supplier: x?.name ?? "" })}
        />
        {!d.supplier_id && d.supplier ? (
          <p className="mt-1 text-xs text-muted-foreground">
            {tl("المورد المسجّل سابقًا")}: {d.supplier}
          </p>
        ) : null}
        {H("supplier")}
      </div>
    ),
    description: (
      <div key="description" className="sm:col-span-2">
        <Label htmlFor="pc-desc">{L("description", t("ws22.pc.custody.81"))}</Label>
        <Input
          id="pc-desc"
          value={d.description}
          onChange={(e) => set("description", e.target.value)}
        />
        {H("description")}
      </div>
    ),
    tax: (
      <div key="tax" className="sm:col-span-2 space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={tax} onChange={(e) => setTax(e.target.checked)} />{" "}
          {L("tax", t("ws22.pc.expense.19"))} {t("ws22.pc.expense.20")} {rate}%)
        </label>
        {H("tax")}
        {tax && (
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1">
              <input type="radio" checked={!incl} onChange={() => setIncl(false)} />{" "}
              {t("ws22.pc.expense.21")}
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" checked={incl} onChange={() => setIncl(true)} />{" "}
              {t("ws22.pc.expense.22")}
            </label>
          </div>
        )}
        {tax && <p className="text-xs text-muted-foreground">{t("ws22.pc.expense.23")}</p>}
      </div>
    ),
    invoice_no: (
      <div key="invoice_no">
        <Label htmlFor="pc-inv">
          {tax
            ? L("invoice_no", t("ws22.pc.expensegrid.17")) + (tax ? t("ws22.pc.custody.62") : "")
            : t("ws22.pc.expense.24", {
                p: L("invoice_no", t("ws22.pc.expensegrid.17")),
              })}
        </Label>
        <Input
          id="pc-inv"
          value={d.invoice_no}
          onChange={(e) => set("invoice_no", e.target.value)}
        />
        {H("invoice_no")}
      </div>
    ),
    invoice_date: (
      <div key="invoice_date">
        <Label>{L("invoice_date", t("ws22.pc.expense.25"))}</Label>
        <Input
          type="date"
          max={todayRiyadh()}
          value={d.invoice_date}
          onChange={(e) => set("invoice_date", e.target.value)}
        />
        {H("invoice_date")}
      </div>
    ),
    category:
      me.categories.length > 0 ? (
        <div key="category">
          <Label>{L("category", t("ws22.mt.requests.23"))}</Label>
          <select
            className={selectCls()}
            value={d.category_id}
            onChange={(e) => set("category_id", e.target.value)}
          >
            <option value="">{t("ws22.pc.expense.26")}</option>
            {me.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {H("category")}
        </div>
      ) : null,
    benefit_school:
      !own && benOptions.length > 1 ? (
        <div key="benefit_school">
          <Label>{L("benefit_school", t("ws22.pc.expense.27"))}</Label>
          <select className={selectCls()} value={ben} onChange={(e) => setBen(e.target.value)}>
            <option value="">{t("ws22.pc.expense.28")}</option>
            {benOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {H("benefit_school")}
        </div>
      ) : null,
    notes: (
      <div key="notes" className="sm:col-span-2">
        <Label>
          {L("notes", t("ws22.mt.requests.222"))}
          {corrects ? t("ws22.pc.expense.29") : ""}
        </Label>
        <Textarea rows={2} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
        {H("notes")}
      </div>
    ),
    lines: (
      <div key="lines" className="space-y-2 sm:col-span-2">
        <Label>{L("lines", t("ws22.pc.expense.30"))}</Label>
        {H("lines")}
        {lines.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
            <Input
              className="min-w-40 flex-1"
              placeholder={t("ws22.pc.expense.31")}
              value={l.description}
              onChange={(e) =>
                setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))
              }
            />
            {need && (
              <select
                aria-label={t("ws22.pc.expense.32", { p: i + 1 })}
                className={selectCls("w-full sm:w-48")}
                value={l.need_line_id ?? ""}
                onChange={(e) =>
                  setLines(
                    lines.map((x, j) => (j === i ? { ...x, need_line_id: e.target.value } : x)),
                  )
                }
              >
                <option value="">{t("ws22.pc.expense.33")}</option>
                {(need.lines as Row[]).map((n) => (
                  <option key={n.id} value={n.id}>
                    {t("ws22.pc.expense.34", {
                      description: n.description,
                      remaining: Number(n.remaining),
                    })}
                  </option>
                ))}
              </select>
            )}
            {need && l.need_line_id && (
              <Input
                aria-label={t("ws22.pc.expense.35", { p: i + 1 })}
                className="w-20"
                inputMode="decimal"
                placeholder={t("ws22.pc.expense.36")}
                value={l.qty ?? ""}
                onChange={(e) =>
                  setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))
                }
              />
            )}
            <Input
              className="w-28 text-end"
              dir="ltr"
              inputMode="decimal"
              aria-label={`${t("ws22.pc.archive.3")} ${i + 1}`}
              placeholder={t("ws22.pc.archive.3")}
              value={l.amount}
              onChange={(e) => {
                setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)));
                clr("lines");
              }}
            />
            {tax && (
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={l.taxable}
                  onChange={(e) =>
                    setLines(
                      lines.map((x, j) => (j === i ? { ...x, taxable: e.target.checked } : x)),
                    )
                  }
                />{" "}
                {t("ws22.pc.expense.37")}
              </label>
            )}
            <span className="w-40 text-xs tabular-nums text-muted-foreground">
              {tax ? t("ws22.pc.expense.38", { vat: sar(preview[i]!.vat) }) : ""}
              {sar(preview[i]!.total)}
            </span>
            {lines.length > 1 && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("ws22.mt.needpanel.19")}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        ))}
        {lines.length < 50 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setLines([...lines, { description: "", amount: "", taxable: true }])}
          >
            <Plus className="size-4" />
            {t("ws22.mt.needpanel.20")}
          </Button>
        )}
        {err["lines"] && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {err["lines"]}
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-3" data-testid="expense-totals" aria-live="polite">
          <div className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{tl("المبلغ قبل الضريبة")}</div>
            <div className="mt-1 font-bold tabular-nums">{sar(tot.net)}</div>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{tl("ضريبة القيمة المضافة")}</div>
            <div className="mt-1 font-bold tabular-nums">{sar(tot.vat)}</div>
          </div>
          <div className="rounded-xl border border-primary/40 bg-primary/5 p-3">
            <div className="text-xs text-muted-foreground">{tl("الإجمالي")}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-primary">{sar(tot.total)}</div>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("ws22.pc.expense.40")}</p>
        {corrects && <p className="text-xs text-muted-foreground">{t("ws22.pc.expense.41")}</p>}
      </div>
    ),
  };
  const threshold = me.settings?.purchase_request_above;
  /** Visible core fields of one group, in the order the published form gives them. */
  const group = (keys: string[]) =>
    core
      .filter((c) => !c.hidden && keys.includes(c.key))
      .map((c) => blocks[c.key] ?? null)
      .filter(Boolean);
  return (
    <FormCard
      wide
      title={
        initial
          ? t("ws22.pc.custody.42", { ref: initial.ref })
          : corrects
            ? t("ws22.pc.expense.42", { ref: corrects.ref })
            : t("ws22.pc.expense.43")
      }
      subtitle={form ? t("ws22.pc.expense.44", { version: form.version }) : undefined}
    >
      <FormSection title={tl("مصدر الصرف")}>
        {!corrects && !initial?.corrects_id && (
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm sm:col-span-2">
            <label className="flex min-h-8 items-center gap-1.5">
              <input type="radio" checked={!own} onChange={() => setOwn(false)} />{" "}
              {t("ws22.pc.expensegrid.10")}
            </label>
            <label className="flex min-h-8 items-center gap-1.5">
              <input
                type="radio"
                checked={own}
                onChange={() => {
                  setOwn(true);
                  clr("custody");
                }}
              />{" "}
              {t("ws22.pc.expense.45")}
            </label>
          </div>
        )}
        {!own ? (
          <FField
            className="sm:col-span-2"
            label={t("ws22.pc.expensegrid.12")}
            required
            error={err["custody"]}
            hint={sel ? t("ws22.pc.expense.46", { available: sar(sel.bal.available) }) : undefined}
          >
            <select
              className={selectCls()}
              value={custody}
              disabled={!!corrects || !!initial}
              onChange={(e) => {
                setCustody(e.target.value);
                clr("custody");
              }}
            >
              <option value="">{t("ws22.pc.expensegrid.13")}</option>
              {(custodies.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {t("ws22.pc.expensegrid.14", {
                    ref: c.ref,
                    holder: c.holder,
                    available: sar(c.bal.available),
                  })}
                </option>
              ))}
            </select>
          </FField>
        ) : (
          <FField label={t("ws22.mt.requests.22")} required>
            <select
              className={selectCls()}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              {ownSchools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </FField>
        )}
        {!corrects && (needs.data?.length ?? 0) > 0 && (
          <FField
            className="sm:col-span-2"
            label={t("ws22.pc.expense.49")}
            hint={need ? t("ws22.pc.expense.50") : undefined}
          >
            <select
              className={selectCls()}
              value={need ? pr : ""}
              onChange={(e) => {
                setPr(e.target.value);
                setPrefilled(false);
              }}
            >
              <option value="">{t("ws22.pc.expense.26")}</option>
              {(needs.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.ref} · {r.purpose} · {r.school}
                </option>
              ))}
            </select>
          </FField>
        )}
        {!corrects && !need && (purchases.data?.length ?? 0) > 0 && (
          <FField
            className="sm:col-span-2"
            label={
              <>
                {t("ws22.pc.expense.51")}
                {threshold
                  ? t("ws22.pc.expense.52", { threshold: sar(threshold) })
                  : t("ws22.pc.expense.53")}
              </>
            }
          >
            <select
              className={selectCls()}
              value={need ? "" : pr}
              onChange={(e) => setPr(e.target.value)}
            >
              <option value="">{t("ws22.pc.expense.26")}</option>
              {(purchases.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.ref} · {r.purpose} · {sar(r.amount)}
                </option>
              ))}
            </select>
          </FField>
        )}
        {!corrects && threshold && !purchases.data?.length && (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {t("ws22.pc.expense.54", { threshold: sar(threshold) })}
          </p>
        )}
      </FormSection>
      {/* the form builder still decides which fields show and their labels; here they are only grouped by purpose */}
      {group(["supplier", "invoice_no", "invoice_date", "purchase_date", "tax"]).length > 0 && (
        <FormSection
          title={tl("المورد والفاتورة")}
          desc={tl("الرقم الضريبي يظهر تلقائيًا بجوار المورد المختار")}
        >
          {group(["supplier", "invoice_no", "invoice_date", "purchase_date", "tax"])}
        </FormSection>
      )}
      {group(["lines"]).length > 0 && (
        <FormSection title={tl("البنود والمبالغ")}>{group(["lines"])}</FormSection>
      )}
      <FormSection title={tl("تفاصيل ومرفقات")}>
        {group(["description", "category", "benefit_school", "notes"])}
        {custom.map((f) => (
          <div
            key={f.key}
            className={f.type === "longtext" || f.type === "multichoice" ? "sm:col-span-2" : ""}
          >
            <Label>
              {f.label}
              {f.required ? " *" : ""}
            </Label>
            {f.type === "file" ? (
              initial?.files?.length ? (
                <select
                  className={selectCls()}
                  value={answers[f.key] ?? ""}
                  onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })}
                >
                  <option value="">{t("ws22.pc.expense.47")}</option>
                  {(initial.files as Row[]).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-muted-foreground">{t("ws22.pc.expense.48")}</p>
              )
            ) : (
              <CustomFieldInput
                f={f}
                value={answers[f.key] ?? ""}
                onChange={(v) => setAnswers({ ...answers, [f.key]: v })}
              />
            )}
            {f.help && <p className="mt-0.5 text-xs text-muted-foreground">{f.help}</p>}
          </div>
        ))}
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
          {t("ws22.pc.expense.55")}
        </p>
      </FormSection>
      <FormActions>
        <Button disabled={busy} onClick={() => void save()}>
          {t("ws22.mt.requests.223")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}

function RefundBox({ e, onChange }: { e: Row; onChange: () => void }) {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <div>
        <Label>{t("ws22.pc.expense.56")}</Label>
        <Input
          className="w-28"
          inputMode="decimal"
          value={amount}
          onChange={(x) => setAmount(x.target.value)}
        />
      </div>
      <div className="flex-1">
        <Label>{t("ws22.pc.expense.57")}</Label>
        <Input
          value={reason}
          onChange={(x) => setReason(x.target.value)}
          placeholder={t("ws22.pc.expense.58")}
        />
      </div>
      <Button
        size="sm"
        onClick={async () => {
          if (
            await run(
              db.rpc("pc_refund_create", {
                _expense: e.id,
                _amount: Number(amount),
                _reason: reason,
                _key: key,
              }),
              t("ws22.pc.expense.60"),
            )
          ) {
            setAmount("");
            setReason("");
            setKey(crypto.randomUUID());
            onChange();
          }
        }}
      >
        {t("ws22.pc.expense.59")}
      </Button>
    </div>
  );
}

export function ExpenseDetail({
  id,
  me,
  back,
  openCustody,
  openExpense,
}: {
  id: string;
  me: PcMe;
  back: () => void;
  openCustody: (id: string) => void;
  openExpense: (id: string) => void;
}) {
  const t = useT();
  const q = useQuery({
    queryKey: ["pc-expense", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_expense_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const [mode, setMode] = useState<"" | "edit" | "correct" | "refund">("");
  const inv = useInvalidate();
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const e = q.data!;
  if (mode === "edit")
    return (
      <ExpenseForm
        orgId={e.org_id}
        me={me}
        initial={e}
        onDone={() => {
          setMode("");
          inv();
        }}
        onCancel={() => setMode("")}
      />
    );
  if (mode === "correct")
    return (
      <ExpenseForm
        orgId={e.org_id}
        me={me}
        corrects={e}
        onDone={(nid) => {
          setMode("");
          openExpense(nid);
        }}
        onCancel={() => setMode("")}
      />
    );
  const act = async (action: string, msg: string, reasonPrompt?: string) => {
    let reason: string | null = null;
    if (reasonPrompt) {
      reason = await askText(reasonPrompt, { required: true });
      if (!reason) return;
    }
    if (
      await run(
        db.rpc("pc_expense_action", {
          _id: e.id,
          _action: action,
          _rev: e.rev,
          _reason: reason,
        }),
        msg,
      )
    )
      inv();
  };
  async function approve() {
    if (await ask(t("ws22.pc.expense.61", { total: sar(e.total) })))
      await act("approve", t("ws22.pc.expense.62"));
  }
  return (
    <div className="space-y-4">
      <BackLink onClick={back} label={t("ws22.pc.expense.63")} />
      <DetailHeader
        refText={
          <>
            {e.ref}
            {e.corrects_id ? t("ws22.pc.expense.64") : ""}
          </>
        }
        title={e.description}
        status={<Pill tone={TONE[e.status] ?? "muted"}>{E_STATUS[e.status]}</Pill>}
        facts={[
          [t("ws22.pc.expensegrid.16"), e.supplier],
          [
            t("ws22.pc.expensegrid.17"),
            e.invoice_no ? (
              <span key="inv">
                <bdi dir="ltr">{e.invoice_no}</bdi>
                {e.invoice_date ? (
                  <>
                    {" "}
                    · <bdi>{day(e.invoice_date)}</bdi>
                  </>
                ) : null}
              </span>
            ) : (
              "—"
            ),
          ],
          [t("ws22.pc.expense.3"), day(e.purchase_date)],
          [
            t("ws22.pc.branchoverview.10"),
            <b key="t" className="tabular-nums">
              {sar(e.total)}
            </b>,
          ],
          [
            t("ws22.pc.expensegrid.12"),
            e.custody_id ? (
              <button key="c" className="text-primary" onClick={() => openCustody(e.custody_id)}>
                {e.custody_ref} ({e.holder})
              </button>
            ) : (
              t("ws22.pc.expensegrid.11")
            ),
          ],
          [t("ws22.pc.expense.4"), e.creator],
          [t("ws22.pc.expense.27"), e.benefit_school],
          ...(e.category
            ? [[t("ws22.mt.requests.23"), e.category] as [string, React.ReactNode]]
            : []),
        ]}
        actions={
          <>
            {e.can.edit && (
              <>
                <Button size="sm" variant="outline" onClick={() => setMode("edit")}>
                  {t("ws22.mt.requests.198")}
                </Button>
                <Button size="sm" onClick={() => void act("submit", t("ws22.pc.expense.66"))}>
                  {t("ws22.pc.expense.65")}
                </Button>
              </>
            )}
            {e.can.review && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void act("review", t("ws22.pc.expense.68"))}
              >
                {t("ws22.pc.expense.67")}
              </Button>
            )}
            {e.can.decide && (
              <Button size="sm" onClick={() => void approve()}>
                {t("ws22.pc.custody.89")}
              </Button>
            )}
            {e.can.return && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void act("return", t("ws22.mt.requests.131"), t("ws22.pc.expense.69"))
                }
              >
                {t("ws22.mt.shared.32")}
              </Button>
            )}
            {e.can.decide && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => void act("reject", t("ws22.pc.expense.70"), t("ws22.pc.expense.71"))}
              >
                {t("ws22.pc.custody.91")}
              </Button>
            )}
            {e.can.edit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void act("cancel", t("ws22.pc.expense.72"), t("ws22.pc.expense.73"))}
              >
                {t("ws22.mt.needpanel.23")}
              </Button>
            )}
            {e.can.correct && (
              <Button size="sm" variant="outline" onClick={() => setMode("correct")}>
                {t("ws22.pc.expense.74")}
              </Button>
            )}
            {e.can.refund && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode(mode === "refund" ? "" : "refund")}
              >
                {t("ws22.pc.expense.75")}
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-1 text-sm empty:hidden">
          {e.corrects_id && (
            <p>
              <button className="text-primary" onClick={() => openExpense(e.corrects_id)}>
                {t("ws22.pc.expense.76")}
              </button>
            </p>
          )}
          {e.notes && <p>{t("ws22.pc.expense.77", { notes: e.notes })}</p>}
          <CustomValues e={e} />
          {e.no_attachment_reason && (
            <p className="text-muted-foreground">
              {t("ws22.pc.expense.78", {
                no_attachment_reason: e.no_attachment_reason,
              })}
            </p>
          )}
          {e.decision_reason && (
            <p className="text-muted-foreground">
              {t("ws22.pc.expense.79", { decision_reason: e.decision_reason })}
            </p>
          )}
          {e.dup_ref && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive">
              {t("ws22.pc.expense.80", { dup_ref: e.dup_ref })}
            </p>
          )}
        </div>
      </DetailHeader>
      {mode === "refund" && (
        <RefundBox
          e={e}
          onChange={() => {
            setMode("");
            inv();
          }}
        />
      )}
      <Panel title={t("ws22.pc.expense.81")} count={(e.lines as Row[]).length} flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={THEAD}>
              <tr>
                {["#", t("ws22.pc.expense.82"), t("ws22.pc.expense.37")].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
                {[
                  t("ws22.pc.expense.5"),
                  t("ws22.pc.expensegrid.19"),
                  t("ws22.pc.branchoverview.10"),
                ].map((h) => (
                  <th key={h} className={THN}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(e.lines as Row[]).map((l) => (
                <tr key={l.id} className={TR}>
                  <td className={TD}>{l.ord}</td>
                  <td className={TD}>{l.description}</td>
                  <td className={TD}>
                    {l.taxable && e.tax_invoice ? t("ws22.pc.expense.83") : t("ws22.pc.expense.84")}
                  </td>
                  <td className={TDN}>{sar(l.net)}</td>
                  <td className={TDN}>{sar(l.vat)}</td>
                  <td className={TDN}>{sar(l.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className={TFOOT}>
              <tr>
                <td className={TD} colSpan={3}>
                  {t("ws22.pc.branchoverview.10")}
                  {e.tax_invoice
                    ? t("ws22.pc.expense.87", {
                        vat_rate: Number(e.vat_rate),
                        vat_inclusive: e.vat_inclusive
                          ? t("ws22.pc.expense.85")
                          : t("ws22.pc.expense.86"),
                      })
                    : ""}
                </td>
                <td className={TDN}>{sar(e.net)}</td>
                <td className={TDN}>{sar(e.vat)}</td>
                <td className={TDN}>{sar(e.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
      <Panel title={t("ws22.pc.expense.88")} count={(e.files as Row[]).length}>
        <div className="space-y-2">
          <FileList
            files={files(e.files)}
            onRemove={
              e.can.edit
                ? async (f) => {
                    if (
                      await run(
                        db.rpc("pc_file_remove", { _file: f["id"] }),
                        t("ws22.mt.requests.170"),
                      )
                    )
                      inv();
                  }
                : undefined
            }
          />
          {!e.files.length && (
            <p className="text-sm text-muted-foreground">{t("ws22.mt.requests.171")}</p>
          )}
          {e.can.edit && (
            <Uploader
              label={t("ws22.pc.expense.89")}
              create={async (f) => {
                const { data, error } = await db.rpc("create_pc_file", {
                  _entity: "expense",
                  _id: e.id,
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
      {e.corrections.length > 0 && (
        <Panel title={t("ws22.pc.expense.90")} count={e.corrections.length}>
          <div className="space-y-1">
            {(e.corrections as Row[]).map((x) => (
              <button
                key={x.id}
                className="block text-sm text-primary"
                onClick={() => openExpense(x.id)}
              >
                {x.ref} · {sar(x.total)} · {E_STATUS[x.status]}
              </button>
            ))}
          </div>
        </Panel>
      )}
      {e.refunds.length > 0 && (
        <Panel title={t("ws22.pc.custody.4")} count={e.refunds.length}>
          <div className="space-y-2">
            {(e.refunds as Row[]).map((r) => (
              <div key={r.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="tabular-nums">{sar(r.amount)}</b>
                  <span>{r.reason}</span>
                  <span className="text-muted-foreground">
                    — {r.by} · {fmt(r.at)}
                  </span>
                  <Pill
                    tone={
                      r.status === "collected" ? "ok" : r.status === "rejected" ? "bad" : "warn"
                    }
                  >
                    {r.status === "collected"
                      ? t("ws22.pc.expense.91")
                      : r.status === "rejected"
                        ? t("ws22.pc.custody.110")
                        : t("ws22.pc.expense.92")}
                  </Pill>
                </div>
                <FileList files={files(r.files)} />
                {r.status === "pending" && (r.created_by === me.me || r.can_decide) && (
                  <Uploader
                    label={t("ws22.pc.expense.93")}
                    create={async (f) => {
                      const { data, error } = await db.rpc("create_pc_file", {
                        _entity: "refund",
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
                {r.can_decide && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={async () => {
                        if (
                          await run(
                            db.rpc("pc_refund_decide", {
                              _id: r.id,
                              _collect: true,
                              _reason: null,
                            }),
                            t("ws22.pc.expense.95"),
                          )
                        )
                          inv();
                      }}
                    >
                      {t("ws22.pc.expense.94")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const why = await askText(t("ws22.pc.expense.71"), {
                          required: true,
                        });
                        if (
                          why &&
                          (await run(
                            db.rpc("pc_refund_decide", {
                              _id: r.id,
                              _collect: false,
                              _reason: why,
                            }),
                            t("ws22.pc.expense.70"),
                          ))
                        )
                          inv();
                      }}
                    >
                      {t("ws22.pc.custody.91")}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}
      <LogList log={e.log} />
    </div>
  );
}

function CustomValues({ e }: { e: Row }) {
  const t = useT();
  const forms = usePcForms(e.org_id);
  const f = forms.data?.versions.find((v) => v.id === e.form_id);
  if (!f) return null;
  const vals = (f.fields as Row[]).filter((x) => e.custom?.[x.key]);
  return (
    <div className="text-sm">
      <span className="text-xs text-muted-foreground">
        {t("ws22.pc.expense.96", { version: f.version })}
      </span>
      {vals.map((x) => (
        <p key={x.key}>
          {x.label}:{" "}
          {x.type === "file"
            ? ((e.files as Row[]).find((y) => y.id === e.custom[x.key])?.name ??
              t("ws22.pc.expense.97"))
            : e.custom[x.key]}
        </p>
      ))}
      {e.purchase_request_id && (
        <p className="text-xs text-muted-foreground">{t("ws22.pc.expense.98")}</p>
      )}
    </div>
  );
}
