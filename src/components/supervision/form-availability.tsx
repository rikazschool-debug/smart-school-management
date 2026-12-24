import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Save, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { tl } from "@/i18n";
import type { SvForm, SvMe } from "./model";

type Access = {
  configured: boolean;
  school_ids: string[];
  create_roles: string[];
  review_role: string;
  approve_role: string;
  rev: number;
  updated_at: string | null;
};
const fillRoles = [
  ["supervisor", "المشرف"],
  ["principal", "مدير المدرسة"],
  ["dept_head", "رئيس القسم"],
  ["teacher", "المعلم"],
] as const;
const reviewRoles = [
  ["principal", "مدير المدرسة"],
  ["org_owner", "مدير النظام"],
  ["delegate", "المفوض بالاعتماد"],
] as const;

export function FormAvailability({ f, me, onSaved }: { f: SvForm; me: SvMe; onSaved: () => void }) {
  const q = useQuery({
    queryKey: ["sv-form-access", f.id],
    queryFn: async () => {
      const r = await db.rpc("sv_form_access_get", { _form: f.id });
      if (r.error) throw r.error;
      return r.data as unknown as Access;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  return (
    <AvailabilityEditor
      key={`${f.id}-${q.data.rev}`}
      f={f}
      me={me}
      initial={q.data}
      onSaved={async () => {
        await q.refetch();
        onSaved();
      }}
    />
  );
}

function AvailabilityEditor({
  f,
  me,
  initial,
  onSaved,
}: {
  f: SvForm;
  me: SvMe;
  initial: Access;
  onSaved: () => void;
}) {
  const schools = me.schools.filter((s) => !f.school_id || s.id === f.school_id);
  const [selected, setSelected] = useState(initial.configured ? initial.school_ids : []);
  const [fill, setFill] = useState(initial.create_roles);
  const [review, setReview] = useState(initial.review_role);
  const [approve, setApprove] = useState(initial.approve_role);
  const [busy, setBusy] = useState(false);
  const toggle = (values: string[], value: string) =>
    values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
  async function save() {
    setBusy(true);
    try {
      const r = await db.rpc("sv_form_access_save", {
        _form: f.id,
        _rev: initial.rev,
        _schools: selected,
        _create: fill,
        _review: review,
        _approve: approve,
      });
      if (r.error) throw r.error;
      toast.success(tl("حُفظت إتاحة النموذج"));
      await onSaved();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={tl("إتاحة النموذج للمدارس")} className="space-y-4 border-y py-4">
      <h3 className="font-bold">{tl("إتاحة النموذج للمدارس")}</h3>
      {initial.configured && (
        <p role="status" className="flex items-center gap-2 text-sm text-success">
          <CheckCircle2 className="size-4" />
          {tl("الإتاحة محفوظة")}
        </p>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{tl("المدارس التي تستخدم النموذج")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {schools.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label={s.name}
                checked={selected.includes(s.id)}
                onCheckedChange={() => setSelected(toggle(selected, s.id))}
                disabled={busy}
              />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{tl("من يعبّئ النموذج")}</legend>
        <div className="flex flex-wrap gap-4">
          {fillRoles.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label={`${tl("تعبئة")}: ${tl(label)}`}
                checked={fill.includes(k)}
                onCheckedChange={() => setFill(toggle(fill, k))}
                disabled={busy}
              />
              {tl(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["review", tl("من يراجع النموذج"), review, setReview, reviewRoles],
            [
              "approve",
              tl("من يعتمد النموذج"),
              approve,
              setApprove,
              f.spec.approve === "none" ? ([["none", "لا يوجد اعتماد"]] as const) : reviewRoles,
            ],
          ] as const
        ).map(([key, label, value, setter, options]) => (
          <label key={key} className="text-sm">
            {label}
            <select
              aria-label={label}
              className={selectCls("mt-1 w-full")}
              value={value}
              onChange={(e) => setter(e.target.value)}
              disabled={busy}
            >
              {options.map(([k, text]) => (
                <option key={k} value={k}>
                  {tl(text)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <Button disabled={busy || !selected.length || !fill.length} onClick={save}>
        <Save className="size-4" />
        {tl("حفظ الإتاحة")}
      </Button>
    </section>
  );
}
