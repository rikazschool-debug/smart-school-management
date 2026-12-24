import { expect, it } from "vitest";
import { discountVisible, setupReadOnly } from "@/lib/student-finance/setup-lock";

it("closed-year setup is read-only even in the manager's editable view", () => {
  expect(setupReadOnly(false, { status: "closed" })).toBe(true);
});
it("current and preparing years allow central setup edits", () => {
  expect(setupReadOnly(false, { status: "current" })).toBe(false);
  expect(setupReadOnly(false, { status: "preparing" })).toBe(false);
});
it("the school view remains read-only for an open year", () => {
  expect(setupReadOnly(true, { status: "current" })).toBe(true);
});
it("unknown closure state cannot offer writes", () => {
  expect(setupReadOnly(false, undefined)).toBe(true);
});
it("switching schools excludes another school's scoped discounts", () => {
  expect(discountVisible("school-a", ["school-b"])).toBe(false);
  expect(discountVisible("school-a", ["school-a"])).toBe(true);
  expect(discountVisible("school-a", [])).toBe(true);
});
