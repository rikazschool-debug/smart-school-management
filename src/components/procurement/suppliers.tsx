import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Pill } from "@/components/admin/shared";
import { ExportButtons } from "@/components/procurement/export-buttons";
import {
  FField,
  Field,
  FormActions,
  FormCard,
  FormSection,
  Panel,
  SearchBox,
  TableCard,
  TD,
  TH,
  THEAD,
  TR,
  Toolbar,
} from "@/components/procurement/ui";
import type { PcMe, Row } from "@/components/procurement/shared";
import { arabicError } from "@/lib/session";
import { exportXlsx } from "@/lib/export";
import { SUPPLIER_HEADERS, parseSupplierSheet, type SupplierRow } from "@/lib/supplier-import";
import { tl } from "@/i18n";

export type Supplier = {
  id: string;
  code: string;
  name: string;
  vat_no: string | null;
  activity: string | null;
  phone1: string | null;
  phone2: string | null;
  phone3: string | null;
  notes: string | null;
  active: boolean;
  rev: number;
  linked: boolean;
};

/** Supplier list from the one registry (pc_supplier_list); `all=false` = active suppliers for pick lists. */
export function useSuppliers(orgId: string, all = false) {
  return useQuery({
    queryKey: ["pc-suppliers", orgId, all],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_supplier_list", {
        _org: orgId,
        _q: null,
        _all: all,
      });
      if (error) throw error;
      return data as Supplier[];
    },
  });
}

/** «اسم المورد» select + read-only «الرقم الضريبي» beside it (filled from the registry). */
export function SupplierPick({
  orgId,
  value,
  onChange,
  keep,
}: {
  orgId: string;
  value: string;
  onChange: (s: Supplier | null) => void;
  keep?: { id: string; name: string; vat_no: string | null } | null;
}) {
  const q = useSuppliers(orgId, false);
  const list = [...(q.data ?? [])];
  if (keep && !list.some((s) => s.id === keep.id))
    list.unshift({
      ...keep,
      code: "",
      activity: null,
      phone1: null,
      phone2: null,
      phone3: null,
      notes: null,
      active: false,
      rev: 0,
      linked: true,
    });
  const cur = list.find((s) => s.id === value) ?? null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={tl("اسم المورد")}>
        <select
          aria-label={tl("اسم المورد")}
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={value}
          onChange={(e) => onChange(list.find((s) => s.id === e.target.value) ?? null)}
        >
          <option value="">{q.isLoading ? tl("جارٍ التحميل…") : tl("— اختر المورد —")}</option>
          {list.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.code ? ` (${s.code})` : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label={tl("الرقم الضريبي")}>
        <Input
          aria-label={tl("الرقم الضريبي")}
          readOnly
          tabIndex={-1}
          dir="ltr"
          value={cur?.vat_no ?? ""}
          placeholder={cur ? tl("غير مسجّل") : tl("يُعبَّأ تلقائيًا عند اختيار المورد")}
          className="bg-muted/40 text-end font-mono placeholder:font-sans placeholder:text-xs"
        />
      </Field>
    </div>
  );
}

const EMPTY = {
  code: "",
  name: "",
  vat_no: "",
  activity: "",
  phone1: "",
  phone2: "",
  phone3: "",
  notes: "",
};
const head = () => SUPPLIER_HEADERS.map((h) => tl(h));

