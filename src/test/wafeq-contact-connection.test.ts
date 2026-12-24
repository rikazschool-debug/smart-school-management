import { expect, it } from "vitest";
import { setupConnection, setupConnectionReady } from "@/lib/wafeq-phase1";
const pending = {
  id: "pending",
  name: "test",
  environment: "demo",
  status: "pending",
  wafeq_organization_id: null,
};
const verified = {
  id: "verified",
  name: "اختبار",
  environment: "demo",
  status: "connected",
  last_test_ok: true,
  wafeq_organization_id: "org_jCBmR86vFM3esU",
};
it("an older pending connection cannot mask the sole verified demo connection on default opening", () => {
  expect(setupConnection([pending, verified], undefined)).toBe(verified);
  expect(setupConnectionReady(setupConnection([pending, verified], undefined))).toBe(true);
});
it("explicit pending or missing selection never switches to another connection", () => {
  expect(setupConnection([pending, verified], "pending")).toBe(pending);
  expect(setupConnectionReady(pending)).toBe(false);
  expect(setupConnection([pending, verified], "missing")).toBeUndefined();
});
it("multiple verified connections require a choice instead of guessing an organization", () => {
  expect(
    setupConnection(
      [pending, verified, { ...verified, id: "other", wafeq_organization_id: "other-org" }],
      undefined,
    ),
  ).toBeUndefined();
  expect(setupConnection([pending, verified], undefined, true)).toBeUndefined();
});
it("connected status alone cannot start phase-two student or field reads", () => {
  for (const change of [
    { last_test_ok: false },
    { wafeq_organization_id: null },
    { environment: "live" },
    { status: "disabled" },
  ])
    expect(setupConnectionReady({ ...verified, ...change })).toBe(false);
});
