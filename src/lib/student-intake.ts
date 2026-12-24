// New-student intake (client-safe): validation, Arabic → English name suggestion and the WhatsApp confirmation parameters.
import { z } from "zod";
import { countryName, isCountryCode, nationalityName } from "./countries";
import { normPhone } from "./people-import";

/** Utility template: the registered data only, never the code. */
export const INTAKE_TEMPLATE = "rikaz_student_intake_confirm";
/** Authentication template: the confirmation code only, as its single variable. */
export const INTAKE_OTP_TEMPLATE = "rikaz_student_intake_otp";
/** Variables of the approved data template, in order. */
export const INTAKE_TEMPLATE_PARAMS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;
export const INTAKE_CODE_MINUTES = 10;
/** Which terms' tuition the new student is charged for. */
export const TERM_CHOICES = [
  ["both", "فصلان دراسيان", [1, 2]],
  ["first", "فصل واحد — الفصل الأول", [1]],
  ["second", "فصل واحد — الفصل الثاني", [2]],
] as const;
export const termsOf = (choice: string): number[] => [
  ...(TERM_CHOICES.find(([k]) => k === choice)?.[2] ?? []),
];
export const termChoiceLabel = (choice: string) =>
  TERM_CHOICES.find(([k]) => k === choice)?.[1] ?? "";
/** «النوع» follows the student's registered gender. */
export const trackLabel = (gender: string) =>
  gender === "male" ? "بنين" : gender === "female" ? "بنات" : "";

export const RELATIONS = [
  ["father", "أب"],
  ["mother", "أم"],
  ["brother", "أخ"],
  ["sister", "أخت"],
  ["other", "أخرى"],
] as const;
export const relationLabel = (v: string) => RELATIONS.find(([k]) => k === v)?.[1] ?? v;
export const genderLabel = (v: string) => (v === "male" ? "ذكر" : v === "female" ? "أنثى" : "");

const nid = z
  .string()
  .trim()
  .regex(/^[12]\d{9}$/, "رقم الهوية يتكون من 10 أرقام ويبدأ بـ 1 أو 2");
const country = z.string().refine(isCountryCode, "اختر من القائمة");
const text = (max: number) => z.string().trim().max(max);

