import { describe, it, expect } from "vitest";
import { POLICY_FIELDS, makePolicyValue } from "../lib/wafeq-policy";
describe("management policy contracts", () => {
  it("has all 23 decisions without pre-approving them", () =>
    expect(Object.keys(POLICY_FIELDS)).toHaveLength(23));
  it("does not invent empty decision values", () =>
    expect(makePolicyValue("D04", {}, "")).toEqual({ decision: "" }));
  it("rejects an invalid currency", () =>
    expect(() => makePolicyValue("D04", { currency: "sa" }, "")).toThrow(
      "invalid_policy_currency",
    ));
  it("accepts the explicitly chosen buyer identity", () =>
    expect(
      makePolicyValue("D02", { customer_type: "guardian" }, "approved in synthetic fixture"),
    ).toMatchObject({ customer_type: "guardian" }));
  it("rejects unsupported buyer choices", () =>
    expect(() => makePolicyValue("D02", { customer_type: "everyone" }, "")).toThrow(
      "invalid_policy_field",
    ));
  it("preserves an explicit false period state", () =>
    expect(makePolicyValue("D18", { period_open: false }, "")).toMatchObject({
      period_open: false,
    }));
  it("removes unrelated credentials from a policy payload", () =>
    expect(makePolicyValue("D04", { currency: "SAR", api_key: "never" }, "")).toEqual({
      decision: "",
      currency: "SAR",
    }));
});
