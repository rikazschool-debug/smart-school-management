import { CustomFieldInput } from "@/components/procurement/custom-field";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import {
  calcLine,
  num,
  sar,
  todayRiyadh,
  usePcForms,
  type PcMe,
  type Row,
} from "@/components/procurement/shared";
import { useInvalidate } from "@/components/procurement/custody";
import { tl, useT } from "@/i18n";
import { useSuppliers } from "@/components/procurement/suppliers";
import { FField, FormActions, FormSection } from "@/components/procurement/ui";
import { useIsMobile } from "@/hooks/use-mobile";

type G = {
  k: string;
  date: string;
  supplier: string;
  supplier_id: string;
  invoice_no: string;
  description: string;
  category_id: string;
  amount: string;
  tax: boolean;
  notes: string;
  custom: Record<string, string>;
  err?: string | undefined;
  id?: string | undefined;
};
const blank = (): G => ({
  k: crypto.randomUUID(),
  date: todayRiyadh(),
  supplier: "",
  supplier_id: "",
  invoice_no: "",
  description: "",
  category_id: "",
  amount: "",
  tax: true,
  notes: "",
  custom: {},
});

/** Spreadsheet-style entry: one row per invoice, saved together. Each row goes through the same pc_expense_save RPC (server checks, VAT, form version). */