export function SuppliersTab({ orgId, me }: { orgId: string; me: PcMe }) {
  const qc = useQueryClient();
  const manage = me.is_owner || me.caps.edit === "org" || !!me.caps.settings;
  const [q, setQ] = useState("");
  const [form, setForm] = useState<(typeof EMPTY & { id?: string; rev?: number }) | null>(null);
  const [preview, setPreview] = useState<{
    rows: SupplierRow[];
    res: Row;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const list = useSuppliers(orgId, true);
  const inv = () => void qc.invalidateQueries({ queryKey: ["pc-suppliers", orgId] });
  const rows = (list.data ?? []).filter(
    (s) =>
      !q.trim() ||
      [s.name, s.code, s.vat_no ?? "", s.activity ?? ""].some((v) => v.includes(q.trim())),
  );

  async function save() {
    if (!form || busy) return;
    // shown beside the field; the typed values stay in place while correcting
    const e: Record<string, string> = {};
    if (!form.name.trim()) e["name"] = tl("اكتب اسم المورد");
    if (form.vat_no.trim() && !/^\d{15}$/.test(form.vat_no.trim()))
      e["vat_no"] = tl("الرقم الضريبي 15 رقمًا");
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { id, rev, ...d } = form;
    const { error } = await db.rpc("pc_supplier_save", {
      _org: orgId,
      _id: id ?? null,
      _d: d,
      _rev: rev ?? 0,
    });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("حُفظ المورد"));
      setForm(null);
      inv();
    }
  }
  async function remove(s: Supplier) {
    if (s.linked) {
      if (
        !(await ask(
          tl("المورد مرتبط بعهدة أو فاتورة ولا يُحذف. إيقافه عن الاختيار مستقبلًا مع حفظ سجلاته؟"),
        ))
      )
        return;
      return setActive(s, false);
    }
    if (!(await ask(tl("حذف المورد نهائيًا؟"), { destructive: true }))) return;
    const { error } = await db.rpc("pc_supplier_delete", { _id: s.id });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("حُذف المورد"));
      inv();
    }
  }
  async function setActive(s: Supplier, v: boolean) {
    const { error } = await db.rpc("pc_supplier_set_active", {
      _id: s.id,
      _active: v,
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(v ? tl("أُعيد تفعيل المورد") : tl("أُوقف المورد عن الاختيار"));
      inv();
    }
  }
  async function pick(f: File) {
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]!]!;
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: "",
    });
    const p = parseSupplierSheet(aoa);
    if (p.error) {
      toast.error(tl(p.error));
      return;
    }
    if (!p.rows.length) {
      toast.error(tl("الملف لا يحتوي صفوفًا"));
      return;
    }
    const { data, error } = await db.rpc("pc_supplier_import", {
      _org: orgId,
      _rows: p.rows,
      _dry: true,
    });
    if (error) toast.error(arabicError(error));
    else setPreview({ rows: p.rows, res: data });
  }
  async function apply() {
    if (!preview || busy) return;
    setBusy(true);
    const { error } = await db.rpc("pc_supplier_import", {
      _org: orgId,
      _rows: preview.rows,
      _dry: false,
    });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("اعتُمد الاستيراد"));
      setPreview(null);
      inv();
    }
  }

  if (list.isLoading) return <LoadingState />;
  if (list.error) return <ErrorState message={arabicError(list.error)} />;
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => f && { ...f, [k]: e.target.value });
    setErr((x) => {
      if (!x[k]) return x;
      const n = { ...x };
      delete n[k];
      return n;
    });
  };
  return (
    <div className="space-y-4">
      {form && (
        <FormCard
          title={form.id ? tl("تعديل مورد") : tl("إضافة مورد")}
          subtitle={tl("الحقول المعلّمة بنجمة مطلوبة")}
        >
          <FormSection title={tl("بيانات المورد")}>
            <FField label={tl("اسم المورد")} required error={err["name"]}>
              <Input value={form.name} onChange={set("name")} />
            </FField>
            <FField label={tl("رقم المورد")} hint={tl("يُولَّد تلقائيًا إذا تُرك فارغًا")}>
              <Input
                dir="ltr"
                className="text-end"
                value={form.code}
                onChange={set("code")}
                placeholder={tl("يُولَّد تلقائيًا")}
              />
            </FField>
            <FField
              label={tl("الرقم الضريبي")}
              error={err["vat_no"]}
              hint={tl("يظهر تلقائيًا بجوار المورد عند تسجيل المشتريات")}
            >
              <Input
                dir="ltr"
                className="text-end font-mono"
                inputMode="numeric"
                value={form.vat_no}
                onChange={set("vat_no")}
                placeholder="3xxxxxxxxxxxxx3"
              />
            </FField>
            <FField label={tl("النشاط")}>
              <Input value={form.activity} onChange={set("activity")} />
            </FField>
          </FormSection>
          <FormSection title={tl("أرقام التواصل")} cols={3}>
            <FField label={tl("رقم التواصل ١")}>
              <Input
                dir="ltr"
                className="text-end"
                inputMode="tel"
                value={form.phone1}
                onChange={set("phone1")}
              />
            </FField>
            <FField label={tl("رقم التواصل ٢")}>
              <Input
                dir="ltr"
                className="text-end"
                inputMode="tel"
                value={form.phone2}
                onChange={set("phone2")}
              />
            </FField>
            <FField label={tl("رقم التواصل ٣")}>
              <Input
                dir="ltr"
                className="text-end"
                inputMode="tel"
                value={form.phone3}
                onChange={set("phone3")}
              />
            </FField>
          </FormSection>
          <FormSection title={tl("ملاحظات")} cols={1}>
            <FField label={tl("الملاحظات")}>
              <Input value={form.notes} onChange={set("notes")} />
            </FField>
          </FormSection>
          <FormActions>
            <Button disabled={busy} onClick={() => void save()}>
              {tl("حفظ")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setForm(null);
                setErr({});
              }}
            >
              {tl("إلغاء")}
            </Button>
          </FormActions>
        </FormCard>
      )}
      {preview && (
        <Panel
          title={tl("معاينة الاستيراد")}
          count={preview.res.total}
          flush
          actions={
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={busy || preview.res.valid !== preview.res.total}
                onClick={() => void apply()}
              >
                {tl("اعتماد الاستيراد")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPreview(null)}>
                {tl("إلغاء")}
              </Button>
            </div>
          }
        >
          <p className="px-4 py-2 text-sm text-muted-foreground">
            {tl("صالح")}: {preview.res.valid} / {preview.res.total}
            {preview.res.valid !== preview.res.total
              ? ` — ${tl("صحّح الصفوف المعلّمة في الملف ثم أعد رفعه")}`
              : ""}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={THEAD}>
                <tr>
                  <th className={TH}>#</th>
                  {head()
                    .slice(0, 5)
                    .map((h) => (
                      <th key={h} className={TH}>
                        {h}
                      </th>
                    ))}
                  <th className={TH}>{tl("النتيجة")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r, i) => {
                  const e = preview.res.rows[i]?.error as string | null;
                  return (
                    <tr key={i} className={TR}>
                      <td className={TD}>{i + 1}</td>
                      <td className={TD} dir="ltr">
                        {r.code}
                      </td>
                      <td className={TD}>{r.name}</td>
                      <td className={TD} dir="ltr">
                        {r.vat_no}
                      </td>
                      <td className={TD}>{r.activity}</td>
                      <td className={TD} dir="ltr">
                        {r.phone1}
                      </td>
                      <td className={TD}>
                        {e ? <Pill tone="bad">{tl(e)}</Pill> : <Pill tone="ok">{tl("صالح")}</Pill>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Toolbar
        actions={
          <>
            <ExportButtons
              meta={{ title: tl("الموردون"), filters: [] }}
              headers={[...head(), tl("الحالة")]}
              rows={() =>
                rows.map((s) => [
                  s.code,
                  s.name,
                  s.vat_no ?? "",
                  s.activity ?? "",
                  s.phone1 ?? "",
                  s.phone2 ?? "",
                  s.phone3 ?? "",
                  s.notes ?? "",
                  s.active ? tl("نشط") : tl("موقوف"),
                ])
              }
            />
            {manage && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    exportXlsx(
                      {
                        title: tl("نموذج استيراد الموردين"),
                        filters: [],
                        count: false,
                      },
                      head(),
                      [],
                    )
                  }
                >
                  <Download className="size-4" />
                  {tl("نموذج الأعمدة")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => file.current?.click()}>
                  <Upload className="size-4" />
                  {tl("استيراد Excel")}
                </Button>
                <input
                  ref={file}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  aria-label={tl("استيراد Excel")}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void pick(f);
                  }}
                />
                <Button size="sm" onClick={() => setForm({ ...EMPTY })}>
                  <Plus className="size-4" />
                  {tl("إضافة مورد")}
                </Button>
              </>
            )}
          </>
        }
      >
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder={tl("ابحث بالاسم أو الرقم أو الرقم الضريبي")}
        />
      </Toolbar>
      {!rows.length ? (
        <EmptyState
          title={tl("لا يوجد موردون")}
          hint={
            manage
              ? tl("أضف موردًا أو استورد ملف Excel.")
              : tl("يضيف الموردين من يملك صلاحية إدارتهم.")
          }
        />
      ) : (
        <TableCard>
          <table className="w-full text-sm">
            <thead className={THEAD}>
              <tr>
                {head().map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
                <th className={TH}>{tl("الحالة")}</th>
                {manage && <th className={TH} />}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={TR}>
                  <td className={`${TD} font-mono text-xs`} dir="ltr">
                    {s.code}
                  </td>
                  <td className={`${TD} font-medium`}>{s.name}</td>
                  <td className={TD} dir="ltr">
                    {s.vat_no ?? "—"}
                  </td>
                  <td className={TD}>{s.activity ?? "—"}</td>
                  <td className={TD} dir="ltr">
                    {s.phone1 ?? "—"}
                  </td>
                  <td className={TD} dir="ltr">
                    {s.phone2 ?? "—"}
                  </td>
                  <td className={TD} dir="ltr">
                    {s.phone3 ?? "—"}
                  </td>
                  <td className={TD}>{s.notes ?? "—"}</td>
                  <td className={TD}>
                    {s.active ? (
                      <Pill tone="ok">{tl("نشط")}</Pill>
                    ) : (
                      <Pill tone="muted">{tl("موقوف")}</Pill>
                    )}
                  </td>
                  {manage && (
                    <td className={`${TD} whitespace-nowrap`}>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={tl("تعديل")}
                        onClick={() =>
                          setForm({
                            code: s.code,
                            name: s.name,
                            vat_no: s.vat_no ?? "",
                            activity: s.activity ?? "",
                            phone1: s.phone1 ?? "",
                            phone2: s.phone2 ?? "",
                            phone3: s.phone3 ?? "",
                            notes: s.notes ?? "",
                            id: s.id,
                            rev: s.rev,
                          })
                        }
                      >
                        <Pencil className="size-4" />
                      </Button>
                      {s.active ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={tl("حذف")}
                          onClick={() => void remove(s)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => void setActive(s, true)}>
                          {tl("إعادة تفعيل")}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </div>
  );
}
