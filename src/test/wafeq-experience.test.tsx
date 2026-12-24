import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));
import {
  operationTimeline,
  operationPageRows,
  operationNextStep,
} from "@/components/integrations/wafeq-operation-presentation";
import { approvalPresentation } from "@/components/integrations/wafeq-workspace-context";
import { followUpIssues, WafeqFollowUp } from "@/components/integrations/wafeq-follow-up";
import { wafeqSearch } from "@/lib/wafeq-model";
afterEach(cleanup);
it("a staged simulated payment never creates a sent or confirmed timeline event", () => {
  expect(
    operationTimeline({
      created_at: "2026-12-19T09:00:00Z",
      simulation_state: "succeeded",
      state: "pending",
    }),
  ).toEqual([{ label: "جُهّزت العملية للترحيل", at: "2026-12-19T09:00:00Z" }]);
});
it("an attempted unknown payment stays unconfirmed and explicitly refuses resend", () => {
  const row = {
    created_at: "2026-12-19T09:00:00Z",
    last_attempt_at: "2026-12-19T09:01:00Z",
    last_success_at: "2026-12-19T09:02:00Z",
    state: "unknown",
    wafeq_id: "pay",
    simulation_state: "succeeded",
  };
  expect(operationTimeline(row).map((e) => e.label)).toEqual([
    "جُهّزت العملية للترحيل",
    "آخر محاولة معالجة — لا تثبت الإرسال",
  ]);
  expect(operationNextStep(row)).toContain("لا تعِد الإرسال");
});
it("only a saved successful official identity and success audit timestamp confirm appearance", () => {
  const row = {
    state: "succeeded",
    wafeq_id: "pay",
    last_success_at: "2026-12-19T09:02:00Z",
  };
  expect(operationTimeline(row)).toEqual([
    { label: "تأكد المستند في وافق", at: "2026-12-19T09:02:00Z" },
  ]);
  expect(operationTimeline({ ...row, wafeq_id: null })).toEqual([]);
  expect(operationTimeline({ ...row, last_success_at: "invalid" })).toEqual([]);
});
it("expired approval is not called current and loading/failure are independent", () => {
  const now = Date.parse("2026-12-19T10:00:00Z");
  expect(
    approvalPresentation({ approval_expires_at: "2026-12-18T10:00:00Z" }, false, false, now),
  ).toBe("منتهٍ — يتطلب مدير النظام");
  expect(
    approvalPresentation(
      { approval_duration: "until_revoked", approval_expires_at: null },
      false,
      false,
      now,
    ),
  ).toBe("ساري حتى الإلغاء");
  expect(approvalPresentation(undefined, true)).toBe("جارٍ التحقق");
  expect(
    approvalPresentation(
      { approval_duration: "until_revoked", approval_expires_at: null },
      false,
      true,
    ),
  ).toBe("تعذر التحقق");
});
it("status and reference filters combine over only the caller-returned page", () => {
  const items = [
    { id: "1", state: "unknown", external_id: "RZ-PAY-10" },
    { id: "2", state: "succeeded", wafeq_id: "inv-10" },
  ];
  expect(operationPageRows(items, "unknown", "pay")).toEqual([items[0]]);
  expect(operationPageRows(items, "unknown", "inv")).toEqual([]);
  expect(
    wafeqSearch({
      wf_detail: "1",
      wf_q: "pay",
      wf_filter: "state:unknown",
      wf_connection: "c",
      wf_school: "s",
      wf_from: "2026-12-19",
    }),
  ).toEqual({
    wf_detail: "1",
    wf_q: "pay",
    wf_filter: "state:unknown",
    wf_connection: "c",
    wf_school: "s",
    wf_from: "2026-12-19",
  });
});
it("blocking requirements precede findings, unauthorized school requirements are excluded", () => {
  const issues = followUpIssues(
    {
      missing_setup: [
        { code: "payment.bank", school_id: "s" },
        { code: "connection" },
        { code: "school_link" },
        { code: "tax", school_id: "forbidden" },
      ],
      missing_policies: ["D18"],
    },
    [{ id: "f", school_id: "s", status: "open" }],
    [{ id: "s" }],
  );
  expect(issues.map((i) => i.panel)).toEqual([
    "connection",
    "schools",
    "payments",
    "policies",
    "sync",
  ]);
});
it("five visible issues expand without a write and restricted staff see the responsible role", () => {
  const open = vi.fn();
  render(
    <WafeqFollowUp
      data={{
        missing_setup: Array.from({ length: 7 }, (_, i) => ({
          code: `payment.${i}`,
          school_id: "s",
          label: `نقص ${i}`,
        })),
        missing_policies: [],
      }}
      schools={[{ id: "s", name: "مدرسة اختبار" }]}
      findings={[]}
      pending={false}
      failed={false}
      delegated
      onOpen={open}
    />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.getAllByText("صلاحية عرض فقط؛ المعالجة تتطلب مدير النظام")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "عرض الكل (7)" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(7);
  expect(open).not.toHaveBeenCalled();
});
