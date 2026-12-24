import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));
import { WafeqSetupGuide, setupGuideSteps } from "@/components/integrations/wafeq-setup-guide";
import { WafeqSection } from "@/components/integrations/wafeq-ui";
import {
  channelSearch,
  channelTarget,
  paymentMappingTarget,
} from "@/components/student-finance/channel-workspace-state";
import { SF_GROUPS, SF_VIEWS } from "@/components/student-finance/finance-shell";
import {
  readinessTarget,
  wafeqSidebarSearch,
} from "@/components/integrations/wafeq-workspace-state";
import { paymentAccountOptions } from "@/lib/wafeq-setup";
import { wafeqSearch } from "@/lib/wafeq-model";
afterEach(cleanup);
const connection = {
  id: "c",
  environment: "demo",
  status: "connected",
  last_test_ok: true,
  wafeq_organization_id: "o",
  financial_posting_enabled: true,
};
const monitor = {
  approval_duration: "until_revoked",
  approval_expires_at: null,
};
it("no connection starts the isolated guide without saving or declaring later steps complete", () => {
  const start = vi.fn(),
    step = vi.fn();
  render(
    <WafeqSetupGuide
      pending={false}
      failed={false}
      step={0}
      onStep={step}
      onStart={start}
      onManage={vi.fn()}
      onFollowUp={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "ابدأ الربط" }));
  expect(start).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: /2. التحقق من الاتصال/ })).toBeDisabled();
  expect(
    setupGuideSteps(undefined, undefined, undefined, undefined, false, false).every((s) => !s.done),
  ).toBe(true);
});
it("saved connection is distinct from verified connection and all five steps require actual evidence", () => {
  expect(
    setupGuideSteps(
      { ...connection, last_test_ok: false },
      monitor,
      true,
      { setup_complete: true },
      false,
      false,
    ).map((s) => s.done),
  ).toEqual([true, false, true, true, false]);
  expect(
    setupGuideSteps(connection, monitor, true, { setup_complete: true }, false, false).every(
      (s) => s.done,
    ),
  ).toBe(true);
  expect(
    setupGuideSteps(connection, monitor, false, { setup_complete: true }, false, false)[4]?.done,
  ).toBe(false);
});
it("expired, failed and pending checks cannot declare readiness complete", () => {
  expect(
    setupGuideSteps(
      connection,
      { approval_duration: "fixed", approval_expires_at: "2020-01-01" },
      true,
      { setup_complete: true },
      false,
      false,
    )[4]?.done,
  ).toBe(false);
  expect(
    setupGuideSteps(connection, monitor, true, { setup_complete: true }, true, false)[3]?.done,
  ).toBe(false);
  expect(
    setupGuideSteps(connection, monitor, true, { setup_complete: true }, false, true)[4]?.done,
  ).toBe(false);
});
it("setup resumes at the actual missing step and does not treat open sending as closed", () => {
  const step = vi.fn();
  render(
    <WafeqSetupGuide
      connection={connection}
      monitor={monitor}
      linked
      readiness={{ setup_complete: false }}
      pending={false}
      failed={false}
      step={5}
      onStep={step}
      onStart={vi.fn()}
      onManage={vi.fn()}
      onFollowUp={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "متابعة الإعداد" }));
  expect(step).toHaveBeenCalledWith(4);
  expect(screen.getByText("مفتوح ضمن النطاق المعتمد")).toBeVisible();
});
it("diagnostic collapse preserves the mounted draft through closing and reopening", () => {
  render(
    <WafeqSection title="تشخيص تجريبي" collapsible>
      <label>
        مسودة إضافية
        <input defaultValue="" />
      </label>
    </WafeqSection>,
  );
  const button = screen.getByRole("button", { name: "تشخيص تجريبي" });
  expect(button).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("مسودة إضافية"), {
    target: { value: "محفوظة في العرض" },
  });
  fireEvent.click(button);
  expect(screen.getByLabelText("مسودة إضافية")).not.toBeVisible();
  fireEvent.click(button);
  expect(screen.getByLabelText("مسودة إضافية")).toHaveValue("محفوظة في العرض");
});
it("outlet settings and base-method mappings resolve to different correct editors", () => {
  expect(readinessTarget("outlet_setup_missing")).toBe("channels");
  expect(readinessTarget("payment.cash")).toBe("payments");
  const scope = {
    wf_connection: "test",
    wf_step: "4",
    ch_q: "مدى",
    ch_type: "mada",
    ch_state: "true",
    wf_from: "2026-12-19",
  };
  const mapping = paymentMappingTarget(scope, "school", "method", "outlet", "mada");
  expect(mapping).toMatchObject({
    ...scope,
    v: "wafeq",
    wf_tab: "payments",
    wf_filter: "missing:payment.mada",
    wf_outlet: "outlet",
  });
  expect(channelTarget(mapping, "school", "method", "outlet")).toMatchObject({
    ...scope,
    v: "channels",
    ch_school: "school",
    ch_method: "method",
    ch_outlet: "outlet",
  });
  expect(wafeqSearch({ wf_step: 5 })).toEqual({ wf_step: "5" });
  expect(wafeqSearch(mapping)).toMatchObject({
    wf_step: "4",
    wf_outlet: "outlet",
    wf_payment: "method",
  });
  expect(channelSearch(channelTarget(mapping, "school", "method", "outlet"))).toMatchObject({
    ch_q: "مدى",
    ch_outlet: "outlet",
  });
  expect(wafeqSidebarSearch(mapping, "audit")).toMatchObject({
    ch_q: "مدى",
    ch_type: "mada",
    wf_connection: "test",
  });
});
it("dues have one menu destination while both legacy links remain valid", () => {
  const views = SF_GROUPS.flatMap((g) => g.items.map((i) => i[0]));
  expect(views.filter((v) => v === "pending")).toHaveLength(1);
  expect(views).not.toContain("bulk");
  expect(SF_VIEWS).toContain("bulk");
  expect(SF_VIEWS).toContain("pending");
});
it("collection mapping selector keeps the existing eligibility rules and excludes general non-payment accounts", () => {
  expect(
    paymentAccountOptions([
      {
        external_id: "general",
        resource: "accounts",
        is_payment_enabled: false,
      },
      {
        external_id: "eligible",
        resource: "accounts",
        is_payment_enabled: true,
      },
      { external_id: "pay", resource: "payment_accounts" },
    ]).map((r) => r["external_id"]),
  ).toEqual(["eligible", "pay"]);
});
