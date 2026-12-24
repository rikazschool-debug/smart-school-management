/** Explicitly identified test records, never inferred from a person's name. */
export const MATCHING_TEST_STUDENTS = [
  "5a055a4b-ec58-4286-8806-666fdded1f57",
  "630090f1-9b34-45bd-8295-f7500a9ee55c",
] as const;

export function incompleteMatchingTestRecords(
  records: {
    id: string;
    csmart_no: string | null;
    national_id: string | null;
  }[],
) {
  return records.filter(
    (record) =>
      MATCHING_TEST_STUDENTS.some((id) => id === record.id) &&
      (!record.csmart_no?.trim() || !/^[12][0-9]{9}$/.test(record.national_id ?? "")),
  ).length;
}
