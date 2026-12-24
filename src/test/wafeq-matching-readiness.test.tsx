import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import {
  incompleteMatchingTestRecords,
  MATCHING_TEST_STUDENTS,
} from "@/lib/wafeq-matching-readiness";
import { WafeqMatchingReadinessValues } from "@/components/integrations/wafeq-matching-readiness";

afterEach(cleanup);
it("separates 259 data-ready students from 260 documented and 261 active links", () => {
  render(
    <WafeqMatchingReadinessValues
      data={{
        total: 261,
        ready: 259,
        linked: 261,
        documented: 260,
        undocumented: 1,
        incompleteTestRecords: 2,
        conflicts: 0,
      }}
    />,
  );
  const metric = (label: string) =>
    within(screen.getByText(label).parentElement!).getByRole("definition").textContent;
  expect(metric("مستوفون لشروط بيانات المطابقة")).toBe("259");
  expect(metric("روابط موثقة للمنشأة الحالية")).toBe("260");
  expect(metric("روابط نشطة")).toBe("261");
  expect(metric("بيانات اختبار ناقصة")).toBe("2");
  expect(metric("روابط غير موثقة للمنشأة الحالية")).toBe("1");
});
it("only explicitly identified incomplete test records are classified as test data", () => {
  expect(
    incompleteMatchingTestRecords([
      ...MATCHING_TEST_STUDENTS.map((id) => ({
        id,
        csmart_no: null,
        national_id: null,
      })),
      { id: "ordinary-student", csmart_no: null, national_id: null },
      {
        id: "860b42c4-04fd-48d0-bbce-0a67e14562e6",
        csmart_no: "9246",
        national_id: "1000000000",
      },
    ]),
  ).toBe(2);
});
it("never keeps a repaired test record in the incomplete count or invents a missing count", () => {
  expect(
    incompleteMatchingTestRecords([
      {
        id: MATCHING_TEST_STUDENTS[0],
        csmart_no: "000158",
        national_id: "1000000000",
      },
    ]),
  ).toBe(0);
  render(<WafeqMatchingReadinessValues data={{ ready: 0 }} />);
  expect(
    within(screen.getByText("بيانات اختبار ناقصة").parentElement!).getByRole("definition"),
  ).toHaveTextContent("غير متحقق");
});
