import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Eye } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY } from "@/lib/student-finance/labels";
import { money } from "./sf-i18n";

/** «تهيئة الرسوم الإضافية»: dynamic fee types and fees; dues only through sf_extra_preview → sf_extra_apply. */
type ExtraSetup = {
  types: Row[];
  fees: Row[];
  stages: Row[];
  grades: Row[];
  sections: Row[];
  year_closed: boolean;
};
const TAX: Record<string, string> = {
  standard: "خاضعة للضريبة الأساسية",
  zero: "خاضعة بنسبة صفر",
  exempt: "معفاة",
  out_of_scope: "خارج نطاق الضريبة",
};
const SCOPE: Record<string, string> = {
  school: "المدرسة بالكامل",
  stage: "مرحلة",
  grade: "صف",
  section: "فصل",
  students: "طلاب محددون",
};
const STATUS: Record<string, string> = {
  draft: "مسودة",
  approved: "معتمدة",
  disabled: "معطلة",
};

export function ExtraFees({ schoolId, year, ro }: { schoolId: string; year: string; ro: boolean }) {
  const qc = useQueryClient();
  const key = [...SF_KEY, "extra", schoolId, year];
  const q = useQuery({
    queryKey: key,
    enabled: !!year,
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_extra_setup", {
        _school: schoolId,
        _year: year,
      });
      if (error) throw error;
      return data as ExtraSetup;
    },
  });
  const done = (msg: string) => {
    toast.success(msg);
    void qc.invalidateQueries({ queryKey: SF_KEY });
  };
  const saveType = useMutation({
    mutationFn: async (p: Row) => {
      const { error } = await db.rpc("sf_extra_type_save", {
        _school: schoolId,
        _p: p,
      });
      if (error) throw error;
    },
    onSuccess: () => done("تم حفظ نوع الرسوم"),
    onError: (e) => toast.error(arabicError(e)),
  });
  const saveFee = useMutation({
    mutationFn: async (p: Row) => {
      const { error } = await db.rpc("sf_extra_fee_save", {
        _school: schoolId,
        _p: p,
      });
      if (error) throw error;
    },
    onSuccess: () => done("تم حفظ الرسوم"),
    onError: (e) => toast.error(arabicError(e)),
  });
  const [typeEdit, setTypeEdit] = useState<Row | null>(null);
  const [feeEdit, setFeeEdit] = useState<Row | null>(null);
  const [applyFee, setApplyFee] = useState<Row | null>(null);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingState />;
  const locked = ro || d.year_closed;
  return (
    <div className="space-y-6">
      <section className="space-y-2" aria-labelledby="xt-types">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="xt-types" className="font-bold">
            أنواع الرسوم الإضافية
          </h3>
          {!ro && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setTypeEdit({
                  code: "",
                  name: "",
                  description: "",
                  tax_treatment: "standard",
                  price_includes_tax: false,
                })
              }
            >
              <Plus className="size-4" /> نوع رسوم جديد
            </Button>
          )}
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs">
              <tr>
                {[
                  "الرمز",
                  "الاسم",
                  "المعاملة الضريبية",
                  "القيمة",
                  "الحالة",
                  ...(ro ? [] : ["الإجراءات"]),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.types.map((t) => (
                <tr key={t["id"]} className="border-t">
                  <td className="p-2 font-mono text-xs">{t["code"]}</td>
                  <td className="p-2 font-medium">{t["name"]}</td>
                  <td className="p-2 text-xs">{TAX[t["tax_treatment"]]}</td>
                  <td className="p-2 text-xs">
                    {t["price_includes_tax"] ? "شاملة الضريبة" : "غير شاملة الضريبة"}
                  </td>
                  <td className="p-2 text-xs">{t["active"] ? "مفعل" : "معطل"}</td>
                  {!ro && (
                    <td className="p-2">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="تعديل النوع"
                          onClick={() => setTypeEdit(t)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => saveType.mutate({ ...t, active: !t["active"] })}
                        >
                          {t["active"] ? "تعطيل" : "تفعيل"}
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!d.types.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              لا توجد أنواع رسوم إضافية بعد. أضف نوعًا مثل الكتب أو الرحلات أو الزي المدرسي.
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          أنواع الرسوم مشتركة لكل مدارس المجموعة. التعطيل يمنع إنشاء رسوم جديدة من النوع ويحفظ
          السجلات السابقة.
        </p>
      </section>

      <section className="space-y-2" aria-labelledby="xt-fees">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="xt-fees" className="font-bold">
            الرسوم الإضافية لهذا العام
          </h3>
          {!locked && (
            <Button
              size="sm"
              disabled={!d.types.some((t) => t["active"])}
              onClick={() =>
                setFeeEdit({
                  year_id: year,
                  type_id: d.types.find((t) => t["active"])?.["id"],
                  name: "",
                  amount: "",
                  mandatory: true,
                  recurrence: "once",
                  term: 1,
                  target_scope: "school",
                  target_ids: [],
                  status: "draft",
                })
              }
            >
              <Plus className="size-4" /> إضافة رسوم
            </Button>
          )}
        </div>
        {d.year_closed && (
          <p role="status" className="text-sm font-semibold text-muted-foreground">
            العام مغلق — الرسوم الإضافية للقراءة فقط.
          </p>
        )}
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs">
              <tr>
                {[
                  "الرسوم",
                  "النوع",
                  "القيمة",
                  "الإلزام",
                  "التكرار",
                  "الاستحقاق",
                  "التخصيص",
                  "المستحقات",
                  "الحالة",
                  ...(locked ? [] : ["الإجراءات"]),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.fees.map((f) => (
                <tr key={f["id"]} className="border-t">
                  <td className="p-2 font-medium">{f["name"]}</td>
                  <td className="p-2 text-xs">{f["type_name"]}</td>
                  <td className="p-2">{money(f["amount"])}</td>
                  <td className="p-2 text-xs">{f["mandatory"] ? "إلزامية" : "اختيارية"}</td>
                  <td className="p-2 text-xs">
                    {f["recurrence"] === "per_term"
                      ? "كل فصل"
                      : `مرة واحدة — الفصل ${f["term"] === 2 ? "الثاني" : "الأول"}`}
                  </td>
                  <td className="p-2 text-xs">{f["due_date"] ?? "—"}</td>
                  <td className="p-2 text-xs">
                    {SCOPE[f["target_scope"]]}
                    {f["target_scope"] !== "school"
                      ? ` (${(f["target_ids"] as string[]).length})`
                      : ""}
                  </td>
                  <td className="p-2 text-xs">
                    {f["students"]} طالب / {f["obligations"]} مستحق
                  </td>
                  <td className="p-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {STATUS[f["status"]]}
                    </span>
                  </td>
                  {!locked && (
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="تعديل الرسوم"
                          onClick={() => setFeeEdit(f)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        {f["status"] === "draft" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (
                                await ask(
                                  `اعتماد «${f["name"]}» يتيح تطبيقها على الطلاب. متابعة؟`,
                                  { ok: "اعتماد" },
                                )
                              )
                                saveFee.mutate({
                                  id: f["id"],
                                  status: "approved",
                                });
                            }}
                          >
                            اعتماد
                          </Button>
                        )}
                        {f["status"] === "approved" && (
                          <Button size="sm" onClick={() => setApplyFee(f)}>
                            <Eye className="size-4" /> معاينة وتطبيق
                          </Button>
                        )}
                        {f["status"] !== "disabled" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              saveFee.mutate({
                                id: f["id"],
                                status: "disabled",
                              })
                            }
                          >
                            تعطيل
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => saveFee.mutate({ id: f["id"], status: "draft" })}
                          >
                            إعادة كمسودة
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!d.fees.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              لا توجد رسوم إضافية لهذا العام.
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          بعد إنشاء مستحقات لا تتغير قيمتها؛ لتغيير السعر أنشئ رسومًا جديدة. إعادة التطبيق لا تكرر
          المستحقات القائمة.
        </p>
      </section>
      {typeEdit && (
        <TypeDialog
          initial={typeEdit}
          pending={saveType.isPending}
          onClose={() => setTypeEdit(null)}
          onSave={(p) => saveType.mutate(p, { onSuccess: () => setTypeEdit(null) })}
        />
      )}
      {feeEdit && (
        <FeeDialog
          d={d}
          initial={feeEdit}
          pending={saveFee.isPending}
          onClose={() => setFeeEdit(null)}
          onSave={(p) => saveFee.mutate(p, { onSuccess: () => setFeeEdit(null) })}
        />
      )}
      {applyFee && (
        <ApplyDialog
          fee={applyFee}
          onClose={() => setApplyFee(null)}
          onDone={() => {
            setApplyFee(null);
            void qc.invalidateQueries({ queryKey: SF_KEY });
          }}
        />
      )}
    </div>
  );
}

function TypeDialog({
  initial,
  onSave,
  onClose,
  pending,
}: {
  initial: Row;
  onSave: (p: Row) => void;
  onClose: () => void;
  pending: boolean;
}) {
  const [v, setV] = useState<Row>(initial);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const ok =
    /^[A-Za-z0-9_-]{2,30}$/.test(String(v["code"] ?? "")) &&
    String(v["name"] ?? "").trim().length >= 2;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{v["id"] ? "تعديل نوع الرسوم" : "نوع رسوم جديد"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="xt-code">الرمز (أحرف إنجليزية أو أرقام)</Label>
            <Input
              id="xt-code"
              dir="ltr"
              disabled={!!v["id"]}
              value={v["code"]}
              onChange={(e) => set("code", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xt-name">الاسم</Label>
            <Input id="xt-name" value={v["name"]} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="xt-desc">الوصف</Label>
            <Input
              id="xt-desc"
              value={v["description"] ?? ""}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xt-tax">المعاملة الضريبية</Label>
            <select
              id="xt-tax"
              className={selectCls("w-full")}
              value={v["tax_treatment"]}
              onChange={(e) => set("tax_treatment", e.target.value)}
            >
              {Object.entries(TAX).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              checked={!!v["price_includes_tax"]}
              onChange={(e) => set("price_includes_tax", e.target.checked)}
            />{" "}
            القيمة شاملة الضريبة
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          المعاملة الضريبية هنا وصف للنوع؛ الحساب والضريبة الفعليان في وافق يُعتمدان من التعيينات
          المحاسبية ولا يُطبقان تلقائيًا.
        </p>
        <Button disabled={!ok || pending} onClick={() => onSave(v)}>
          حفظ
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function FeeDialog({
  d,
  initial,
  onSave,
  onClose,
  pending,
}: {
  d: ExtraSetup;
  initial: Row;
  onSave: (p: Row) => void;
  onClose: () => void;
  pending: boolean;
}) {
  const [v, setV] = useState<Row>(initial);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const used = Number(initial["obligations"] ?? 0) > 0;
  const options: Row[] =
    v["target_scope"] === "stage"
      ? d.stages
      : v["target_scope"] === "grade"
        ? d.grades
        : v["target_scope"] === "section"
          ? d.sections.map((s) => ({
              ...s,
              name: `${d.grades.find((g) => g["id"] === s["grade_id"])?.["name"] ?? ""} / ${s["name"]}`,
            }))
          : [];
  const ids = (v["target_ids"] as string[]) ?? [];
  const amount = Number(v["amount"]);
  const ok =
    String(v["name"] ?? "").trim().length >= 2 &&
    amount > 0 &&
    (v["target_scope"] === "school" || v["target_scope"] === "students" || ids.length > 0) &&
    (!v["available_from"] || !v["available_to"] || v["available_from"] <= v["available_to"]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{v["id"] ? "تعديل الرسوم الإضافية" : "إضافة رسوم إضافية"}</DialogTitle>
        </DialogHeader>
        {used && (
          <p className="rounded-lg bg-muted p-2 text-xs">
            لهذه الرسوم مستحقات قائمة: القيمة والنوع والفصل مقفلة.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="xf-type">نوع الرسوم</Label>
            <select
              id="xf-type"
              disabled={used}
              className={selectCls("w-full")}
              value={v["type_id"]}
              onChange={(e) => set("type_id", e.target.value)}
            >
              {d.types
                .filter((t) => t["active"] || t["id"] === v["type_id"])
                .map((t) => (
                  <option key={t["id"]} value={t["id"]}>
                    {t["name"]}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-name">اسم الرسوم</Label>
            <Input id="xf-name" value={v["name"]} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="xf-desc">الوصف</Label>
            <Input
              id="xf-desc"
              value={v["description"] ?? ""}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-amount">القيمة (ر.س)</Label>
            <Input
              id="xf-amount"
              type="number"
              min={0}
              step="0.01"
              disabled={used}
              value={v["amount"]}
              onChange={(e) => set("amount", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-mand">الإلزام</Label>
            <select
              id="xf-mand"
              className={selectCls("w-full")}
              value={v["mandatory"] ? "1" : "0"}
              onChange={(e) => set("mandatory", e.target.value === "1")}
            >
              <option value="1">إلزامية لكل المستهدفين</option>
              <option value="0">اختيارية (للطلاب المختارين)</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-rec">التكرار</Label>
            <select
              id="xf-rec"
              disabled={used}
              className={selectCls("w-full")}
              value={v["recurrence"]}
              onChange={(e) => set("recurrence", e.target.value)}
            >
              <option value="once">مرة واحدة</option>
              <option value="per_term">كل فصل دراسي</option>
            </select>
          </div>
          {v["recurrence"] === "once" && (
            <div className="space-y-1">
              <Label htmlFor="xf-term">الفصل الدراسي</Label>
              <select
                id="xf-term"
                disabled={used}
                className={selectCls("w-full")}
                value={String(v["term"] ?? 1)}
                onChange={(e) => set("term", Number(e.target.value))}
              >
                <option value="1">الفصل الأول</option>
                <option value="2">الفصل الثاني</option>
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="xf-due">تاريخ الاستحقاق</Label>
            <Input
              id="xf-due"
              type="date"
              value={v["due_date"] ?? ""}
              onChange={(e) => set("due_date", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-from">إتاحة الخدمة من</Label>
            <Input
              id="xf-from"
              type="date"
              value={v["available_from"] ?? ""}
              onChange={(e) => set("available_from", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-to">إتاحة الخدمة إلى</Label>
            <Input
              id="xf-to"
              type="date"
              value={v["available_to"] ?? ""}
              onChange={(e) => set("available_to", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="xf-scope">التخصيص</Label>
            <select
              id="xf-scope"
              className={selectCls("w-full")}
              value={v["target_scope"]}
              onChange={(e) =>
                setV((o) => ({
                  ...o,
                  target_scope: e.target.value,
                  target_ids: [],
                }))
              }
            >
              {Object.entries(SCOPE)
                .filter(([k]) => k !== "students")
                .map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
            </select>
          </div>
          {options.length > 0 && (
            <fieldset className="space-y-1 sm:col-span-2">
              <legend className="text-sm font-medium">اختر {SCOPE[v["target_scope"]]}</legend>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-lg border p-2">
                {options.map((o) => (
                  <label key={o["id"]} className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={ids.includes(o["id"])}
                      onChange={(e) =>
                        set(
                          "target_ids",
                          e.target.checked ? [...ids, o["id"]] : ids.filter((x) => x !== o["id"]),
                        )
                      }
                    />
                    {o["name"]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="xf-notes">ملاحظات</Label>
            <Input
              id="xf-notes"
              value={v["notes"] ?? ""}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
        </div>
        <Button
          disabled={!ok || pending}
          onClick={() =>
            onSave(
              used
                ? {
                    id: v["id"],
                    name: v["name"],
                    description: v["description"] ?? "",
                    mandatory: v["mandatory"],
                    due_date: v["due_date"] ?? "",
                    available_from: v["available_from"] ?? "",
                    available_to: v["available_to"] ?? "",
                    target_scope: v["target_scope"],
                    target_ids: ids,
                    notes: v["notes"] ?? "",
                  }
                : v,
            )
          }
        >
          حفظ
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function ApplyDialog({
  fee,
  onClose,
  onDone,
}: {
  fee: Row;
  onClose: () => void;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const p = useQuery({
    queryKey: [...SF_KEY, "extra-preview", fee["id"]],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_extra_preview", {
        _fee: fee["id"],
        _students: null,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  const rows = useMemo(() => (p.data?.["rows"] as Row[]) ?? [], [p.data]);
  const fresh = rows.filter((r) => Number(r["existing"]) === 0);
  const mandatory = !!fee["mandatory"];
  const targets = mandatory ? fresh.length : picked.length;
  const terms = Number(p.data?.["terms"] ?? 1);
  const apply = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("sf_extra_apply", {
        _fee: fee["id"],
        _students: mandatory ? null : picked,
      });
      if (error) throw error;
      return data as Row;
    },
    onSuccess: (r) => {
      toast.success(`أُنشئت ${r["obligations"]} مستحقات لـ${r["students"]} طالب`);
      onDone();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>معاينة تطبيق «{fee["name"]}»</DialogTitle>
        </DialogHeader>
        {p.isLoading ? (
          <LoadingState />
        ) : p.error ? (
          <ErrorState message={arabicError(p.error)} onRetry={() => p.refetch()} />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">المستهدفون</dt>
                <dd className="font-bold">{rows.length}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">لديهم المستحق مسبقًا</dt>
                <dd className="font-bold">{rows.length - fresh.length}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">سيُطبق على</dt>
                <dd className="font-bold">{targets}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">إجمالي المستحقات الجديدة</dt>
                <dd className="font-bold">{money(targets * terms * Number(fee["amount"]))}</dd>
              </div>
            </dl>
            {!mandatory && (
              <p className="text-xs text-muted-foreground">
                رسوم اختيارية: حدد الطلاب المشتركين فقط.
              </p>
            )}
            <div className="max-h-72 overflow-y-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs">
                  <tr>
                    {[...(mandatory ? [] : [""]), "الطالب", "الصف / الفصل", "الحالة"].map(
                      (h, i) => (
                        <th key={i} className="p-2 text-start">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const has = Number(r["existing"]) > 0;
                    return (
                      <tr key={r["student_id"]} className="border-t">
                        {!mandatory && (
                          <td className="p-2">
                            <input
                              type="checkbox"
                              aria-label={`اختيار ${r["name"]}`}
                              disabled={has}
                              checked={picked.includes(r["student_id"])}
                              onChange={(e) =>
                                setPicked((x) =>
                                  e.target.checked
                                    ? [...x, r["student_id"]]
                                    : x.filter((y) => y !== r["student_id"]),
                                )
                              }
                            />
                          </td>
                        )}
                        <td className="p-2">{r["name"]}</td>
                        <td className="p-2 text-xs">
                          {r["grade"]} / {r["section"]}
                        </td>
                        <td className="p-2 text-xs">{has ? "مطبق مسبقًا — لن يتكرر" : "جديد"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  لا يوجد طلاب نشطون ضمن التخصيص في هذا العام.
                </p>
              )}
            </div>
            <Button
              disabled={!targets || apply.isPending}
              onClick={async () => {
                if (await ask(`إنشاء مستحقات «${fee["name"]}» لـ${targets} طالب؟`, { ok: "تطبيق" }))
                  apply.mutate();
              }}
            >
              تطبيق الرسوم
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
