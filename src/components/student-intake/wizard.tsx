import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BadgeCheck,
  Check,
  GraduationCap,
  MapPin,
  MessageCircle,
  UserRound,
  Users,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { autoSummary } from "@/components/guardian-quick-add";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { useYearStructure } from "@/components/year-structure";
import { formatAcademicYear } from "@/lib/academic-year";
import { autoAccounts } from "@/lib/accounts.functions";
import { countryName, nationalityName } from "@/lib/countries";
import { arabicError } from "@/lib/session";
import {
  addressLine,
  arabicToEnglishName,
  displayNameOf,
  genderLabel,
  intakeIssues,
  invoiceIssueText,
  INTAKE_CODE_MINUTES,
  localMobile,
  RELATIONS,
  relationLabel,
  TERM_CHOICES,
  termChoiceLabel,
  termsOf,
  trackLabel,
  type Intake,
} from "@/lib/student-intake";
import { sendStudentIntakeCode } from "@/lib/student-intake.functions";
import { issueSavedStudentInvoices } from "@/lib/wafeq-financial.functions";
import { CountrySelect } from "./country-select";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Form = Omit<Intake, "student" | "guardian"> & {
  student: Omit<Intake["student"], "gender"> & { gender: string };
  guardian: Omit<Intake["guardian"], "relationship"> & { relationship: string };
};
const STEPS = [
  "البيانات الأساسية",
  "تأكيد ولي الأمر",
  "البيانات الدراسية",
  "المراجعة والحفظ",
] as const;
const VERIFY_ERROR: Record<string, string> = {
  wrong: "الرمز غير صحيح",
  expired: "انتهت صلاحية الرمز، أعد الإرسال",
  locked: "تجاوزت عدد المحاولات، أعد إرسال رمز جديد",
  used: "استُخدم هذا التأكيد من قبل",
  not_sent: "لم تُرسل الرسالة، أعد الإرسال",
};

