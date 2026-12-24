import { describe, expect, it } from "vitest";
import { ws20Dicts } from "./ws20";
import { translate } from "./core";
import "./dict";

const ph = (s: string) =>
  [...s.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(",");

describe("ws20 automation dictionary", () => {
  it("has the same keys in ar and en", () => {
    const lit = (k: string) => /[\u0600-\u06FF]/.test(k); // Arabic-keyed entries (tl) exist only in en
    expect(
      Object.keys(ws20Dicts.en)
        .filter((k) => !lit(k))
        .sort(),
    ).toEqual(Object.keys(ws20Dicts.ar).sort());
  });
  it("keeps the same placeholders in both languages", () => {
    for (const k of Object.keys(ws20Dicts.ar))
      expect(ph(ws20Dicts.en[k]!), k).toBe(ph(ws20Dicts.ar[k]!));
  });
  it("english has no Arabic letters", () => {
    for (const [k, v] of Object.entries(ws20Dicts.en))
      expect(/[\u0600-\u06FF]/.test(v), k).toBe(false);
  });
  it("translates with params", () => {
    expect(translate("au.runs.40", { p1: 7 }, "en")).toBe("Operation #7");
    expect(translate("au.runs.40", { p1: 7 }, "ar")).toBe("العملية #7");
  });
});
