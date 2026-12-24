import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));
import {
  WafeqSchoolReadiness,
  schoolMappingReadiness,
  schoolHasLiveLink,
} from "@/components/integrations/wafeq-school-readiness";
import { followUpIssues } from "@/components/integrations/wafeq-follow-up";
import { repairKind, resolveMappingRepair } from "@/components/integrations/wafeq-repair-target";
import { readinessTarget } from "@/components/integrations/wafeq-workspace-state";
import { collectionTarget } from "@/components/student-finance/channel-workspace-state";
afterEach(cleanup);
const connection = {
  id: "c",
  environment: "demo",
  status: "connected",
  last_test_ok: true,
  wafeq_organization_id: "org",
};
const monitor = {
  approval_duration: "until_revoked",
  approval_expires_at: null,
};
const school = { id: "s", name: "الضاحية للبنات" };
const data = {
  missing_setup: [{ code: "mapping", key: "revenue.extra", school_id: "s" }],
  missing_policies: [],
};
it("all-schools prompts selection without claiming a failed link", () => {
  render(
    <WafeqSchoolReadiness
      connection={connection}
      monitor={monitor}
      readiness={data}
      pending={false}
      failed={false}
      onStep={vi.fn()}
      onFollowUp={vi.fn()}
    />,
  );
  expect(screen.getByText(/عدم الاختيار لا يعني فشل الربط/)).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(schoolMappingReadiness(data, "", false, false)).toBe("select");
});
it("linked school opens its missing mappings, then updates immediately when complete", () => {
  const follow = vi.fn(),
    step = vi.fn();
  const props = {
    connection,
    monitor,
    school,
    linked: true,
    pending: false,
    failed: false,
    onStep: step,
    onFollowUp: follow,
  };
  const view = render(<WafeqSchoolReadiness {...props} readiness={data} />);
  fireEvent.click(screen.getByRole("button", { name: "عرض نواقص الضاحية للبنات" }));
  expect(follow).toHaveBeenCalledOnce();
  expect(step).not.toHaveBeenCalled();
  expect(screen.queryByText(/استكمل سجل ربط المدرسة/)).not.toBeInTheDocument();
  view.rerender(
    <WafeqSchoolReadiness {...props} readiness={{ missing_setup: [], missing_policies: [] }} />,
  );
  expect(screen.getByRole("button", { name: "فتح المتابعة" })).toBeEnabled();
});
it("another school missing mapping cannot mark selected school incomplete", () => {
  expect(schoolMappingReadiness(data, "second", false, false)).toBe("ready");
  expect(schoolMappingReadiness(undefined, "s", false, false)).toBe("unknown");
  expect(schoolMappingReadiness(data, "s", true, false)).toBe("pending");
  expect(schoolMappingReadiness(data, "s", false, true)).toBe("unknown");
});
it("unlinked and expired schools have distinct next actions without changing approval", () => {
  const step = vi.fn(),
    follow = vi.fn();
  const props = {
    connection,
    monitor,
    school,
    readiness: data,
    pending: false,
    failed: false,
    onStep: step,
    onFollowUp: follow,
  };
  const view = render(<WafeqSchoolReadiness {...props} linked={false} />);
  fireEvent.click(screen.getByRole("button", { name: "فتح ربط المدرسة" }));
  expect(step).toHaveBeenLastCalledWith(3);
  view.rerender(
    <WafeqSchoolReadiness
      {...props}
      linked
      monitor={{
        approval_duration: "fixed",
        approval_expires_at: "2020-01-01",
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "مراجعة التحقق وتصريح القراءة" }));
  expect(step).toHaveBeenLastCalledWith(2);
  expect(follow).not.toHaveBeenCalled();
});
it("live school link respects school, approval, cancellation and dates", () => {
  const l = {
    school_id: "s",
    approved: true,
    effective_from: "2026-01-01",
    effective_to: "2026-12-31",
  };
  expect(schoolHasLiveLink([l], "s", "2026-12-19")).toBe(true);
  for (const bad of [
    { ...l, approved: false },
    { ...l, cancelled_at: "today" },
    { ...l, effective_from: "2027-01-01" },
    { ...l, effective_to: "2026-12-18" },
  ])
    expect(schoolHasLiveLink([bad], "s", "2026-12-19")).toBe(false);
});
it.each([
  ["connection", "connection"],
  ["school_link", "schools"],
  ["policy.D18", "policies"],
  ["D18", "policies"],
  ["tax.extra.x", "tax"],
  ["outlet_setup_missing", "channels"],
  ["channel_setup_missing", "channels"],
  ["method_setup_missing", "channels"],
  ["payment.bank", "payments"],
  ["payment.cash", "payments"],
  ["payment.mada", "payments"],
  ["revenue.extra", "services"],
  ["service.tuition", "services"],
  ["item.x", "services"],
  ["customers", "customers"],
  ["contact.x", "customers"],
  ["credit.original", "customers"],
  ["obligation.x", "customers"],
  ["receivable.opening", "accounts"],
  ["discount.sibling-1", "accounts"],
  ["expense.default", "accounts"],
])("repair type %s opens %s", (key, panel) => {
  expect(readinessTarget(key)).toBe(panel);
});
it.each([
  "revenue.extra",
  "receivable.opening",
  "payment.bank",
  "discount.sibling-1",
  "discount.sibling-2",
])("exact repair draft uses authorized source %s without default values", (key) => {
  const kind = repairKind(key, ["revenue", "receivable", "payment", "discount"]);
  expect(kind).toBeDefined();
  expect(
    resolveMappingRepair(key, "s", [kind!], [], [{ key, label: "مصدر مصرح", school_id: "s" }]),
  ).toMatchObject({ state: "new", source: { key } });
  expect(resolveMappingRepair(key, "other", [kind!], [], [{ key, school_id: "s" }]).state).toBe(
    "unavailable",
  );
});
it("unavailable, disabled and ambiguous records never open an unrelated mapping", () => {
  const m = {
    id: "one",
    school_id: "s",
    key: "payment.bank",
    category: "payment",
    approved: false,
    value: { account_id: "saved" },
  };
  expect(resolveMappingRepair("payment.bank", "s", ["payment"], [m], [])).toMatchObject({
    state: "existing",
    mapping: m,
  });
  expect(
    resolveMappingRepair("payment.bank", "s", ["payment"], [{ ...m, disabled_at: "today" }], [])
      .state,
  ).toBe("unavailable");
  expect(
    resolveMappingRepair("payment.bank", "s", ["payment"], [m, { ...m, id: "two" }], []).state,
  ).toBe("ambiguous");
  expect(resolveMappingRepair("payment.mada", "s", ["payment"], [m], []).state).toBe("unavailable");
});
it("identical issue deduplicates but two sibling-discount records remain distinct", () => {
  const a = {
    code: "mapping",
    key: "discount.first",
    school_id: "s",
    label: "خصم الإخوة",
  };
  const b = { ...a, key: "discount.second" };
  const issues = followUpIssues(
    {
      missing_setup: [a, { ...a }, b, { ...a, school_id: "forbidden" }],
      missing_policies: [],
    },
    [],
    [school],
  );
  expect(issues).toHaveLength(2);
  expect(issues.map((i) => i.code)).toEqual(["discount.first", "discount.second"]);
  expect(issues[0]?.description).not.toBe(issues[1]?.description);
});
it("outlet/method mismatch, missing IDs and wrong school never fall back", () => {
  const methods = [
    { id: "cash", school_ids: ["s"] },
    { id: "mada", school_ids: ["s"] },
  ];
  const outlets = [{ id: "pos", school_id: "s", methods: ["mada"] }];
  expect(collectionTarget(methods, outlets, "s", "mada", "pos")).toMatchObject({
    targetMethod: { id: "mada" },
    targetOutlet: { id: "pos" },
  });
  for (const [sc, m, o] of [
    ["s", "cash", "pos"],
    ["s", "mada", "missing"],
    ["other", "mada", "pos"],
    ["s", "missing", "pos"],
  ])
    expect(collectionTarget(methods, outlets, sc!, m!, o!).targetMethod).toBeUndefined();
});