/** Spreadsheet-style entry: one row per invoice, saved together. Each row goes through the same pc_expense_save RPC (server checks, VAT, form version). */
export function ExpenseGrid({
  orgId,
  me,
  onDone,
  onCancel,
}: {
  orgId: string;
  me: PcMe;
  onDone?: () => void;
  onCancel?: () => void;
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
  const forms = usePcForms(orgId);
  const form = forms.data?.versions.find((v) => v.status === "published");
  const core = (form?.core ?? forms.data?.default_core ?? []) as Row[];
  const shown = (k: string) => {
    const c = core.find((x) => x.key === k);
    return !c || !c.hidden;
  };
  const label = (k: string, f: string) => core.find((x) => x.key === k)?.label || f;
  const custom = (form?.fields ?? []) as Row[];
  const ownSchools = me.schools.filter((s) => me.create_schools.includes(s.id));
  const [own, setOwn] = useState(false);
  const [custody, setCustody] = useState("");
  const [school, setSchool] = useState(ownSchools[0]?.id ?? "");
  const [incl, setIncl] = useState(true);
  const [rows, setRows] = useState<G[]>(() => Array.from({ length: 10 }, blank));
  const [busy, setBusy] = useState(false);
  const [srcErr, setSrcErr] = useState("");
  const mobile = useIsMobile();
  const inv = useInvalidate();
  const sups = useSuppliers(orgId, false);
  const rate = Number(me.settings?.vat_rate ?? 15);
  const upd = (i: number, p: Partial<G>) =>
    setRows(rows.map((r, j) => (j === i ? (r.id ? r : { ...r, ...p, err: undefined }) : r)));
  const calc = useMemo(
    () => rows.map((r) => calcLine(Number(r.amount) || 0, r.tax, rate, incl)),
    [rows, rate, incl],
  );
  const tot = calc.reduce(
    (a, p) => ({
      net: num(a.net + p.net),
      vat: num(a.vat + p.vat),
      total: num(a.total + p.total),
    }),
    { net: 0, vat: 0, total: 0 },
  );
  const sel = custodies.data?.find((c) => c.id === custody);
  const filled = rows.filter((r) => r.supplier || r.description || r.amount);

  async function saveRows(): Promise<G[] | null> {
    if (!own && !custody) {
      setSrcErr(t("ws22.pc.expensegrid.1"));
      toast.error(t("ws22.pc.expensegrid.1"));
      return null;
    }
    if (!filled.length) {
      toast.error(t("ws22.pc.expensegrid.2"));
      return null;
    }
    let ok = 0,
      bad = 0;
    const out: G[] = [];
    for (const r of rows) {
      if (r.id || !(r.supplier || r.description || r.amount)) {
        out.push(r);
        continue;
      }
      const body = {
        purchase_date: r.date,
        supplier: r.supplier,
        supplier_id: r.supplier_id || null,
        invoice_no: r.invoice_no,
        invoice_date: r.date,
        description: r.description,
        notes: r.notes,
        own_funds: own,
        custody_id: own ? null : custody,
        school_id: own ? school : null,
        benefit_school_id: null,
        corrects_id: null,
        purchase_request_id: null,
        tax_invoice: r.tax,
        vat_inclusive: incl,
        category_id: r.category_id || null,
        custom: r.custom,
        lines: [
          {
            description: r.description,
            amount: Number(r.amount),
            taxable: r.tax,
            need_line_id: null,
            qty: null,
          },
        ],
      };
      const { data, error } = await db.rpc("pc_expense_save", {
        _org: orgId,
        _id: null,
        _d: body,
        _rev: 0,
        _key: r.k,
      });
      const id = typeof data === "string" ? data : (data as Row | null)?.id;
      if (error || !id) {
        bad++;
        out.push({
          ...r,
          err: error ? arabicError(error) : t("ws22.pc.expensegrid.3"),
        });
      } else {
        ok++;
        out.push({ ...r, id, err: undefined });
      }
    }
    setRows(out);
    inv();
    if (ok) toast.success(t("ws22.pc.expensegrid.4", { ok }));
    if (bad) toast.error(t("ws22.pc.expensegrid.5", { bad }));
    return bad ? null : out;
  }
  async function saveAll() {
    setBusy(true);
    await saveRows();
    setBusy(false);
  }
  async function finish() {
    setBusy(true);
    const saved = await saveRows();
    if (!saved) {
      setBusy(false);
      return;
    }
    let sent = 0;
    const errs: string[] = [];
    for (const r of saved.filter((x) => x.id)) {
      const { data: e } = await db.rpc("pc_expense_get", { _id: r.id! });
      const rev = (e as Row | null)?.rev ?? 0;
      const { error } = await db.rpc("pc_expense_action", {
        _id: r.id!,
        _action: "submit",
        _rev: rev,
        _reason: null,
      });
      if (error) errs.push(arabicError(error));
      else sent++;
    }
    setBusy(false);
    inv();
    if (sent) toast.success(t("ws22.pc.expensegrid.6", { sent }));
    if (errs.length) {
      toast.error(errs[0]!);
      return;
    }
    setRows(Array.from({ length: 10 }, blank));
    onDone?.();
  }

  const cell = "h-9 rounded-none border-0 bg-transparent px-2 shadow-none focus-visible:ring-1";
  const th =
    "whitespace-nowrap border-b border-s px-2 py-2 text-start text-xs font-medium text-muted-foreground";
  const td = "border-b border-s p-0";
  const vatOf = (r: G) => sups.data?.find((x) => x.id === r.supplier_id)?.vat_no ?? "";
  const cats = shown("category") && me.categories.length > 0;
  // One set of controls per invoice row, laid out as a table on wide screens and as a card on phones (same state, same save).
  const ctl = (r: G, i: number, m: boolean) => {
    const inp = m ? "" : cell;
    const pick = m ? selectCls() : "h-9 w-full min-w-40 bg-transparent px-2 text-sm";
    return {
      date: (
        <Input
          type="date"
          max={todayRiyadh()}
          className={inp}
          value={r.date}
          onChange={(e) => upd(i, { date: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.20", { p: i + 1 })}
        />
      ),
      supplier: (
        <select
          className={pick}
          value={r.supplier_id}
          onChange={(e) => {
            const x = sups.data?.find((y) => y.id === e.target.value);
            upd(i, { supplier_id: x?.id ?? "", supplier: x?.name ?? "" });
          }}
          aria-label={t("ws22.pc.expensegrid.21", { p: i + 1 })}
        >
          <option value="">{tl("— اختر المورد —")}</option>
          {(sups.data ?? []).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      ),
      // filled from the supplier registry as soon as a supplier is chosen; never typed here
      vat: (
        <Input
          readOnly
          tabIndex={-1}
          dir="ltr"
          className={(m ? "" : cell + " min-w-36 ") + " bg-muted/40 text-end font-mono text-xs"}
          value={vatOf(r)}
          placeholder={r.supplier_id ? tl("غير مسجّل") : "—"}
          aria-label={`${tl("الرقم الضريبي")} ${i + 1}`}
        />
      ),
      invoice: (
        <Input
          className={inp}
          value={r.invoice_no}
          onChange={(e) => upd(i, { invoice_no: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.22", { p: i + 1 })}
        />
      ),
      desc: (
        <Input
          className={inp}
          value={r.description}
          onChange={(e) => upd(i, { description: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.23", { p: i + 1 })}
        />
      ),
      cat: (
        <select
          className={m ? selectCls() : "h-9 w-full bg-transparent px-2 text-sm"}
          value={r.category_id}
          onChange={(e) => upd(i, { category_id: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.24", { p: i + 1 })}
        >
          <option value="">—</option>
          {me.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      ),
      amount: (
        <Input
          className={(m ? "" : `${cell} w-28 `) + " text-end tabular-nums"}
          dir="ltr"
          inputMode="decimal"
          placeholder="0.00"
          value={r.amount}
          onChange={(e) => upd(i, { amount: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.25", { p: i + 1 })}
        />
      ),
      tax: (
        <input
          type="checkbox"
          checked={r.tax}
          onChange={(e) => upd(i, { tax: e.target.checked })}
          aria-label={t("ws22.pc.expensegrid.26", { p: i + 1 })}
        />
      ),
      notes: (
        <Input
          className={inp}
          value={r.notes}
          onChange={(e) => upd(i, { notes: e.target.value })}
          aria-label={t("ws22.pc.expensegrid.27", { p: i + 1 })}
        />
      ),
      del:
        rows.length > 1 ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("ws22.pc.expensegrid.28", { p: i + 1 })}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}
          >
            <Trash2 className="size-4" />
          </Button>
        ) : null,
    };
  };
  // phones: filled rows plus the next empty one, so the page is not ten empty cards long
  const lastFilled = rows.reduce(
    (a, r, i) => (r.supplier || r.description || r.amount ? i : a),
    -1,
  );
  return (
    <div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <h2 className="text-lg font-bold">{t("ws22.pc.expensegrid.7")}</h2>
        {form && (
          <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">
            {t("ws22.pc.expensegrid.8", { version: form.version })}
          </span>
        )}
      </div>
      <FormSection title={tl("مصدر الصرف")} desc={tl("الحقول المعلّمة بنجمة مطلوبة")}>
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
                setSrcErr("");
              }}
            />{" "}
            {t("ws22.pc.expensegrid.11")}
          </label>
        </div>
        {!own ? (
          <FField
            label={t("ws22.pc.expensegrid.12")}
            required
            error={srcErr || undefined}
            hint={
              sel
                ? t("ws22.pc.expensegrid.32", {
                    available: sar(sel.bal.available),
                  })
                : undefined
            }
          >
            <select
              className={selectCls()}
              value={custody}
              onChange={(e) => {
                setCustody(e.target.value);
                setSrcErr("");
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
              {ownSchools.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </FField>
        )}
        <label className="flex min-h-10 items-center gap-1.5 self-end text-sm">
          <input type="checkbox" checked={incl} onChange={(e) => setIncl(e.target.checked)} />{" "}
          {t("ws22.pc.expensegrid.15")}
          {rate}%)
        </label>
      </FormSection>
      <FormSection
        title={tl("المورد والفاتورة")}
        cols={1}
        desc={tl("الرقم الضريبي يظهر تلقائيًا بجوار المورد المختار")}
        aside={
          <span className="rounded-full bg-background px-2 py-0.5 tabular-nums text-muted-foreground">
            {filled.length} {tl("فاتورة")}
          </span>
        }
      >
        {mobile ? (
          <div className="space-y-3" data-testid="grid-cards">
            {rows.slice(0, Math.max(1, lastFilled + 2)).map((r, i) => {
              const c = ctl(r, i, true);
              return (
                <fieldset
                  key={r.k}
                  className={
                    "min-w-0 rounded-xl border p-3 " +
                    (r.err
                      ? "border-destructive bg-destructive/5"
                      : r.id
                        ? "border-primary/40 bg-primary/5"
                        : "bg-card")
                  }
                >
                  <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                    {tl("فاتورة")} {i + 1}
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                      {sar(calc[i]!.total)}
                    </span>
                  </legend>
                  <div className="grid grid-cols-2 gap-3">
                    <FField
                      className="col-span-2"
                      label={label("supplier", t("ws22.pc.expensegrid.16"))}
                    >
                      {c.supplier}
                    </FField>
                    <FField className="col-span-2" label={tl("الرقم الضريبي")}>
                      {c.vat}
                    </FField>
                    {shown("invoice_no") && (
                      <FField label={label("invoice_no", t("ws22.pc.expensegrid.17"))}>
                        {c.invoice}
                      </FField>
                    )}
                    {shown("purchase_date") && (
                      <FField label={label("purchase_date", t("ws22.mt.requests.29"))}>
                        {c.date}
                      </FField>
                    )}
                    <FField
                      className="col-span-2"
                      label={label("description", t("ws22.pc.custody.81"))}
                    >
                      {c.desc}
                    </FField>
                    {cats && (
                      <FField
                        className="col-span-2"
                        label={label("category", t("ws22.mt.requests.23"))}
                      >
                        {c.cat}
                      </FField>
                    )}
                    <FField label={t("ws22.pc.archive.3")}>{c.amount}</FField>
                    <label className="flex min-h-10 items-center gap-1.5 self-end text-sm">
                      {c.tax} {t("ws22.pc.expensegrid.18")}
                    </label>
                    {custom.map((f) => (
                      <FField
                        group
                        key={f.key}
                        className="col-span-2"
                        label={f.label}
                        required={!!f.required}
                      >
                        <CustomFieldInput
                          compact
                          f={f}
                          label={`${f.label} ${i + 1}`}
                          value={r.custom[f.key] ?? ""}
                          onChange={(v) => upd(i, { custom: { ...r.custom, [f.key]: v } })}
                        />
                      </FField>
                    ))}
                    {shown("notes") && (
                      <FField
                        className="col-span-2"
                        label={label("notes", t("ws22.mt.requests.222"))}
                      >
                        {c.notes}
                      </FField>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {t("ws22.pc.expensegrid.19")}:{" "}
                      <b className="tabular-nums">{sar(calc[i]!.vat)}</b>
                    </span>
                    {r.err && (
                      <span role="alert" className="font-medium text-destructive">
                        {r.err}
                      </span>
                    )}
                    <span className="ms-auto">{c.del}</span>
                  </div>
                </fieldset>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[1040px] border-collapse text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>{label("supplier", t("ws22.pc.expensegrid.16"))}</th>
                  <th className={th}>{tl("الرقم الضريبي")}</th>
                  {shown("invoice_no") && (
                    <th className={th}>{label("invoice_no", t("ws22.pc.expensegrid.17"))}</th>
                  )}
                  {shown("purchase_date") && (
                    <th className={th}>{label("purchase_date", t("ws22.mt.requests.29"))}</th>
                  )}
                  <th className={th}>{label("description", t("ws22.pc.custody.81"))}</th>
                  {cats && <th className={th}>{label("category", t("ws22.mt.requests.23"))}</th>}
                  <th className={th}>{t("ws22.pc.archive.3")}</th>
                  <th className={th}>{t("ws22.pc.expensegrid.18")}</th>
                  {custom.map((f) => (
                    <th key={f.key} className={th}>
                      {f.label}
                      {f.required ? " *" : ""}
                    </th>
                  ))}
                  {shown("notes") && (
                    <th className={th}>{label("notes", t("ws22.mt.requests.222"))}</th>
                  )}
                  <th className={th}>{t("ws22.pc.expensegrid.19")}</th>
                  <th className={th}>{t("ws22.pc.branchoverview.10")}</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const c = ctl(r, i, false);
                  return (
                    <tr
                      key={r.k}
                      className={r.err ? "bg-destructive/10" : r.id ? "bg-primary/5" : ""}
                      title={r.err}
                    >
                      <td className={`${td} px-2 text-xs text-muted-foreground`}>{i + 1}</td>
                      <td className={td}>{c.supplier}</td>
                      <td className={td}>{c.vat}</td>
                      {shown("invoice_no") && <td className={td}>{c.invoice}</td>}
                      {shown("purchase_date") && <td className={td}>{c.date}</td>}
                      <td className={td}>{c.desc}</td>
                      {cats && <td className={td}>{c.cat}</td>}
                      <td className={td}>{c.amount}</td>
                      <td className={`${td} text-center`}>{c.tax}</td>
                      {custom.map((f) => (
                        <td key={f.key} className={td}>
                          <CustomFieldInput
                            compact
                            f={f}
                            label={`${f.label} ${i + 1}`}
                            value={r.custom[f.key] ?? ""}
                            onChange={(v) => upd(i, { custom: { ...r.custom, [f.key]: v } })}
                          />
                        </td>
                      ))}
                      {shown("notes") && <td className={td}>{c.notes}</td>}
                      <td className={`${td} px-2 tabular-nums text-muted-foreground`}>
                        {sar(calc[i]!.vat)}
                      </td>
                      <td className={`${td} px-2 tabular-nums`}>{sar(calc[i]!.total)}</td>
                      <td className={td}>{c.del}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!mobile && rows.some((r) => r.err) && (
          <ul className="space-y-0.5 text-xs text-destructive">
            {rows.map(
              (r, i) =>
                r.err && (
                  <li key={r.k} role="alert">
                    {t("ws22.pc.expensegrid.33")} {i + 1}: {r.err}
                  </li>
                ),
            )}
          </ul>
        )}
        {rows.length < 50 && (
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setRows(
                  mobile
                    ? [
                        ...rows.slice(0, Math.max(1, lastFilled + 2)),
                        blank(),
                        ...rows.slice(Math.max(1, lastFilled + 2)),
                      ]
                    : [...rows, blank()],
                )
              }
            >
              <Plus className="size-4" />
              {t("ws22.pc.expensegrid.34")}
            </Button>
          </div>
        )}
      </FormSection>
      <FormSection
        title={tl("المبالغ")}
        cols={3}
        desc={tl("معاينة — يحسب الخادم القيمة النهائية عند الحفظ")}
      >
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
          <div
            className="mt-1 text-lg font-bold tabular-nums text-primary"
            aria-live="polite"
            data-testid="grid-total"
          >
            {sar(tot.total)}
          </div>
        </div>
      </FormSection>
      <FormActions>
        <Button disabled={busy} onClick={() => void finish()}>
          {t("ws22.pc.expensegrid.36")}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void saveAll()}>
          {busy ? t("ws22.pc.expensegrid.35") : t("ws22.mt.requests.223")}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t("ws22.mt.needpanel.23")}
          </Button>
        )}
      </FormActions>
      <p className="text-xs text-muted-foreground">{t("ws22.pc.expensegrid.37")}</p>
    </div>
  );
}
