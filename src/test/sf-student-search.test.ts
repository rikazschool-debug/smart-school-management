import { expect, it } from "vitest";
import {
  exactStudentNumbers,
  studentSearchMatches,
  type StudentSearchIdentity,
} from "@/lib/student-finance/search";
const students: StudentSearchIdentity[] = [
  {
    id: "trial",
    full_name: "طالبة اصطناعية لمزامنة وافق 1555",
    student_no: "0002",
    csmart_no: "SYN-CONTACT-20261217-1555",
    is_synthetic: true,
  },
  {
    id: "kadi",
    full_name: "كادي محمد سالم آل جيده",
    student_no: null,
    csmart_no: "9935",
    is_synthetic: false,
  },
];
const index = { kadi: "كادي محمد سالم آل جيده 1200022604 9935" };
it("0002 selects the exact Rikaz number, not Kadi whose national ID contains 0002", () => {
  expect(studentSearchMatches("0002", "trial", students, index, [])).toBe(true);
  expect(studentSearchMatches("0002", "kadi", students, index, [])).toBe(false);
});
it("Arabic digits find the same number and preserve leading zeros", () => {
  expect(exactStudentNumbers("٠٠٠٢", students).map((row) => row.id)).toEqual(["trial"]);
  expect(exactStudentNumbers("2", students)).toEqual([]);
  expect(exactStudentNumbers("500", [{ ...students[0]!, student_no: "0500" }])).toEqual([]);
});
it("full national ID, name and C-Smart still find the correct student", () => {
  for (const text of ["1200022604", "كادي", "9935"])
    expect(studentSearchMatches(text, "kadi", students, index, [])).toBe(true);
});
it("missing or unauthorized identity rows cannot reveal an isolated trial", () => {
  expect(
    exactStudentNumbers(
      "0002",
      students.filter((row) => !row.is_synthetic),
    ),
  ).toEqual([]);
  expect(studentSearchMatches("0002", "trial", [], index, [])).toBe(false);
});
