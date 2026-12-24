const kindergarten = [
  "اللغة العربية",
  "الرياضيات",
  "اللغة الإنجليزية",
  "الحاسب الآلي",
  "الحلقة",
  "المناطق التعليمية",
  "اللعب في الخارج",
  "القراءة الجهرية",
  "اللقاء الأخير",
];
const primaryLower = [
  "التربية الإسلامية",
  "لغتي",
  "الرياضيات",
  "العلوم",
  "اللغة الإنجليزية",
  "التربية البدنية",
  "التربية الفنية",
  "المهارات الحياتية",
  "النشاط",
  "الحاسب الآلي (إثرائي)",
];
const primaryUpper = [
  "التربية الإسلامية",
  "لغتي",
  "الرياضيات",
  "العلوم",
  "اللغة الإنجليزية",
  "الدراسات الاجتماعية",
  "التربية البدنية",
  "التربية الفنية",
  "المهارات الحياتية",
  "النشاط",
  "الحاسب الآلي",
];
const secondaryFirst = [
  "قرآن وتفسير",
  "الرياضيات",
  "اللغة الإنجليزية",
  "التقنية الرقمية",
  "الأحياء",
  "الكيمياء",
  "الكفايات اللغوية (اللغة العربية)",
  "التفكير الناقد",
  "التربية الصحية",
  "الحديث",
  "المعرفة المالية",
  "دراسات اجتماعية",
  "التربية المهنية",
  "الفيزياء",
  "علم البيئة",
];
const secondarySecond = [
  "تاريخ",
  "اللغة الإنجليزية",
  "نشاط",
  "احياء",
  "فيزياء",
  "كفايات لغوية",
  "كيمياء",
  "رياضيات",
  "تقنية رقمية",
  "التربية الصحية والبدنية",
  "فنون",
  "توحيد",
];
const secondaryThird = [
  "رياضيات",
  "اللغة الإنجليزية",
  "فيزياء",
  "كيمياء",
  "مجال اختياري (مهارات إدارية)",
  "نشاط",
  "بحث ومصادر معلومات",
  "علوم ارض وفضاء",
  "تقنية رقمية",
  "تربية صحية وبدنية",
  "جغرافيا",
  "دراسات نفسية واجتماعية",
  "مواطنة رقمية",
  "مهارات حياتية",
  "فقه",
  "دراسات أدبية",
];

/** User-supplied choices only; selection creates no course, assignment or grade link. */
export const SUBJECT_PRESETS: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  "رياض الأطفال": { KG1: kindergarten, KG2: kindergarten, KG3: kindergarten },
  الابتدائية: {
    أول: primaryLower,
    ثاني: primaryLower,
    ثالث: primaryLower,
    رابع: primaryUpper,
    خامس: primaryUpper,
    سادس: primaryUpper,
  },
  المتوسطة: {
    أول: primaryUpper,
    ثاني: primaryUpper,
    ثالث: [...primaryUpper, "التفكير الناقد"],
  },
  الثانوية: {
    أول: secondaryFirst,
    ثاني: secondarySecond,
    ثالث: secondaryThird,
  },
};

export function subjectPresets(stage: string, grade: string): readonly string[] {
  return SUBJECT_PRESETS[stage]?.[grade] ?? [];
}
const ORDINALS: Record<string, string> = {
  اول: "أول",
  ثاني: "ثاني",
  ثالث: "ثالث",
  رابع: "رابع",
  خامس: "خامس",
  سادس: "سادس",
};
const plain = (s: string) => s.trim().replace(/[أإآ]/g, "ا").replace(/\s+/g, " ");

/** Maps a school's own stage/grade names (e.g. «المرحلة الابتدائية» / «اول ابتدائي») to the preset keys. */
export function presetKeys(
  stageName: string,
  gradeName: string,
): { stage: string; grade: string } | null {
  const st = plain(stageName);
  const stage = st.includes("رياض")
    ? "رياض الأطفال"
    : st.includes("ابتدائ")
      ? "الابتدائية"
      : st.includes("متوسط")
        ? "المتوسطة"
        : st.includes("ثانو")
          ? "الثانوية"
          : null;
  if (!stage) return null;
  const gr = plain(gradeName);
  if (stage === "رياض الأطفال") {
    const kg = gr.toUpperCase().match(/KG\s*([123])/);
    if (kg) return { stage, grade: `KG${kg[1]}` };
    const level = ["اول", "ثاني", "ثالث"].findIndex((o) =>
      gr.split(" ").some((w) => w.replace(/^ال/, "") === o),
    );
    return level >= 0 ? { stage, grade: `KG${level + 1}` } : null;
  }
  const word = gr
    .split(" ")
    .map((w) => w.replace(/^ال/, ""))
    .find((w) => ORDINALS[w]);
  return word ? { stage, grade: ORDINALS[word]! } : null;
}

export function subjectPresetsFor(stageName: string, gradeName: string): readonly string[] {
  const k = presetKeys(stageName, gradeName);
  return k ? subjectPresets(k.stage, k.grade) : [];
}