const empty = (schoolId: string): Form => ({
  schoolId,
  student: {
    full_name: "",
    display_name: "",
    name_en: "",
    national_id: "",
    birth_date: "",
    gender: "",
    nationality: "SA",
  },
  guardian: {
    full_name: "",
    national_id: "",
    phone: "",
    relationship: "father",
    nationality: "SA",
  },
  address: { street: "", district: "", city: "", country: "SA", short: "" },
});

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
export function Block({
  icon,
  title,
  five,
  children,
}: {
  icon: ReactNode;
  title: string;
  five?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-bold">
        <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
        {title}
      </h3>
      <div className={`grid gap-4 sm:grid-cols-2 ${five ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {children}
      </div>
    </section>
  );
}
/** Progress = finished steps out of all steps; every step shows the percentage reached once it is finished. */
function Stepper({ step }: { step: number }) {
  const pct = Math.round((Math.min(step, STEPS.length) / STEPS.length) * 100);
  return (
    <div dir="rtl" aria-label="تقدّم التسجيل" className="rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm font-bold">نسبة التقدّم</span>
        <span className="text-2xl font-bold text-primary" dir="ltr">
          {pct}%
        </span>
      </div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <ol className="mt-4 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? "step" : undefined}
            className="min-w-0 text-center"
          >
            <span
              className={`mx-auto grid size-8 place-items-center rounded-full text-sm font-bold ${i < step ? "bg-primary text-primary-foreground" : i === step ? "bg-primary/15 text-primary ring-2 ring-primary" : "bg-muted text-muted-foreground"}`}
            >
              {i < step ? <Check className="size-4" /> : i + 1}
            </span>
            <span
              className={`mt-1 block truncate text-xs ${i === step ? "font-bold text-foreground" : "text-muted-foreground"}`}
            >
              {s}
            </span>
            <span
              className={`block text-xs ${i < step ? "font-bold text-primary" : "text-muted-foreground"}`}
              dir="ltr"
            >
              {Math.round(((i + 1) / STEPS.length) * 100)}%
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b py-1.5 text-sm last:border-0">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className="min-w-0 break-words text-end font-medium">{v || "—"}</span>
    </div>
  );
}

/** New-student wizard: basic data → guardian WhatsApp confirmation → academic data → review and save. */
export function StudentIntakeWizard({
  schoolId,
  open,
  onClose,
}: {
  schoolId: string;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const send = useServerFn(sendStudentIntakeCode);
  const auto = useServerFn(autoAccounts);
  const issue = useServerFn(issueSavedStudentInvoices);
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(() => empty(schoolId));
  const [enTouched, setEnTouched] = useState(false);
  const [dnTouched, setDnTouched] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<{
    id: string;
    masked: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [year, setYear] = useState("");
  const [stage, setStage] = useState("");
  const [grade, setGrade] = useState("");
  const [section, setSection] = useState("");
  const [terms, setTerms] = useState("");
  const [due1, setDue1] = useState("");
  const [due2, setDue2] = useState("");
  const [done, setDone] = useState<{
    no: string;
    note: string;
    fees: string;
  } | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const issues = useMemo(() => intakeIssues(f), [f]);
  const err = (k: string) => (shown ? issues[k] : undefined);
  const setS = (p: Partial<Form["student"]>) =>
    setF((x) => ({ ...x, student: { ...x.student, ...p } }));
  const setG = (p: Partial<Form["guardian"]>) =>
    setF((x) => ({ ...x, guardian: { ...x.guardian, ...p } }));
  const setA = (p: Partial<Form["address"]>) =>
    setF((x) => ({ ...x, address: { ...x.address, ...p } }));

  const years = useQuery({
    queryKey: ["intake-years", schoolId],
    enabled: open && step >= 2,
    queryFn: async () => {
      const { data, error } = await db
        .from("academic_years")
        .select("id,name,status,is_current,start_date")
        .eq("school_id", schoolId)
        .eq("available", true)
        .in("status", ["current", "preparing"])
        .order("start_date");
      if (error) throw error;
      return data as Row[];
    },
  });
  useEffect(() => {
    if (!year && years.data?.length)
      setYear(
        String((years.data.find((y) => y["status"] === "current") ?? years.data[0])?.["id"] ?? ""),
      );
  }, [year, years.data]);
  const structure = useYearStructure(schoolId, year);
  const grades = (structure.data?.grades ?? []).filter((g) => g.stage_id === stage);
  const sections = useQuery({
    queryKey: ["intake-sections", schoolId, year, grade],
    enabled: !!year && !!grade,
    queryFn: async () => {
      const { data, error } = await db
        .from("sections")
        .select("id,name")
        .eq("school_id", schoolId)
        .eq("year_id", year)
        .eq("grade_id", grade)
        .order("name");
      if (error) throw error;
      return data as Row[];
    },
  });
  const due = useQuery({
    queryKey: ["intake-due", schoolId, year, grade],
    enabled: !!year && !!grade,
    queryFn: async () => {
      const { data, error } = await db.rpc("student_intake_due", {
        _school: schoolId,
        _year: year,
        _grade: grade,
      });
      if (error) throw error;
      return data as {
        priced: boolean;
        due1?: string | null;
        due2?: string | null;
      };
    },
  });
  const noSections = !!grade && sections.isSuccess && !sections.data.length;
  // each grade suggests its price dates once; the registrar's own entry is what gets saved
  useEffect(() => {
    if (due.data?.priced) {
      setDue1((v) => v || String(due.data.due1 ?? ""));
      setDue2((v) => v || String(due.data.due2 ?? ""));
    }
  }, [due.data]);
  const chosen = termsOf(terms);
  const dueReady = chosen.every((t) => !!(t === 1 ? due1 : due2));
  const academicReady =
    !!year && !!stage && !!grade && (!!section || noSections) && chosen.length > 0 && dueReady;
  const yearName = formatAcademicYear(years.data?.find((y) => y["id"] === year)?.["name"]);
  const stageName = structure.data?.stages.find((s) => s.id === stage)?.name ?? "";
  const gradeName = grades.find((g) => g.id === grade)?.name ?? "";
  const sectionName = sections.data?.find((s) => s["id"] === section)?.["name"] ?? "";
  const dueText = chosen
    .map((t) => `${t === 1 ? "الفصل الأول" : "الفصل الثاني"}: ${(t === 1 ? due1 : due2) || "—"}`)
    .join(" — ");

  function reset() {
    setStep(0);
    setF(empty(schoolId));
    setEnTouched(false);
    setDnTouched(false);
    setShown(false);
    setChallenge(null);
    setCode("");
    setWait(0);
    setYear("");
    setStage("");
    setGrade("");
    setSection("");
    setTerms("");
    setDue1("");
    setDue2("");
    setDone(null);
  }
  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function sendCode() {
    setShown(true);
    if (Object.keys(issues).length) return void toast.error("أكمل البيانات المطلوبة أولًا");
    setBusy(true);
    try {
      const r = await send({ data: f });
      if ("error" in r) return void toast.error(r.error);
      setChallenge({ id: r.challenge, masked: r.masked });
      setCode("");
      setWait(60);
      setStep(1);
      toast.success("أُرسلت البيانات ورمز التأكيد إلى واتساب ولي الأمر");
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    if (!challenge || code.length !== 6) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("student_intake_verify", {
        _challenge: challenge.id,
        _code: code,
      });
      if (error) throw error;
      const r = data as { ok?: boolean; error?: string; left?: number };
      if (r.ok) {
        setStep(2);
        return;
      }
      setCode("");
      toast.error(
        (VERIFY_ERROR[r.error ?? ""] ?? "تعذّر التحقق") +
          (r.error === "wrong" && r.left ? ` — المحاولات المتبقية: ${r.left}` : ""),
      );
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!challenge || !academicReady) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("student_intake_save", {
        _challenge: challenge.id,
        _year: year,
        _section: section || null,
        _terms: chosen,
        _due1: chosen.includes(1) ? due1 : null,
        _due2: chosen.includes(2) ? due2 : null,
      });
      if (error) throw error;
      const r = data as {
        student_id: string;
        student_no: string | null;
        fees: number;
      };
      let note = "";
      try {
        note = autoSummary(await auto({ data: { studentId: r.student_id } }));
      } catch (e) {
        note = `تعذّر تجهيز حسابات الدخول الآن: ${arabicError(e)}`;
      }
      let invoice = "";
      if (section && r.fees) {
        try {
          invoice = invoiceIssueText(await issue({ data: { studentId: r.student_id } }));
        } catch {
          invoice = "الفاتورة محفوظة، وتعذّر إرسالها إلى وافق الآن.";
        }
      }
      void qc.invalidateQueries();
      const fees = !section
        ? "لم يُسكَّن الطالب في شعبة، فلم تُنشأ رسومه بعد."
        : r.fees
          ? `أُنشئت رسوم ${r.fees === 2 ? "الفصلين" : "فصل واحد"} بتاريخ الاستحقاق المحدد.`
          : "لم تُنشأ رسوم لأن سعر هذا الصف غير معتمد؛ لم يُحفظ تاريخ الاستحقاق ولا اختيار الفصول.";
      setDone({
        no: r.student_no ?? "—",
        note,
        fees: [fees, invoice].filter(Boolean).join(" "),
      });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) close();
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-h-[94vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"
      >
        <DialogHeader>
          <DialogTitle>إضافة طالب جديد</DialogTitle>
          <DialogDescription>تُحفظ بيانات الطالب بعد تأكيد ولي الأمر عبر واتساب.</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-4 py-2 text-center">
            <Stepper step={STEPS.length} />
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
              <BadgeCheck className="size-8" />
            </span>
            <p className="text-lg font-bold">تم حفظ الطالب</p>
            <p className="text-sm text-muted-foreground">
              رقم الطالب:{" "}
              <span className="font-mono text-base font-bold text-foreground" dir="ltr">
                {done.no}
              </span>
            </p>
            <p className="text-sm">{done.fees}</p>
            {done.note && (
              <p className="whitespace-pre-line rounded-lg bg-muted p-3 text-start text-xs text-muted-foreground">
                {done.note}
              </p>
            )}
            <div className="flex justify-center gap-2">
              <Button variant="outline" onClick={reset}>
                إضافة طالب آخر
              </Button>
              <Button onClick={close}>إغلاق</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <Stepper step={step} />

            {step === 0 && (
              <div className="space-y-4">
                <Block icon={<UserRound className="size-4" />} title="بيانات الطالب">
                  <Field id="si-name" label="اسم الطالب" error={err("student.full_name")}>
                    <Input
                      id="si-name"
                      value={f.student.full_name}
                      aria-invalid={!!err("student.full_name")}
                      onChange={(e) => {
                        const v = e.target.value;
                        setS({
                          full_name: v,
                          ...(enTouched ? {} : { name_en: arabicToEnglishName(v) }),
                          ...(dnTouched ? {} : { display_name: displayNameOf(v) }),
                        });
                      }}
                    />
                  </Field>
                  <Field
                    id="si-display"
                    label="الاسم المعروض"
                    error={err("student.display_name")}
                    hint="يُكتب تلقائيًا من الاسم الأول والأخير ويمكن تعديله"
                  >
                    <Input
                      id="si-display"
                      value={f.student.display_name}
                      onChange={(e) => {
                        setDnTouched(e.target.value !== "");
                        setS({ display_name: e.target.value });
                      }}
                    />
                  </Field>
                  <Field
                    id="si-en"
                    label="الاسم بالإنجليزية"
                    error={err("student.name_en")}
                    hint="يُقترح تلقائيًا من الاسم العربي ويمكن تصحيحه"
                  >
                    <Input
                      id="si-en"
                      dir="ltr"
                      value={f.student.name_en}
                      aria-invalid={!!err("student.name_en")}
                      onChange={(e) => {
                        setEnTouched(e.target.value !== "");
                        setS({ name_en: e.target.value });
                      }}
                    />
                  </Field>
                  <Field id="si-nid" label="رقم الهوية" error={err("student.national_id")}>
                    <Input
                      id="si-nid"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={10}
                      value={f.student.national_id}
                      aria-invalid={!!err("student.national_id")}
                      onChange={(e) => setS({ national_id: e.target.value.replace(/\D/g, "") })}
                    />
                  </Field>
                  <Field
                    id="si-no"
                    label="رقم الطالب"
                    hint="يُولَّد تلقائيًا عند الحفظ ولا يمكن تغييره"
                  >
                    <Input id="si-no" value="تلقائي" readOnly disabled />
                  </Field>
                  <Field id="si-birth" label="تاريخ الميلاد" error={err("student.birth_date")}>
                    <Input
                      id="si-birth"
                      type="date"
                      value={f.student.birth_date}
                      aria-invalid={!!err("student.birth_date")}
                      onChange={(e) => setS({ birth_date: e.target.value })}
                    />
                  </Field>
                  <Field id="si-gender" label="الجنس" error={err("student.gender")}>
                    <select
                      id="si-gender"
                      className={selectCls("w-full")}
                      value={f.student.gender}
                      onChange={(e) => setS({ gender: e.target.value })}
                    >
                      <option value="">اختر</option>
                      <option value="male">ذكر</option>
                      <option value="female">أنثى</option>
                    </select>
                  </Field>
                  <Field id="si-nat" label="الجنسية" error={err("student.nationality")}>
                    <CountrySelect
                      id="si-nat"
                      mode="nationality"
                      value={f.student.nationality}
                      onChange={(c) => setS({ nationality: c })}
                      invalid={!!err("student.nationality")}
                    />
                  </Field>
                </Block>
                <Block icon={<Users className="size-4" />} title="بيانات ولي الأمر" five>
                  <Field id="si-gname" label="اسم ولي الأمر" error={err("guardian.full_name")}>
                    <Input
                      id="si-gname"
                      value={f.guardian.full_name}
                      aria-invalid={!!err("guardian.full_name")}
                      onChange={(e) => setG({ full_name: e.target.value })}
                    />
                  </Field>
                  <Field id="si-gnid" label="هوية ولي الأمر" error={err("guardian.national_id")}>
                    <Input
                      id="si-gnid"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={10}
                      value={f.guardian.national_id}
                      aria-invalid={!!err("guardian.national_id")}
                      onChange={(e) => setG({ national_id: e.target.value.replace(/\D/g, "") })}
                    />
                  </Field>
                  <Field
                    id="si-gphone"
                    label="جوال ولي الأمر"
                    error={err("guardian.phone")}
                    hint="يُرسل إليه رمز التأكيد عبر واتساب"
                  >
                    <div dir="ltr" className="flex">
                      <span className="grid shrink-0 place-items-center rounded-s-md border border-e-0 bg-muted px-3 font-mono text-sm text-muted-foreground">
                        966
                      </span>
                      <Input
                        id="si-gphone"
                        dir="ltr"
                        inputMode="numeric"
                        maxLength={16}
                        placeholder="5xxxxxxxx"
                        className="rounded-s-none font-mono"
                        value={localMobile(f.guardian.phone)}
                        aria-invalid={!!err("guardian.phone")}
                        onChange={(e) => {
                          const d = localMobile(e.target.value);
                          setG({ phone: d ? "966" + d : "" });
                        }}
                      />
                    </div>
                  </Field>
                  <Field id="si-grel" label="صلة القرابة" error={err("guardian.relationship")}>
                    <select
                      id="si-grel"
                      className={selectCls("w-full")}
                      value={f.guardian.relationship}
                      onChange={(e) => setG({ relationship: e.target.value })}
                    >
                      {RELATIONS.map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="si-gnat" label="جنسية ولي الأمر" error={err("guardian.nationality")}>
                    <CountrySelect
                      id="si-gnat"
                      mode="nationality"
                      value={f.guardian.nationality}
                      onChange={(c) => setG({ nationality: c })}
                      invalid={!!err("guardian.nationality")}
                    />
                  </Field>
                </Block>
                <Block icon={<MapPin className="size-4" />} title="بيانات العنوان" five>
                  <Field id="si-street" label="اسم الشارع" error={err("address.street")}>
                    <Input
                      id="si-street"
                      value={f.address.street}
                      onChange={(e) => setA({ street: e.target.value })}
                    />
                  </Field>
                  <Field id="si-district" label="الحي" error={err("address.district")}>
                    <Input
                      id="si-district"
                      value={f.address.district}
                      onChange={(e) => setA({ district: e.target.value })}
                    />
                  </Field>
                  <Field id="si-city" label="المدينة" error={err("address.city")}>
                    <Input
                      id="si-city"
                      value={f.address.city}
                      onChange={(e) => setA({ city: e.target.value })}
                    />
                  </Field>
                  <Field id="si-country" label="الدولة" error={err("address.country")}>
                    <CountrySelect
                      id="si-country"
                      mode="country"
                      value={f.address.country}
                      onChange={(c) => setA({ country: c })}
                      invalid={!!err("address.country")}
                    />
                  </Field>
                  <Field
                    id="si-short"
                    label="العنوان الوطني المختصر"
                    error={err("address.short")}
                    hint="4 أحرف ثم 4 أرقام، مثل RRRD2929"
                  >
                    <Input
                      id="si-short"
                      dir="ltr"
                      maxLength={8}
                      value={f.address.short}
                      aria-invalid={!!err("address.short")}
                      onChange={(e) =>
                        setA({
                          short: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                        })
                      }
                    />
                  </Field>
                </Block>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={close}>
                    إلغاء
                  </Button>
                  <Button disabled={busy} onClick={() => void sendCode()}>
                    <MessageCircle className="size-4" />
                    {busy ? "جارٍ الإرسال…" : "التالي: إرسال التأكيد لولي الأمر"}
                  </Button>
                </div>
              </div>
            )}

            {step === 1 && challenge && (
              <div className="space-y-5 rounded-xl border bg-card p-5 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                  <MessageCircle className="size-6" />
                </span>
                <div className="space-y-1">
                  <p className="font-bold">أُرسلت البيانات ورمز التأكيد إلى واتساب ولي الأمر</p>
                  <p className="text-sm text-muted-foreground">
                    الجوال{" "}
                    <span dir="ltr" className="font-mono">
                      {challenge.masked}
                    </span>{" "}
                    — صلاحية الرمز {INTAKE_CODE_MINUTES} دقائق
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="si-otp">رمز التأكيد</Label>
                  <div dir="ltr" className="flex justify-center">
                    <InputOTP
                      id="si-otp"
                      maxLength={6}
                      value={code}
                      onChange={setCode}
                      inputMode="numeric"
                      autoFocus
                    >
                      <InputOTPGroup>
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <InputOTPSlot key={i} index={i} />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                  <p className="text-center text-xs text-muted-foreground">
                    يظهر الرمز على جوال ولي الأمر فقط، ولا يظهر في واتساب ويب أو الأجهزة المرتبطة.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setChallenge(null);
                      setStep(0);
                    }}
                  >
                    تعديل البيانات
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || wait > 0}
                    onClick={() => void sendCode()}
                  >
                    {wait > 0 ? `إعادة الإرسال بعد ${wait} ث` : "إعادة إرسال الرمز"}
                  </Button>
                  <Button disabled={busy || code.length !== 6} onClick={() => void verify()}>
                    {busy ? "جارٍ التحقق…" : "تأكيد والمتابعة"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  تعديل البيانات يتطلب إرسال رمز جديد حتى يؤكد ولي الأمر البيانات المعدّلة.
                </p>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <Block icon={<GraduationCap className="size-4" />} title="البيانات الدراسية">
                  <Field
                    id="si-year"
                    label="العام الدراسي"
                    hint="العام الحالي المعتمد أو عام قيد التجهيز"
                  >
                    <select
                      id="si-year"
                      className={selectCls("w-full")}
                      value={year}
                      onChange={(e) => {
                        setYear(e.target.value);
                        setStage("");
                        setGrade("");
                        setSection("");
                      }}
                    >
                      <option value="">اختر</option>
                      {(years.data ?? []).map((y) => (
                        <option key={y["id"]} value={y["id"]}>
                          {formatAcademicYear(y["name"])}
                          {y["status"] === "current" ? " — الحالي" : " — جديد"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="si-stage" label="المرحلة الدراسية">
                    <select
                      id="si-stage"
                      className={selectCls("w-full")}
                      value={stage}
                      disabled={!year}
                      onChange={(e) => {
                        setStage(e.target.value);
                        setGrade("");
                        setSection("");
                      }}
                    >
                      <option value="">اختر</option>
                      {(structure.data?.stages ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="si-grade" label="الصف الدراسي">
                    <select
                      id="si-grade"
                      className={selectCls("w-full")}
                      value={grade}
                      disabled={!stage}
                      onChange={(e) => {
                        setGrade(e.target.value);
                        setSection("");
                        setDue1("");
                        setDue2("");
                      }}
                    >
                      <option value="">اختر</option>
                      {grades.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    id="si-section"
                    label="الشعبة"
                    {...(noSections
                      ? {
                          error: "لا توجد شعب لهذا الصف في العام المختار؛ سيُحفظ الطالب دون تسكين",
                        }
                      : {})}
                  >
                    <select
                      id="si-section"
                      className={selectCls("w-full")}
                      value={section}
                      disabled={!grade || noSections}
                      onChange={(e) => setSection(e.target.value)}
                    >
                      <option value="">اختر</option>
                      {(sections.data ?? []).map((s) => (
                        <option key={s["id"]} value={s["id"]}>
                          {s["name"]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="si-track" label="النوع" hint="من جنس الطالب المسجل في بياناته">
                    <Input id="si-track" value={trackLabel(f.student.gender)} readOnly disabled />
                  </Field>
                  <Field
                    id="si-terms"
                    label="الفصول الدراسية"
                    hint="تُحتسب رسوم الفصول المختارة فقط"
                  >
                    <select
                      id="si-terms"
                      className={selectCls("w-full")}
                      value={terms}
                      onChange={(e) => setTerms(e.target.value)}
                    >
                      <option value="">اختر</option>
                      {TERM_CHOICES.map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {chosen.includes(1) && (
                    <Field
                      id="si-due1"
                      label="تاريخ استحقاق الفصل الأول"
                      hint={
                        due.data?.priced === false
                          ? "لا يوجد سعر معتمد لهذا الصف بعد"
                          : "خاص بهذا الطالب"
                      }
                    >
                      <Input
                        id="si-due1"
                        type="date"
                        value={due1}
                        onChange={(e) => setDue1(e.target.value)}
                      />
                    </Field>
                  )}
                  {chosen.includes(2) && (
                    <Field
                      id="si-due2"
                      label="تاريخ استحقاق الفصل الثاني"
                      hint={
                        due.data?.priced === false
                          ? "لا يوجد سعر معتمد لهذا الصف بعد"
                          : "خاص بهذا الطالب"
                      }
                    >
                      <Input
                        id="si-due2"
                        type="date"
                        value={due2}
                        onChange={(e) => setDue2(e.target.value)}
                      />
                    </Field>
                  )}
                </Block>
                {year && structure.isSuccess && !structure.data.stages.length && (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                    لم تُهيّأ المراحل والصفوف لهذه المدرسة في العام المختار.
                  </p>
                )}
                <div className="flex justify-end">
                  <Button disabled={!academicReady} onClick={() => setStep(3)}>
                    التالي: مراجعة البيانات
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <section className="rounded-xl border bg-card p-4">
                    <h3 className="mb-2 text-sm font-bold">الطالب</h3>
                    <Line k="الاسم" v={f.student.full_name} />
                    <Line k="الاسم المعروض" v={f.student.display_name} />
                    <Line k="الاسم بالإنجليزية" v={f.student.name_en} />
                    <Line k="رقم الهوية" v={f.student.national_id} />
                    <Line k="رقم الطالب" v="يُولَّد عند الحفظ" />
                    <Line k="تاريخ الميلاد" v={f.student.birth_date} />
                    <Line k="الجنس" v={genderLabel(f.student.gender)} />
                    <Line k="الجنسية" v={nationalityName(f.student.nationality)} />
                  </section>
                  <section className="rounded-xl border bg-card p-4">
                    <h3 className="mb-2 text-sm font-bold">ولي الأمر</h3>
                    <Line k="الاسم" v={f.guardian.full_name} />
                    <Line k="رقم الهوية" v={f.guardian.national_id} />
                    <Line k="الجوال" v={f.guardian.phone} />
                    <Line k="صلة القرابة" v={relationLabel(f.guardian.relationship)} />
                    <Line k="الجنسية" v={nationalityName(f.guardian.nationality)} />
                    <p className="mt-2 flex items-center gap-1 text-xs text-primary">
                      <BadgeCheck className="size-3.5" />
                      أكّد ولي الأمر البيانات برمز واتساب
                    </p>
                  </section>
                  <section className="rounded-xl border bg-card p-4">
                    <h3 className="mb-2 text-sm font-bold">العنوان</h3>
                    <Line k="الشارع" v={f.address.street} />
                    <Line k="الحي" v={f.address.district} />
                    <Line k="المدينة" v={f.address.city} />
                    <Line k="الدولة" v={countryName(f.address.country)} />
                    <Line k="العنوان المختصر" v={f.address.short} />
                    <Line k="العنوان كاملًا" v={addressLine(f.address)} />
                  </section>
                  <section className="rounded-xl border bg-card p-4">
                    <h3 className="mb-2 text-sm font-bold">البيانات الدراسية</h3>
                    <Line k="العام الدراسي" v={yearName} />
                    <Line k="المرحلة" v={stageName} />
                    <Line k="الصف" v={gradeName} />
                    <Line k="الشعبة" v={sectionName || "دون تسكين"} />
                    <Line k="النوع" v={trackLabel(f.student.gender)} />
                    <Line k="الفصول" v={termChoiceLabel(terms)} />
                    <Line k="تاريخ الاستحقاق" v={dueText} />
                  </section>
                </div>
                <div className="flex justify-between gap-2">
                  <Button variant="ghost" disabled={busy} onClick={() => setStep(2)}>
                    رجوع للبيانات الدراسية
                  </Button>
                  <Button disabled={busy} onClick={() => void save()}>
                    {busy ? "جارٍ الحفظ…" : "حفظ الطالب"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