export const intakeSchema = z
  .object({
    schoolId: z.string().uuid(),
    student: z.object({
      full_name: text(120).min(5, "اكتب اسم الطالب كاملًا"),
      display_name: text(80),
      name_en: text(120).regex(/^[A-Za-z .'-]*$/, "الاسم بالإنجليزية بحروف لاتينية فقط"),
      national_id: nid,
      birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "حدّد تاريخ الميلاد"),
      gender: z.enum(["male", "female"], { message: "حدّد الجنس" }),
      nationality: country,
    }),
    guardian: z.object({
      full_name: text(120).min(5, "اكتب اسم ولي الأمر كاملًا"),
      national_id: nid,
      phone: z.string().refine((p) => !!normPhone(p), "اكتب 9 أرقام تبدأ بـ 5 بعد 966"),
      relationship: z.enum(["father", "mother", "brother", "sister", "other"]),
      nationality: country,
    }),
    address: z.object({
      street: text(120),
      district: text(80),
      city: text(80),
      country: z.string().refine((c) => c === "" || isCountryCode(c), "اختر من القائمة"),
      short: text(8).regex(/^([A-Za-z]{4}\d{4})?$/, "العنوان الوطني المختصر: 4 أحرف ثم 4 أرقام"),
    }),
  })
  .refine((v) => v.student.national_id !== v.guardian.national_id, {
    message: "هوية ولي الأمر لا تطابق هوية الطالب",
    path: ["guardian", "national_id"],
  })
  .refine((v) => v.student.birth_date <= new Date().toISOString().slice(0, 10), {
    message: "تاريخ الميلاد في المستقبل",
    path: ["student", "birth_date"],
  });
export type Intake = z.infer<typeof intakeSchema>;

/** Editing an existing record: same rules as intake, but data older records never had (ID, birth date, gender, nationality) may stay empty. */
const optNid = z
  .string()
  .trim()
  .regex(/^([12]\d{9})?$/, "رقم الهوية يتكون من 10 أرقام ويبدأ بـ 1 أو 2");
const optCountry = z.string().refine((c) => c === "" || isCountryCode(c), "اختر من القائمة");
export const studentEditSchema = z
  .object({
    student: z.object({
      full_name: text(120).min(5, "اكتب اسم الطالب كاملًا"),
      display_name: text(80),
      name_en: text(120).regex(/^[A-Za-z .'-]*$/, "الاسم بالإنجليزية بحروف لاتينية فقط"),
      national_id: optNid,
      birth_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "تاريخ غير صحيح"),
      gender: z.enum(["", "male", "female"]),
      nationality: optCountry,
      csmart_no: text(20),
      status: z.string().min(1),
      email: z
        .string()
        .trim()
        .max(255)
        .refine((e) => e === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "بريد غير صحيح"),
    }),
    address: z.object({
      street: text(120),
      district: text(80),
      city: text(80),
      country: optCountry,
      short: text(8).regex(/^([A-Za-z]{4}\d{4})?$/, "العنوان الوطني المختصر: 4 أحرف ثم 4 أرقام"),
    }),
    guardians: z.array(
      z.object({
        full_name: text(120).min(5, "اكتب اسم ولي الأمر كاملًا"),
        national_id: optNid,
        phone: z
          .string()
          .refine((p) => p === "" || !!normPhone(p), "اكتب 9 أرقام تبدأ بـ 5 بعد 966"),
        relationship: z.string().min(1),
        nationality: optCountry,
      }),
    ),
  })
  .superRefine((v, ctx) => {
    const ids = v.guardians.map((g) => g.national_id).filter(Boolean);
    v.guardians.forEach((g, i) => {
      if (g.national_id && g.national_id === v.student.national_id)
        ctx.addIssue({
          code: "custom",
          message: "هوية ولي الأمر لا تطابق هوية الطالب",
          path: ["guardians", i, "national_id"],
        });
      if (g.national_id && ids.indexOf(g.national_id) !== i)
        ctx.addIssue({
          code: "custom",
          message: "رقم هوية مكرر بين أولياء الأمور",
          path: ["guardians", i, "national_id"],
        });
    });
    if (v.student.birth_date && v.student.birth_date > new Date().toISOString().slice(0, 10))
      ctx.addIssue({
        code: "custom",
        message: "تاريخ الميلاد في المستقبل",
        path: ["student", "birth_date"],
      });
  });
export type StudentEdit = z.infer<typeof studentEditSchema>;
export function editIssues(v: unknown): Record<string, string> {
  const r = studentEditSchema.safeParse(v);
  const out: Record<string, string> = {};
  if (!r.success)
    for (const i of r.error.issues) {
      const k = i.path.join(".");
      if (!out[k]) out[k] = i.message;
    }
  return out;
}
/** Only the columns whose value changed, so an edit never rewrites (or re-triggers checks on) untouched data; empty text is saved as null. */
export function changedColumns(
  before: Record<string, unknown>,
  after: Record<string, string>,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(after)) {
    const next = v.trim() === "" ? null : v.trim();
    if (((before[k] as string | null | undefined) ?? null) !== next) out[k] = next;
  }
  return out;
}

/** First validation message with its field path («student.full_name»), or null when the data is complete. */
export function intakeIssues(v: unknown): Record<string, string> {
  const r = intakeSchema.safeParse(v);
  const out: Record<string, string> = {};
  if (!r.success)
    for (const i of r.error.issues) {
      const k = i.path.join(".");
      if (!out[k]) out[k] = i.message;
    }
  return out;
}

export function addressLine(a: Intake["address"]): string {
  return [a.street, a.district, a.city, countryName(a.country), a.short.toUpperCase()]
    .map((x) => x.trim())
    .filter(Boolean)
    .join("، ");
}

/** Template values in INTAKE_TEMPLATE_PARAMS order; WhatsApp rejects empty values, so blanks become «—». */
export function intakeTemplateParams(v: Intake, school: string): Record<string, string> {
  const vals = [
    v.guardian.full_name,
    school,
    v.student.full_name,
    v.student.national_id,
    v.student.birth_date,
    genderLabel(v.student.gender),
    nationalityName(v.student.nationality),
    v.guardian.national_id,
    relationLabel(v.guardian.relationship),
    addressLine(v.address),
  ];
  return Object.fromEntries(
    INTAKE_TEMPLATE_PARAMS.map((k, i) => [k, (vals[i] ?? "").replace(/\s+/g, " ").trim() || "—"]),
  );
}

/** Same formula as SQL student_intake_verify: sha256(«id:code») in hex. */
export async function intakeCodeHash(id: string, code: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}:${code}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

const NAMES: Record<string, string> = {
  محمد: "Mohammed",
  أحمد: "Ahmed",
  احمد: "Ahmed",
  علي: "Ali",
  عمر: "Omar",
  عثمان: "Othman",
  خالد: "Khalid",
  سعد: "Saad",
  سعيد: "Saeed",
  سعود: "Saud",
  فهد: "Fahad",
  فيصل: "Faisal",
  سلمان: "Salman",
  سليمان: "Sulaiman",
  سلطان: "Sultan",
  ناصر: "Nasser",
  نايف: "Naif",
  تركي: "Turki",
  بندر: "Bandar",
  ماجد: "Majed",
  مشعل: "Mishal",
  منصور: "Mansour",
  يوسف: "Yousef",
  إبراهيم: "Ibrahim",
  ابراهيم: "Ibrahim",
  إسماعيل: "Ismail",
  اسماعيل: "Ismail",
  يحيى: "Yahya",
  زكريا: "Zakaria",
  موسى: "Mousa",
  عيسى: "Issa",
  داود: "Dawood",
  صالح: "Saleh",
  حسن: "Hassan",
  حسين: "Hussain",
  حمد: "Hamad",
  حامد: "Hamed",
  حمود: "Hamoud",
  طلال: "Talal",
  طارق: "Tariq",
  زياد: "Ziyad",
  ياسر: "Yasser",
  وليد: "Waleed",
  هاني: "Hani",
  مازن: "Mazen",
  رائد: "Raed",
  فاطمة: "Fatimah",
  عائشة: "Aisha",
  مريم: "Maryam",
  سارة: "Sarah",
  ساره: "Sarah",
  نورة: "Norah",
  نوره: "Norah",
  نور: "Noor",
  ريم: "Reem",
  لمى: "Lama",
  ليان: "Layan",
  لين: "Leen",
  لينا: "Lina",
  جوري: "Joury",
  جنى: "Jana",
  جود: "Jood",
  هيفاء: "Haifa",
  هند: "Hind",
  منى: "Mona",
  أمل: "Amal",
  رنا: "Rana",
  رزان: "Razan",
  شهد: "Shahad",
  غادة: "Ghada",
  دانة: "Dana",
  ريما: "Reema",
  وسن: "Wasan",
  وريف: "Wareef",
  ولاء: "Walaa",
  نزيهة: "Nazeeha",
  ميس: "Mais",
  قمر: "Qamar",
  شام: "Sham",
  صبا: "Saba",
  جوان: "Jwan",
  شيخة: "Shaikha",
  كيان: "Kayan",
  عبدالله: "Abdullah",
  رحمن: "Rahman",
  عزيز: "Aziz",
  ملك: "Malik",
  كريم: "Kareem",
  رحيم: "Raheem",
  لطيف: "Lateef",
  محسن: "Mohsen",
  مجيد: "Majeed",
  وهاب: "Wahab",
  إله: "Elah",
  رزاق: "Razzaq",
  هادي: "Hadi",
  قادر: "Qader",
  سلام: "Salam",
  جبار: "Jabbar",
  غني: "Ghani",
  خالق: "Khaliq",
  حميد: "Hameed",
  رؤوف: "Raouf",
  قحطاني: "Qahtani",
  عتيبي: "Otaibi",
  غامدي: "Ghamdi",
  زهراني: "Zahrani",
  شهري: "Shehri",
  دوسري: "Dosari",
  مالكي: "Malki",
  حربي: "Harbi",
  مطيري: "Mutairi",
  شمراني: "Shamrani",
  عنزي: "Anazi",
  عسيري: "Asiri",
  عمري: "Amri",
  سبيعي: "Subaie",
  شمري: "Shammari",
  بقمي: "Buqami",
  جهني: "Juhani",
  بلوي: "Balawi",
  يامي: "Yami",
  رشيدي: "Rashidi",
  الله: "Allah",
  بن: "bin",
  بنت: "bint",
  آل: "Al",
  ابو: "Abu",
  أبو: "Abu",
};
const LETTERS: Record<string, string> = {
  ا: "a",
  أ: "a",
  إ: "i",
  آ: "aa",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "j",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "q",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  ة: "ah",
  و: "w",
  ي: "y",
  ى: "a",
  ء: "",
  ئ: "e",
  ؤ: "o",
};
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
function word(w: string): string {
  const hit = NAMES[w];
  if (hit) return hit;
  if (/^عبدال/.test(w) && w.length > 5) return "Abdul" + word(w.slice(5)).toLowerCase();
  if (w.startsWith("ال") && w.length > 3) return "Al" + word(w.slice(2)).toLowerCase();
  const chars = [...w];
  return cap(
    chars
      .map((c, i) =>
        c === "و" && i > 0 && i < chars.length - 1
          ? "o"
          : c === "ي" && i > 0
            ? "i"
            : (LETTERS[c] ?? ""),
      )
      .join(""),
  );
}
/** Suggested display name: first and last name («عبد الله» and «آل/أبو/بن X» stay together). */
export function displayNameOf(full: string): string {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return w.join(" ");
  const first = w[0] === "عبد" && w.length > 2 ? `${w[0]} ${w[1]}` : w[0]!;
  const prev = w[w.length - 2]!,
    last =
      ["آل", "ال", "أبو", "ابو", "بن"].includes(prev) && w.length > 2
        ? `${prev} ${w[w.length - 1]}`
        : w[w.length - 1]!;
  return first === last || first.endsWith(last) ? first : `${first} ${last}`;
}
/** The 9 digits typed after the fixed 966 prefix; a pasted 05…, 5…, 966… or 00966… number is reduced to them. */
export function localMobile(input: string): string {
  let d = input.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("966")) d = d.slice(3);
  return d.replace(/^0+/, "").slice(0, 9);
}
/** A suggested Latin spelling of an Arabic name; the registrar can correct it before sending. */
export function arabicToEnglishName(name: string): string {
  return name
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/عبد\s+ال/g, "عبدال")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word)
    .filter(Boolean)
    .join(" ");
}

/** What the registrar reads after saving about the student's Wafeq invoice. */
export type InvoiceIssue = {
  state: "sent" | "held" | "closed" | "year_not_approved" | "waiting_authority" | "none";
  total: number;
  sent: number;
};
export function invoiceIssueText(r: InvoiceIssue): string {
  switch (r.state) {
    case "sent":
      return `صدرت فاتورة الطالب في وافق تلقائيًا (${r.sent} من ${r.total}).`;
    case "held":
      return `أُرسل ${r.sent} من ${r.total} من فواتير الطالب إلى وافق، والباقي موقوف للمراجعة في عمليات وافق.`;
    case "closed":
      return "الفاتورة محفوظة ولم تُرسل إلى وافق: إرسال الفواتير مغلق حاليًا.";
    case "year_not_approved":
      return "الفاتورة محفوظة ولم تُرسل إلى وافق: العام الدراسي غير معتمد للإرسال.";
    case "waiting_authority":
      return "الفاتورة محفوظة ولم تُرسل إلى وافق: من فتح الإرسال لم يعد مخوّلًا بخدمة وافق.";
    case "none":
      return "";
  }
}
