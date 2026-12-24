import { describe, expect, it } from "vitest";
import { requireReadApproval } from "../lib/wafeq/read-approval";
import {
  READ_APPROVAL_DURATIONS,
  READ_APPROVAL_DURATION_VALUES,
  readApprovalExpiry,
  readApprovalIsCurrent,
} from "../lib/wafeq/read-approval-duration";
const backend = "https://czoaudsfbinpkwqsmhrd.supabase.co";
const context = {
  connection: "c1",
  revision: 2,
  organization: "demo1",
  environment: "demo",
  status: "connected",
};
const record = {
  connection: "c1",
  revision: 2,
  organization: "demo1",
  resources: ["accounts", "oauth"],
  expiresAt: "2026-12-14T00:00:00Z",
  origin: "https://rikaz.test",
};
const now = Date.parse("2026-12-13T18:00:00Z");
const check = (c = context, records: unknown = [record], url = backend, resource = "accounts") =>
  requireReadApproval(c, resource, url, JSON.stringify(records), now);
describe("independent test Demo read approval", () => {
  it("permits only the exact approved connection revision and organization", () =>
    expect(check()).toEqual(record));
  it("denies production backend", () =>
    expect(() => check(context, [record], "https://api.kalmalki.com")).toThrow(
      "wafeq_test_demo_only",
    ));
  it("denies a live connection even on the test backend", () =>
    expect(() => check({ ...context, environment: "live" })).toThrow());
  it("does not infer approval from a Demo label", () => expect(() => check(context, [])).toThrow());
  it("denies a disabled connection", () =>
    expect(() => check({ ...context, status: "disabled" })).toThrow());
  it("invalidates approval after credential revision changes", () =>
    expect(() => check({ ...context, revision: 3 })).toThrow());
  it("denies organization substitution", () =>
    expect(() => check({ ...context, organization: "live1" })).toThrow());
  it("denies unapproved resources and financial writes", () =>
    expect(() => check(context, [record], backend, "invoice.create")).toThrow());
  it("cannot authorize a write by adding it to the deployment approval", () =>
    expect(() =>
      check(context, [{ ...record, resources: ["invoice.create"] }], backend, "invoice.create"),
    ).toThrow("wafeq_read_resource_only"));
  it("denies expired approvals", () =>
    expect(() => check(context, [{ ...record, expiresAt: "2026-12-13T17:00:00Z" }])).toThrow());
  it("denies ambiguous duplicate approvals", () =>
    expect(() => check(context, [record, record])).toThrow());
  it("requires an exact safe OAuth origin", () =>
    expect(() => check(context, [{ ...record, origin: "http://example.com" }])).toThrow());
  it("allows discovery only for an independently named Demo identity", () =>
    expect(check({ ...context, organization: "" }).organization).toBe("demo1"));
  it("accepts an explicit continuous approval until revocation", () =>
    expect(
      check(context, [{ ...record, duration: "until_revoked", expiresAt: null }]),
    ).toMatchObject({ duration: "until_revoked", expiresAt: null }));
  it("does not treat a missing expiry as continuous without the explicit duration", () =>
    expect(() => check(context, [{ ...record, expiresAt: null }])).toThrow(
      "wafeq_read_approval_required",
    ));
});
describe("owner read approval duration choices", () => {
  it("offers exactly the seven requested choices", () =>
    expect(READ_APPROVAL_DURATION_VALUES).toEqual([
      "1d",
      "7d",
      "30d",
      "90d",
      "180d",
      "365d",
      "until_revoked",
    ]));
  it.each([
    ["1d", 24],
    ["7d", 168],
    ["30d", 720],
    ["90d", 2160],
    ["180d", 4320],
    ["365d", 8760],
  ] as const)("%s uses its exact hour count", (duration, hours) =>
    expect(readApprovalExpiry(duration, now)).toBe(new Date(now + hours * 3_600_000).toISOString()),
  );
  it("continuous approval has no expiry and never produces an expired state", () => {
    const value = {
      duration: "until_revoked",
      expiresAt: readApprovalExpiry("until_revoked", now),
    };
    expect(value.expiresAt).toBeNull();
    expect(readApprovalIsCurrent(value, now + 1000 * 86400000)).toBe(true);
  });
  it("keeps existing fixed approvals valid without rewriting their metadata", () => {
    expect(readApprovalIsCurrent({ expiresAt: record.expiresAt }, now)).toBe(true);
    expect(READ_APPROVAL_DURATIONS).toHaveLength(7);
  });
});
