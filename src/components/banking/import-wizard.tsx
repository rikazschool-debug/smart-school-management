import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { previewBankStatement, confirmBankStatement } from "@/lib/banking/statement.functions";
import {
  inspectStatement,
  parseStatement,
  STATEMENT_FIELDS,
  STATEMENT_MAPPING_LABELS,
  STATEMENT_CSV_TEMPLATE,
  type ParseConfig,
  type StatementField,
} from "@/lib/banking/statement-parser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { Field, Panel, TableCard, TH, TD, TR } from "@/components/procurement/ui";
import { classificationLabel, toCsv, type Account } from "./reconciliation-model";
import { reconciliationRpc } from "./reconciliation";

interface Config extends ParseConfig {
  sheet: string;
  header_row: number;
  data_start_row: number;
  date_format: "DMY" | "MDY" | "YMD";
  mapping: Partial<Record<StatementField, number>>;
  encoding: string;
  delimiter: "," | ";" | "\t";
  decimal_separator: "." | ",";
  template_id?: string | undefined;
}
interface PreviewRow {
  row_no: number;
  classification: string;
  reason: string | null;
  amount: string | null;
  currency: string | null;
  bank_ref: string | null;
  bank_txn_id: string | null;
  direction: string | null;
}
interface Preview {
  token: string;
  expires_at: string;
  rows: PreviewRow[];
  summary: {
    total: number;
    new: number;
    duplicate: number;
    review: number;
    invalid: number;
    amount_in: string;
    amount_out: string;
  };
  file_sha256: string;
}
interface ImportResult {
  id: string;
  status: string;
  saved: number;
  duplicate: number;
  rejected: number;
  review: number;
  sources_linked: number;
  amount_in: string;
  amount_out: string;
  errors: { row_no: number; reason_code?: string; reason: string }[];
}
interface Template {
  id: string;
  name: string;
  version: number;
  file_kind: "csv" | "xlsx";
  header_row: number;
  data_start_row: number;
  mapping: Partial<Record<StatementField, number>>;
  date_format: "DMY" | "MDY" | "YMD";
  encoding: string;
  scope: string;
}
export function downloadText(name: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const steps = ["الحساب", "الملف", "الربط", "المعاينة", "التأكيد", "النتيجة"];
const initial = (): Config => ({
  sheet: "",
  header_row: 1,
  data_start_row: 2,
  date_format: "YMD",
  mapping: {},
  encoding: "utf-8",
  delimiter: ",",
  decimal_separator: ".",
});
export function ImportWizard({
  orgId,
  accounts,
  onSuccess,
}: {
  orgId: string;
  accounts: Account[];
  onSuccess: () => void;
}) {
  void orgId;
  const previewFn = useServerFn(previewBankStatement),
    confirmFn = useServerFn(confirmBankStatement);
  const [step, setStep] = useState(0),
    [account, setAccount] = useState(""),
    [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<ReturnType<typeof inspectStatement> | null>(null),
    [config, setConfig] = useState<Config>(initial);
  const [preview, setPreview] = useState<Preview | null>(null),
    [result, setResult] = useState<ImportResult | null>(null),
    [accepted, setAccepted] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [templateName, setTemplateName] = useState("");
  const lock = useRef(false),
    active = accounts.filter((a) => a.active),
    selected = active.find((a) => a.id === account);
  const templates = useQuery({
    queryKey: ["bank-import-templates", account],
    enabled: !!selected,
    queryFn: () =>
      reconciliationRpc<Template[]>("bank_import_templates", {
        _account: account,
      }),
  });
  const sheet = inspection?.sheets.find((s) => s.name === config.sheet);
  function invalidate() {
    setPreview(null);
    setAccepted(false);
    setResult(null);
    setNotice("");
  }
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إكمال العملية");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function form(token?: string) {
    if (!file || !selected) throw new Error("اختر ملفًا وحسابًا نشطًا");
    const data = new FormData();
    data.set("file", file);
    data.set("account_id", account);
    data.set(
      "config",
      JSON.stringify({
        ...config,
        default_currency: selected.currency,
        ...(token && preview ? { expires_at: preview.expires_at } : {}),
      }),
    );
    if (token) data.set("token", token);
    return data;
  }
  async function chooseFile(candidate: File) {
    if (!/\.(xlsx|csv)$/i.test(candidate.name) || !candidate.size)
      throw new Error("اختر ملف XLSX أو CSV غير فارغ");
    const info = inspectStatement(await candidate.arrayBuffer(), candidate.name, { header_row: 1 });
    setFile(candidate);
    setInspection(info);
    setConfig({ ...initial(), sheet: info.sheets[0]?.name ?? "" });
  }
  async function makePreview() {
    if (!file || !selected || !sheet) throw new Error("أكمل الحساب والملف والورقة");
    if (!Object.keys(config.mapping).length) throw new Error("حدد ربط الحقول أولًا");
    parseStatement(await file.arrayBuffer(), file.name, {
      ...config,
      default_currency: selected.currency,
    });
    const response = (await previewFn({ data: form() })) as unknown as Preview;
    if (!response.token || !response.file_sha256 || !Array.isArray(response.rows))
      throw new Error("استجابة المعاينة غير صالحة");
    setPreview(response);
    setAccepted(false);
    setStep(3);
  }
  async function genericTemplate(format: "csv" | "xlsx") {
    if (format === "csv") return downloadText("statement-template.csv", STATEMENT_CSV_TEMPLATE);
    const xlsx = await import("xlsx"),
      book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(
      book,
      xlsx.utils.aoa_to_sheet([[...STATEMENT_FIELDS]]),
      "Statement",
    );
    xlsx.writeFile(book, "statement-template.xlsx");
  }
  return (
    <div className="space-y-4" aria-busy={busy}>
      <ol aria-label="خطوات استيراد كشف الحساب" className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className={`rounded-md border p-2 text-center text-sm ${index === step ? "border-primary font-bold text-primary" : "text-muted-foreground"}`}
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        القوالب عامة وليست نماذج رسمية للأهلي أو الراجحي. لا تُحفظ الحركات أثناء المعاينة، ولا ينشئ
        الاستيراد سدادًا أو سند قبض.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void run(() => genericTemplate("xlsx"))}
        >
          تنزيل قالب Excel عام
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void run(() => genericTemplate("csv"))}
        >
          تنزيل قالب CSV عام
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-md border p-3 text-sm">
          {notice}
        </p>
      )}
      <fieldset disabled={busy} className="space-y-4">
        {step === 0 && (
          <Panel title="1. اختيار الحساب البنكي">
            <Field label="الحساب النشط التابع للمدرسة">
              <select
                aria-label="الحساب البنكي للاستيراد"
                className={selectCls()}
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  setConfig(initial());
                  invalidate();
                }}
              >
                <option value="">اختر الحساب</option>
                {active.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.bank_name} — {a.beneficiary} — {a.iban} — {a.currency}
                  </option>
                ))}
              </select>
            </Field>
            {!active.length && (
              <p className="text-sm text-muted-foreground">
                لا توجد حسابات منظمة نشطة. يضيفها مدير النظام من إدارة الربط البنكي المركزي.
              </p>
            )}
            <Button disabled={!selected} onClick={() => setStep(1)}>
              التالي
            </Button>
          </Panel>
        )}
        {step === 1 && (
          <Panel title="2. رفع كشف الحساب">
            <Field label="XLSX أو CSV — بحد أقصى 5MB و5000 صف">
              <Input
                aria-label="ملف كشف الحساب"
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  const candidate = e.target.files?.[0];
                  invalidate();
                  setInspection(null);
                  setFile(null);
                  if (candidate) void run(() => chooseFile(candidate));
                }}
              />
            </Field>
            {file && (
              <p className="text-sm">
                {file.name} — {file.size.toLocaleString("ar-SA-u-nu-latn")} بايت —{" "}
                {inspection?.sheets.reduce((n, s) => n + s.row_count, 0) ?? 0} صف مكتشف. تُحسب
                البصمة وتُراجع الصفوف على الخادم.
              </p>
            )}
            <Button disabled={!file || !inspection?.sheets.length} onClick={() => setStep(2)}>
              التالي
            </Button>
          </Panel>
        )}
        {step === 2 && (
          <Panel title="3. تحديد الأعمدة والورقة">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="قالب محفوظ">
                <select
                  aria-label="قالب الاستيراد"
                  className={selectCls()}
                  value={config.template_id ?? ""}
                  onChange={(e) => {
                    const t = templates.data?.find((x) => x.id === e.target.value);
                    if (t)
                      setConfig((c) => ({
                        ...c,
                        template_id: t.id,
                        header_row: t.header_row,
                        data_start_row: t.data_start_row,
                        mapping: { ...t.mapping },
                        date_format: t.date_format,
                        encoding: t.encoding,
                      }));
                    else setConfig((c) => ({ ...c, template_id: undefined }));
                    invalidate();
                  }}
                >
                  <option value="">ربط يدوي</option>
                  {templates.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} — إصدار {t.version} —{" "}
                      {t.scope === "global" ? "مشترك" : "خاص بالمجموعة"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="ورقة العمل">
                <select
                  aria-label="ورقة العمل"
                  className={selectCls()}
                  value={config.sheet}
                  onChange={(e) => {
                    setConfig((c) => ({
                      ...c,
                      sheet: e.target.value,
                      mapping: {},
                      template_id: undefined,
                    }));
                    invalidate();
                  }}
                >
                  {inspection?.sheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} — {s.row_count} صف
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="صف أسماء الأعمدة">
                <Input
                  aria-label="صف أسماء الأعمدة"
                  type="number"
                  min={1}
                  value={config.header_row}
                  onChange={(e) => {
                    const header_row = Math.max(1, Number(e.target.value) || 1);
                    setConfig((c) => ({
                      ...c,
                      header_row,
                      data_start_row: Math.max(header_row + 1, c.data_start_row),
                      template_id: undefined,
                    }));
                    invalidate();
                    if (file)
                      void run(async () =>
                        setInspection(
                          inspectStatement(await file.arrayBuffer(), file.name, { header_row }),
                        ),
                      );
                  }}
                />
              </Field>
              <Field label="صف بداية البيانات">
                <Input
                  aria-label="صف بداية البيانات"
                  type="number"
                  min={config.header_row + 1}
                  value={config.data_start_row}
                  onChange={(e) => {
                    setConfig((c) => ({
                      ...c,
                      data_start_row: Math.max(
                        c.header_row + 1,
                        Number(e.target.value) || c.header_row + 1,
                      ),
                      template_id: undefined,
                    }));
                    invalidate();
                  }}
                />
              </Field>
              <Field label="تنسيق التاريخ">
                <select
                  aria-label="تنسيق التاريخ"
                  className={selectCls()}
                  value={config.date_format}
                  onChange={(e) => {
                    setConfig((c) => ({
                      ...c,
                      date_format: e.target.value as Config["date_format"],
                      template_id: undefined,
                    }));
                    invalidate();
                  }}
                >
                  <option value="YMD">سنة-شهر-يوم (YYYY-MM-DD)</option>
                  <option value="DMY">يوم/شهر/سنة (DD/MM/YYYY)</option>
                  <option value="MDY">شهر/يوم/سنة (MM/DD/YYYY)</option>
                </select>
              </Field>
              <Field label="ترميز CSV">
                <select
                  aria-label="ترميز الملف"
                  className={selectCls()}
                  value={config.encoding}
                  onChange={(e) => setConfig((c) => ({ ...c, encoding: e.target.value }))}
                >
                  <option value="utf-8">UTF-8</option>
                  <option value="windows-1256">Windows-1256</option>
                  <option value="utf-16le">UTF-16 LE</option>
                </select>
              </Field>
              <Field label="فاصل CSV">
                <select
                  aria-label="فاصل CSV"
                  className={selectCls()}
                  value={config.delimiter}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      delimiter: e.target.value as Config["delimiter"],
                    }))
                  }
                >
                  <option value=",">فاصلة (,)</option>
                  <option value=";">فاصلة منقوطة (;)</option>
                  <option value={"\t"}>Tab</option>
                </select>
              </Field>
              <Field label="الفاصل العشري">
                <select
                  aria-label="الفاصل العشري"
                  className={selectCls()}
                  value={config.decimal_separator}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      decimal_separator: e.target.value as Config["decimal_separator"],
                    }))
                  }
                >
                  <option value=".">نقطة (1234.56)</option>
                  <option value=",">فاصلة (1234,56)</option>
                </select>
              </Field>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {STATEMENT_FIELDS.map((field) => (
                <Field key={field} label={STATEMENT_MAPPING_LABELS[field]}>
                  <select
                    aria-label={`ربط ${STATEMENT_MAPPING_LABELS[field]}`}
                    className={selectCls()}
                    value={config.mapping[field] ?? ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      setConfig((c) => ({
                        ...c,
                        mapping: {
                          ...c.mapping,
                          ...(value === "" ? {} : { [field]: Number(value) }),
                        },
                        template_id: undefined,
                      }));
                      invalidate();
                    }}
                  >
                    <option value="">غير مربوط</option>
                    {sheet?.headers.map((header, index) => (
                      <option key={`${index}:${header}`} value={index}>
                        {header || `عمود ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            <Button className="mt-4" onClick={() => void run(makePreview)}>
              معاينة البيانات دون حفظ
            </Button>
          </Panel>
        )}
        {step === 3 && preview && (
          <Panel title="4. معاينة البيانات">
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["الإجمالي", preview.summary.total],
                ["الجديدة", preview.summary.new],
                ["المكررة", preview.summary.duplicate],
                ["تحتاج مراجعة", preview.summary.review],
                ["غير الصالحة", preview.summary.invalid],
                ["الوارد / الصادر", `${preview.summary.amount_in} / ${preview.summary.amount_out}`],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{k}</p>
                  <p className="font-bold">{v}</p>
                </div>
              ))}
            </div>
            <p className="break-all text-xs" dir="ltr">
              SHA-256: {preview.file_sha256}
            </p>
            <TableCard>
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full min-w-[850px] text-sm">
                  <thead>
                    <tr>
                      {["الصف", "التصنيف", "السبب", "المرجع", "المبلغ", "العملة", "النوع"].map(
                        (h) => (
                          <th className={TH} key={h}>
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.row_no} className={TR}>
                        <td className={TD}>{row.row_no}</td>
                        <td className={TD}>{classificationLabel(row.classification)}</td>
                        <td className={TD}>{row.reason ?? "—"}</td>
                        <td className={TD} dir="ltr">
                          {row.bank_ref ?? row.bank_txn_id ?? "—"}
                        </td>
                        <td className={TD}>{row.amount ?? "—"}</td>
                        <td className={TD}>{row.currency ?? "—"}</td>
                        <td className={TD}>{row.direction ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TableCard>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="اسم قالب الربط">
                <Input
                  aria-label="اسم قالب الربط"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                />
              </Field>
              <Button
                variant="outline"
                disabled={!templateName.trim()}
                onClick={() =>
                  void run(async () => {
                    await reconciliationRpc("bank_import_template_save", {
                      _account: account,
                      _p: {
                        name: templateName.trim(),
                        file_kind: file?.name.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv",
                        header_row: config.header_row,
                        data_start_row: config.data_start_row,
                        mapping: config.mapping,
                        date_format: config.date_format,
                        encoding: config.encoding,
                        direction_mode:
                          config.mapping.credit !== undefined || config.mapping.debit !== undefined
                            ? "credit_debit"
                            : "column",
                      },
                    });
                    await templates.refetch();
                    setNotice("حُفظ قالب الربط فقط؛ لم تُحفظ الحركات.");
                  })
                }
              >
                حفظ القالب لإعادة الاستخدام
              </Button>
              <Button
                onClick={() => {
                  setAccepted(false);
                  setStep(4);
                }}
              >
                الانتقال للتأكيد
              </Button>
            </div>
          </Panel>
        )}
        {step === 4 && preview && (
          <Panel title="5. تأكيد الاستيراد">
            <p>
              الحساب: {selected?.bank_name} — {selected?.beneficiary}
            </p>
            <p>الملف: {file?.name}</p>
            <p className="text-sm text-muted-foreground">
              سيُعاد التحقق من الملف والرمز على الخادم. المكرر المؤكد يرتبط بمصدره الجديد دون إنشاء
              حركة ثانية، والمحتمل يُعزل للمراجعة.
            </p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              راجعت التصنيفات وأؤكد استيراد هذا الملف للحساب المختار.
            </label>
            <Button
              disabled={!accepted}
              onClick={() =>
                void run(async () => {
                  if (!accepted || Date.parse(preview.expires_at) <= Date.now())
                    throw new Error("انتهت المعاينة؛ أعد المعاينة قبل التأكيد");
                  const response = (await confirmFn({
                    data: form(preview.token),
                  })) as unknown as {
                    batch: { id: string };
                    result: ImportResult;
                  };
                  setResult(response.result);
                  setStep(5);
                  onSuccess();
                })
              }
            >
              تأكيد وحفظ الحركات الصالحة
            </Button>
            <p className="text-xs text-muted-foreground">
              عند انقطاع الشبكة راجع سجل الاستيراد قبل إعادة المحاولة؛ بصمة الملف والدفعة تمنعان
              التكرار.
            </p>
          </Panel>
        )}
        {step === 5 && result && (
          <Panel title="6. نتيجة الاستيراد">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                ["محفوظة", result.saved],
                ["مكررة مرتبطة", result.duplicate],
                ["مصادر إضافية", result.sources_linked],
                ["تحتاج مراجعة", result.review],
                ["مرفوضة", result.rejected],
                ["معرف الدفعة", result.id],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{k}</p>
                  <p className="break-all font-bold" dir={k === "معرف الدفعة" ? "ltr" : undefined}>
                    {v}
                  </p>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              onClick={() =>
                downloadText(
                  "import-errors.csv",
                  toCsv([
                    ["الصف", "رمز السبب", "السبب"],
                    ...result.errors.map((e) => [e.row_no, e.reason_code ?? "", e.reason]),
                  ]),
                )
              }
            >
              تنزيل تقرير الأخطاء
            </Button>
          </Panel>
        )}
        {step > 0 && step < 5 && (
          <Button
            variant="outline"
            onClick={() => {
              if (step <= 3) invalidate();
              setStep(step - 1);
            }}
          >
            السابق
          </Button>
        )}
      </fieldset>
    </div>
  );
}
