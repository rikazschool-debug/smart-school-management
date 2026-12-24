import { wafeqRecord, wafeqText } from "@/lib/wafeq-display";
import { WafeqSection as Card, WafeqEditor } from "./wafeq-ui";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { POLICY_LABELS, type PolicyCode } from "@/lib/wafeq-model";
import { POLICY_FIELDS, POLICY_CHOICES, makePolicyValue } from "@/lib/wafeq-policy";
import { POLICY_INFO } from "@/lib/wafeq-policy-info";
import { fmt } from "./shared";
import { wafeqNames } from "@/lib/wafeq-display";
export function WafeqPolicyForm({
  code,
  mapping,
  accounts,
  items,
  schoolId,
  disabled,
  onSave,
  open = false,
}: {
  open?: boolean;
  code: PolicyCode;
  mapping?: Record<string, unknown> | undefined;
  accounts: Record<string, unknown>[];
  items: Record<string, unknown>[];
  schoolId: string;
  disabled: boolean;
  onSave: (p: Record<string, unknown>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(wafeqRecord(mapping?.["value"]));
  const [decision, setDecision] = useState(
    String(wafeqRecord(mapping?.["value"])["decision"] ?? ""),
  );
  const [approved, setApproved] = useState(
    mapping?.["school_id"] === schoolId && mapping?.["approved"] === true,
  );
  const setError = (message: string) => toast.error(message, { duration: 5000, closeButton: true });
  const scopedMapping = mapping?.["school_id"] === schoolId ? mapping : undefined;
  const [effectiveFrom, setEffectiveFrom] = useState(
    String(scopedMapping?.["effective_from"] ?? ""),
  );
  const [effectiveTo, setEffectiveTo] = useState(String(scopedMapping?.["effective_to"] ?? ""));
  const update = (key: string, value: unknown) => {
    setValues((x) => ({ ...x, [key]: value }));
    setApproved(false);
  };
  return (
    <Card title={POLICY_LABELS[code]} defaultOpen={open}>
      <WafeqEditor title="تعديل القرار" disabled={disabled}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled || !schoolId) return;
            try {
              const value = makePolicyValue(code, values, decision);
              if (!decision.trim() && Object.keys(value).length === 1) return;
              if (
                (code === "D18" &&
                  approved &&
                  value["period_open"] === true &&
                  (!effectiveFrom || !effectiveTo)) ||
                (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo)
              ) {
                setError("حدد بداية ونهاية صالحتين للفترة المالية المفتوحة.");
                return;
              }
              void onSave({
                id: scopedMapping?.["id"] ?? null,
                school_id: schoolId,
                category: "policy",
                key: code,
                value,
                approved,
                effective_from: effectiveFrom || null,
                effective_to: effectiveTo || null,
              });
            } catch {
              setError("تحقق من خيارات السياسة ورمز العملة؛ لا تحفظ قيمًا غير صحيحة.");
            }
          }}
        >
          <p className="text-sm">{POLICY_INFO[code].description}</p>
          <p className="text-sm text-muted-foreground">
            الأثر المحاسبي: {POLICY_INFO[code].impact}
          </p>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-xs">
            <dt>العمليات المتأثرة</dt>
            <dd>{POLICY_INFO[code].operations.join("، ")}</dd>
            <dt>الاعتماديات</dt>
            <dd>
              {POLICY_INFO[code].dependencies.length
                ? POLICY_INFO[code].dependencies.map((k) => POLICY_LABELS[k]).join("، ")
                : "لا اعتماديات سياسة إضافية"}
            </dd>
            <dt>حالة الاعتماد المحفوظ</dt>
            <dd>
              {scopedMapping?.["approved"] === true
                ? "معتمد لهذه المدرسة"
                : mapping?.["approved"] === true && !scopedMapping
                  ? "سياسة عامة موروثة"
                  : "غير معتمد"}
            </dd>
            <dt>المستخدم المعتمد</dt>
            <dd dir="ltr" className="break-all">
              {String(mapping?.["approved_by"] ?? "—")}
            </dd>
            <dt>تاريخ الاعتماد</dt>
            <dd>{mapping?.["approved_at"] ? fmt(wafeqText(mapping["approved_at"])) : "—"}</dd>
          </dl>
          {POLICY_FIELDS[code].map((f) => (
            <label key={f.key} className="grid min-w-0 gap-1 text-sm">
              <span>{f.label}</span>
              {f.boolean ? (
                <select
                  className={SELECT}
                  disabled={disabled}
                  value={values[f.key] === true ? "true" : values[f.key] === false ? "false" : ""}
                  onChange={(e) =>
                    update(f.key, e.target.value === "" ? undefined : e.target.value === "true")
                  }
                >
                  <option value="">غير محدد</option>
                  <option value="true">نعم — يعتمد عند الحفظ</option>
                  <option value="false">لا</option>
                </select>
              ) : f.account || f.item ? (
                <select
                  className={SELECT}
                  disabled={disabled}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) => update(f.key, e.target.value)}
                >
                  <option value="">{f.item ? "جميع الأصناف" : "اختر حسابًا رسميًا محفوظًا"}</option>
                  {(f.item ? items : accounts).map((a) => (
                    <option
                      key={wafeqText(a["external_id"] ?? a["id"])}
                      value={wafeqText(a["external_id"] ?? a["id"])}
                    >
                      {wafeqNames(a).primary || wafeqText(a["external_id"] ?? a["id"])}
                    </option>
                  ))}
                </select>
              ) : f.choices ? (
                <select
                  className={SELECT}
                  disabled={disabled}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) => update(f.key, e.target.value)}
                >
                  <option value="">غير محدد</option>
                  {f.choices.map((v) => (
                    <option key={v} value={v}>
                      {POLICY_CHOICES[v] ?? v}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  disabled={disabled}
                  maxLength={120}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) => update(f.key, e.target.value)}
                />
              )}
            </label>
          ))}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              تاريخ بداية السريان
              <Input
                type="date"
                disabled={disabled}
                value={effectiveFrom}
                onChange={(e) => {
                  setEffectiveFrom(e.target.value);
                  setApproved(false);
                }}
              />
            </label>
            <label className="grid gap-1 text-sm">
              تاريخ نهاية السريان
              <Input
                type="date"
                disabled={disabled}
                value={effectiveTo}
                onChange={(e) => {
                  setEffectiveTo(e.target.value);
                  setApproved(false);
                }}
              />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            نص القرار وملاحظاته
            <textarea
              className="min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm"
              disabled={disabled}
              maxLength={2000}
              value={decision}
              onChange={(e) => {
                setDecision(e.target.value);
                setApproved(false);
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={disabled || !schoolId}
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            اعتماد المالك صراحة
          </label>
          <p className="text-xs text-muted-foreground">
            {!schoolId
              ? "اختر المدرسة أولًا"
              : !decision.trim() && Object.keys(values).length === 0
                ? "غير محدد / غير معتمد"
                : approved
                  ? "محدد للاعتماد عند الحفظ"
                  : "غير معتمد"}
          </p>
          <Button disabled={disabled || !schoolId} type="submit">
            حفظ القرار للمدرسة المحددة
          </Button>
        </form>
      </WafeqEditor>
    </Card>
  );
}
