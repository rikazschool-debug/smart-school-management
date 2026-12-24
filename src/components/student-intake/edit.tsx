import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin, UserRound, Users } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { normPhone } from "@/lib/people-import";
import { arabicError } from "@/lib/session";
import {
  changedColumns,
  editIssues,
  localMobile,
  RELATIONS,
  type StudentEdit,
} from "@/lib/student-intake";
import { CountrySelect } from "./country-select";
import { Block, Field } from "./wizard";

type Link = {
  linkId: string;
  guardianId: string;
  hasLogin: boolean;
  before: Row;
  relBefore: string;
};
const str = (v: unknown) => (v == null ? "" : String(v));

/** Edits an existing student's own data, address and linked guardians. Only changed columns are written, through the same RLS rules as before. */
export function StudentEditDialog({
  student,
  statuses,
  onClose,
  onSaved,
}: {
  student: Row | null;
  statuses: readonly { value: string; label: string }[];
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  return (
    <Dialog
      open={!!student}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-h-[94vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
      >
        <DialogHeader>
          <DialogTitle>تعديل بيانات الطالب وولي الأمر</DialogTitle>
          <DialogDescription>{str(student?.["full_name"])}</DialogDescription>
        </DialogHeader>
        {student && (
          <Body
            key={str(student["id"])}
            id={str(student["id"])}
            statuses={statuses}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Body({
  id,
  statuses,
  onClose,
  onSaved,
}: {
  id: string;
  statuses: readonly { value: string; label: string }[];
  onClose: () => void;
  onSaved?: ((id: string) => void) | undefined;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["student-edit", id],
    gcTime: 0,
    queryFn: async () => {
      const s = await db.from("students").select("*").eq("id", id).single();
      if (s.error) throw s.error;
      const g = await db
        .from("student_guardians")
        .select(
          "id, relationship, guardians(id, user_id, full_name, national_id, phone, nationality)",
        )
        .eq("student_id", id)
        .order("created_at");
      if (g.error) throw g.error;
      return {
        student: s.data as Row,
        links: (g.data as Row[]).filter((l) => l["guardians"]),
      };
    },
  });
  // the form copies the record once, so it is shown only for a completed fresh read
  if (q.isPending || q.isFetching) return <LoadingState rows={4} />;
  if (q.isError)
    return <ErrorState message="تعذّر تحميل بيانات الطالب" onRetry={() => void q.refetch()} />;
  return (
    <Form
      key={q.dataUpdatedAt}
      statuses={statuses}
      student={q.data.student}
      links={q.data.links}
      onClose={onClose}
      onDone={() => {
        void qc.invalidateQueries();
        onSaved?.(id);
        onClose();
      }}
    />
  );
}

function Form({
  student,
  links,
  statuses,
  onClose,
  onDone,
}: {
  student: Row;
  statuses: readonly { value: string; label: string }[];
  links: Row[];
  onClose: () => void;
  onDone: () => void;
}) {
  const meta: Link[] = useMemo(
    () =>
      links.map((l) => ({
        linkId: str(l["id"]),
        guardianId: str(l["guardians"]["id"]),
        hasLogin: !!l["guardians"]["user_id"],
        before: l["guardians"] as Row,
        relBefore: str(l["relationship"]),
      })),
    [links],
  );
  const [f, setF] = useState<StudentEdit>(() => ({
    student: {
      full_name: str(student["full_name"]),
      display_name: str(student["display_name"]),
      name_en: str(student["name_en"]),
      national_id: str(student["national_id"]),
      birth_date: str(student["birth_date"]),
      gender: (["male", "female"].includes(str(student["gender"]))
        ? str(student["gender"])
        : "") as StudentEdit["student"]["gender"],
      nationality: str(student["nationality"]),
      email: str(student["email"]),
      csmart_no: str(student["csmart_no"]),
      status: str(student["status"]) || "active",
    },
    address: {
      street: str(student["addr_street"]),
      district: str(student["addr_district"]),
      city: str(student["addr_city"]),
      country: str(student["addr_country"]),
      short: str(student["addr_short"]),
    },
    guardians: links.map((l) => ({
      full_name: str(l["guardians"]["full_name"]),
      national_id: str(l["guardians"]["national_id"]),
      phone: normPhone(l["guardians"]["phone"]) ?? "",
      relationship: str(l["relationship"]) || "other",
      nationality: str(l["guardians"]["nationality"]),
    })),
  }));
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const issues = useMemo(() => editIssues(f), [f]);
  const err = (k: string) => (shown ? issues[k] : undefined);
  const setS = (p: Partial<StudentEdit["student"]>) =>
    setF((x) => ({ ...x, student: { ...x.student, ...p } }));
  const setA = (p: Partial<StudentEdit["address"]>) =>
    setF((x) => ({ ...x, address: { ...x.address, ...p } }));
  const setG = (i: number, p: Partial<StudentEdit["guardians"][number]>) =>
    setF((x) => ({
      ...x,
      guardians: x.guardians.map((g, j) => (j === i ? { ...g, ...p } : g)),
    }));

  async function save() {
    setShown(true);
    if (Object.keys(issues).length) {
      toast.error("صحّح الحقول المحددة أولًا");
      return;
    }
    setBusy(true);
    try {
      const sp = changedColumns(student, {
        full_name: f.student.full_name,
        display_name: f.student.display_name,
        name_en: f.student.name_en,
        national_id: f.student.national_id,
        birth_date: f.student.birth_date,
        gender: f.student.gender,
        nationality: f.student.nationality,
        email: f.student.email,
        csmart_no: f.student.csmart_no,
        status: f.student.status,
        addr_street: f.address.street,
        addr_district: f.address.district,
        addr_city: f.address.city,
        addr_country: f.address.country,
        addr_short: f.address.short.toUpperCase(),
      });
      let changed = 0;
      if (Object.keys(sp).length) {
        const r = await db.from("students").update(sp).eq("id", student["id"]);
        if (r.error) throw r.error;
        changed++;
      }
      for (const [i, m] of meta.entries()) {
        const g = f.guardians[i];
        if (!g) continue;
        const before = {
          ...m.before,
          phone: normPhone(m.before["phone"]) ?? m.before["phone"],
        };
        const gp = changedColumns(before, {
          full_name: g.full_name,
          phone: g.phone ? (normPhone(g.phone) ?? "") : "",
          nationality: g.nationality,
          ...(m.hasLogin ? {} : { national_id: g.national_id }),
        });
        if (Object.keys(gp).length) {
          const r = await db.from("guardians").update(gp).eq("id", m.guardianId);
          if (r.error) throw r.error;
          changed++;
        }
        if (g.relationship !== m.relBefore) {
          const r = await db
            .from("student_guardians")
            .update({ relationship: g.relationship })
            .eq("id", m.linkId);
          if (r.error) throw r.error;
          changed++;
        }
      }
      toast.success(changed ? "حُفظت التعديلات" : "لا توجد تعديلات للحفظ");
      onDone();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Block icon={<UserRound className="size-4" />} title="بيانات الطالب">
        <Field id="se-name" label="اسم الطالب" error={err("student.full_name")}>
          <Input
            id="se-name"
            value={f.student.full_name}
            aria-invalid={!!err("student.full_name")}
            onChange={(e) => setS({ full_name: e.target.value })}
          />
        </Field>
        <Field id="se-display" label="الاسم المعروض" error={err("student.display_name")}>
          <Input
            id="se-display"
            value={f.student.display_name}
            onChange={(e) => setS({ display_name: e.target.value })}
          />
        </Field>
        <Field id="se-en" label="الاسم بالإنجليزية" error={err("student.name_en")}>
          <Input
            id="se-en"
            dir="ltr"
            value={f.student.name_en}
            aria-invalid={!!err("student.name_en")}
            onChange={(e) => setS({ name_en: e.target.value })}
          />
        </Field>
        <Field id="se-nid" label="رقم الهوية" error={err("student.national_id")}>
          <Input
            id="se-nid"
            dir="ltr"
            inputMode="numeric"
            maxLength={10}
            value={f.student.national_id}
            aria-invalid={!!err("student.national_id")}
            onChange={(e) => setS({ national_id: e.target.value.replace(/\D/g, "") })}
          />
        </Field>
        <Field id="se-no" label="رقم الطالب" hint="ثابت ولا يمكن تغييره">
          <Input id="se-no" dir="ltr" value={str(student["student_no"]) || "—"} readOnly disabled />
        </Field>
        <Field id="se-birth" label="تاريخ الميلاد" error={err("student.birth_date")}>
          <Input
            id="se-birth"
            type="date"
            value={f.student.birth_date}
            onChange={(e) => setS({ birth_date: e.target.value })}
          />
        </Field>
        <Field id="se-gender" label="الجنس">
          <select
            id="se-gender"
            className={selectCls("w-full")}
            value={f.student.gender}
            onChange={(e) =>
              setS({
                gender: e.target.value as StudentEdit["student"]["gender"],
              })
            }
          >
            <option value="">غير محدد</option>
            <option value="male">ذكر</option>
            <option value="female">أنثى</option>
          </select>
        </Field>
        <Field
          id="se-nat"
          label="الجنسية"
          error={err("student.nationality")}
          hint="يُحدَّد منها التصنيف الضريبي للطالب تلقائيًا"
        >
          <CountrySelect
            id="se-nat"
            mode="nationality"
            value={f.student.nationality}
            onChange={(c) => setS({ nationality: c })}
            invalid={!!err("student.nationality")}
          />
        </Field>
        <Field id="se-email" label="البريد الإلكتروني" error={err("student.email")}>
          <Input
            id="se-email"
            dir="ltr"
            type="email"
            value={f.student.email}
            aria-invalid={!!err("student.email")}
            onChange={(e) => setS({ email: e.target.value })}
          />
        </Field>
        <Field id="se-csmart" label="رقم C-Smart" error={err("student.csmart_no")}>
          <Input
            id="se-csmart"
            dir="ltr"
            value={f.student.csmart_no}
            onChange={(e) => setS({ csmart_no: e.target.value })}
          />
        </Field>
        <Field id="se-status" label="الحالة">
          <select
            id="se-status"
            className={selectCls("w-full")}
            value={f.student.status}
            onChange={(e) => setS({ status: e.target.value })}
          >
            {statuses.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
            {!statuses.some((o) => o.value === f.student.status) && (
              <option value={f.student.status}>{f.student.status}</option>
            )}
          </select>
        </Field>
      </Block>
      {f.guardians.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          لا يوجد ولي أمر مرتبط بهذا الطالب. اربطه من زر «أولياء الأمور» في صف الطالب.
        </p>
      ) : (
        f.guardians.map((g, i) => (
          <Block
            key={meta[i]?.linkId ?? i}
            five
            icon={<Users className="size-4" />}
            title={f.guardians.length > 1 ? `بيانات ولي الأمر ${i + 1}` : "بيانات ولي الأمر"}
          >
            <Field
              id={`se-g${i}-name`}
              label="اسم ولي الأمر"
              error={err(`guardians.${i}.full_name`)}
            >
              <Input
                id={`se-g${i}-name`}
                value={g.full_name}
                aria-invalid={!!err(`guardians.${i}.full_name`)}
                onChange={(e) => setG(i, { full_name: e.target.value })}
              />
            </Field>
            <Field
              id={`se-g${i}-nid`}
              label="هوية ولي الأمر"
              error={err(`guardians.${i}.national_id`)}
              {...(meta[i]?.hasLogin ? { hint: "لا تُعدَّل لأنها رقم دخول ولي الأمر" } : {})}
            >
              <Input
                id={`se-g${i}-nid`}
                dir="ltr"
                inputMode="numeric"
                maxLength={10}
                disabled={!!meta[i]?.hasLogin}
                value={g.national_id}
                aria-invalid={!!err(`guardians.${i}.national_id`)}
                onChange={(e) => setG(i, { national_id: e.target.value.replace(/\D/g, "") })}
              />
            </Field>
            <Field id={`se-g${i}-phone`} label="جوال ولي الأمر" error={err(`guardians.${i}.phone`)}>
              <div dir="ltr" className="flex">
                <span className="grid shrink-0 place-items-center rounded-s-md border border-e-0 bg-muted px-3 font-mono text-sm text-muted-foreground">
                  966
                </span>
                <Input
                  id={`se-g${i}-phone`}
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={16}
                  placeholder="5xxxxxxxx"
                  className="rounded-s-none font-mono"
                  value={localMobile(g.phone)}
                  aria-invalid={!!err(`guardians.${i}.phone`)}
                  onChange={(e) => {
                    const d = localMobile(e.target.value);
                    setG(i, { phone: d ? "966" + d : "" });
                  }}
                />
              </div>
            </Field>
            <Field id={`se-g${i}-rel`} label="صلة القرابة">
              <select
                id={`se-g${i}-rel`}
                className={selectCls("w-full")}
                value={g.relationship}
                onChange={(e) => setG(i, { relationship: e.target.value })}
              >
                {RELATIONS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
                {!RELATIONS.some(([k]) => k === g.relationship) && (
                  <option value={g.relationship}>{g.relationship}</option>
                )}
              </select>
            </Field>
            <Field
              id={`se-g${i}-nat`}
              label="جنسية ولي الأمر"
              error={err(`guardians.${i}.nationality`)}
            >
              <CountrySelect
                id={`se-g${i}-nat`}
                mode="nationality"
                value={g.nationality}
                onChange={(c) => setG(i, { nationality: c })}
                invalid={!!err(`guardians.${i}.nationality`)}
              />
            </Field>
          </Block>
        ))
      )}
      {f.guardians.length > 0 && (
        <p className="text-xs text-muted-foreground">
          تعديل بيانات ولي الأمر يظهر عند جميع أبنائه المرتبطين به في المدرسة.
        </p>
      )}
      <Block five icon={<MapPin className="size-4" />} title="بيانات العنوان">
        <Field id="se-street" label="اسم الشارع">
          <Input
            id="se-street"
            value={f.address.street}
            onChange={(e) => setA({ street: e.target.value })}
          />
        </Field>
        <Field id="se-district" label="الحي">
          <Input
            id="se-district"
            value={f.address.district}
            onChange={(e) => setA({ district: e.target.value })}
          />
        </Field>
        <Field id="se-city" label="المدينة">
          <Input
            id="se-city"
            value={f.address.city}
            onChange={(e) => setA({ city: e.target.value })}
          />
        </Field>
        <Field id="se-country" label="الدولة" error={err("address.country")}>
          <CountrySelect
            id="se-country"
            mode="country"
            value={f.address.country}
            onChange={(c) => setA({ country: c })}
            invalid={!!err("address.country")}
          />
        </Field>
        <Field
          id="se-short"
          label="العنوان الوطني المختصر"
          error={err("address.short")}
          hint="4 أحرف ثم 4 أرقام، مثل RRRD2929"
        >
          <Input
            id="se-short"
            dir="ltr"
            maxLength={8}
            value={f.address.short}
            aria-invalid={!!err("address.short")}
            onChange={(e) => setA({ short: e.target.value.toUpperCase() })}
          />
        </Field>
      </Block>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>
          إلغاء
        </Button>
        <Button disabled={busy} onClick={() => void save()}>
          {busy ? "جارٍ الحفظ…" : "حفظ التعديلات"}
        </Button>
      </div>
    </div>
  );
}
