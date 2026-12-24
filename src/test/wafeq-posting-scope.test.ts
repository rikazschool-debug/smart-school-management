import { describe, expect, it } from "vitest";
import { postingYearAllowed } from "../lib/wafeq/posting-scope";

const y2027 = "7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05",
  y1448 = "ea65dcb3-2aa6-43a0-987e-89c585ec0aaf";
describe("owner-approved sending years", () => {
  it("sends an invoice of the approved year only", () => {
    expect(postingYearAllowed([y2027], "sf_obligations", [y2027])).toBe(true);
    expect(postingYearAllowed([y2027], "sf_obligations", [y1448])).toBe(false);
  });
  it("holds a payment that touches any year outside the approval", () => {
    expect(postingYearAllowed([y2027], "sf_collections", [y2027, y2027])).toBe(true);
    expect(postingYearAllowed([y2027], "sf_collections", [y2027, y1448])).toBe(false);
  });
  it("sends nothing without approved years, without a known year, or for non-student sources", () => {
    expect(postingYearAllowed([], "sf_obligations", [y2027])).toBe(false);
    expect(postingYearAllowed(null, "sf_obligations", [y2027])).toBe(false);
    expect(postingYearAllowed([y2027], "sf_obligations", [])).toBe(false);
    expect(postingYearAllowed([y2027], "sf_collections", [null])).toBe(false);
    expect(postingYearAllowed([y2027], "pc_expenses", [y2027])).toBe(false);
  });
});
