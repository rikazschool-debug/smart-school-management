import { describe, expect, it } from "vitest";
import { getLang, setLangMemory, translate } from "./core";
import "./dict";
import { loc, locGregoryAr, lz } from "./ws26";

const ph = (s: string) =>
  [...s.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(",");

describe("ws26 dictionary", () => {
  it("every Arabic key has an English entry with the same placeholders and no leftover Arabic", () => {
    const keys = [
      "ws26.results.1",
      "ws26.results.7",
      "ws26.homework_list.1011",
      "ws26.guidance_cases.522",
      "ws26.extra.late",
    ];
    for (const k of keys) {
      const a = translate(k, undefined, "ar"),
        e = translate(k, undefined, "en");
      expect(a).not.toBe(k);
      expect(e).not.toBe(k);
      expect(ph(e)).toBe(ph(a));
      expect(/[\u0600-\u06FF]/.test(e)).toBe(false);
    }
  });
  it("interpolates params in both languages", () => {
    expect(translate("ws26.results.7", { name: "Sara" }, "en")).toBe(
      "No published results for Sara yet",
    );
    expect(translate("ws26.results.7", { name: "سارة" }, "ar")).toBe(
      "لا توجد نتائج منشورة لـ سارة بعد",
    );
  });
});

describe("ws26 locale helpers keep Arabic output identical", () => {
  const d = new Date("2026-11-30T09:15:00Z"),
    o = { timeZone: "Asia/Riyadh" } as const;
  it("ar: same output as the original locale strings", () => {
    setLangMemory("ar");
    expect(getLang()).toBe("ar");
    expect(d.toLocaleString(loc(), o)).toBe(d.toLocaleString("ar-SA-u-nu-latn", o));
    expect(
      d.toLocaleDateString(loc(true), {
        ...o,
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    ).toBe(
      d.toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", {
        ...o,
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    );
    expect(d.toLocaleDateString(loc(true), o)).toBe(
      d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", o),
    );
    expect(
      d.toLocaleString(locGregoryAr(), {
        ...o,
        dateStyle: "medium",
        timeStyle: "short",
      }),
    ).toBe(
      d.toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
        ...o,
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
  });
  it("en: uses en-GB", () => {
    setLangMemory("en");
    expect(loc()).toBe("en-GB");
    expect(locGregoryAr()).toBe("en-GB");
    setLangMemory("ar");
  });
});

describe("lz", () => {
  it("re-evaluates on access and behaves like the object / array", () => {
    let n = 0;
    const o = lz(() => ({ a: `v${++n}`, b: "x" }));
    expect(Object.keys(o)).toEqual(["a", "b"]);
    expect(o.a).not.toBe(o.a);
    const arr = lz(() => [1, 2, 3]);
    expect(arr.map((x) => x * 2)).toEqual([2, 4, 6]);
    expect(arr.length).toBe(3);
  });
});
