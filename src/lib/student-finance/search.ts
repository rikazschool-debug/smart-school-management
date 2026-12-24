export type StudentSearchIdentity = {
  id: string;
  full_name: string;
  student_no: string | null;
  csmart_no: string | null;
  is_synthetic: boolean;
};

const normalizeDigits = (value: string) =>
  value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
export const normalizeStudentSearch = (value: string) =>
  normalizeDigits(value)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\s+-]/g, "")
    .replace(/^(00966|966|0)(?=5)/, "");

/** An exact Rikaz number wins over incidental identity/phone substring matches. Leading zeros stay significant. */
export function exactStudentNumbers(query: string, students: StudentSearchIdentity[]) {
  const text = normalizeDigits(query.trim());
  return text
    ? students.filter(
        (student) => student.student_no !== null && normalizeDigits(student.student_no) === text,
      )
    : [];
}

export function studentSearchMatches(
  query: string,
  studentId: unknown,
  students: StudentSearchIdentity[],
  index: Record<string, string>,
  fallback: unknown[],
) {
  const text = normalizeStudentSearch(query.trim());
  if (!text) return true;
  const exact = exactStudentNumbers(query, students);
  if (exact.length) return exact.some((student) => student.id === String(studentId));
  const student = students.find((row) => row.id === String(studentId));
  const hay = normalizeStudentSearch(
    [
      index[String(studentId)] ?? "",
      student?.student_no ?? "",
      student?.full_name ?? "",
      student?.csmart_no ?? "",
      ...fallback.map((value) => String(value ?? "")),
    ].join(" "),
  );
  return hay.includes(text);
}
