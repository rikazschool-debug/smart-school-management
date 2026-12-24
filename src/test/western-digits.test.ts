import { expect, it } from "vitest";
import {
  fmtDate,
  fmtNumber,
  latinDigits,
  latinNumberLocale,
  registerDict,
  translate,
} from "@/i18n/core";
import { lc } from "@/i18n/ws19-locale";
import { lo } from "@/i18n/ws28";
import { loc } from "@/i18n/ws24";
import { fmtDateOnly, fmtDateTime } from "@/i18n/ws23";
import { dateShort } from "@/i18n/ws25-fmt";
import { localeArSA } from "@/i18n/ws27-labels";
import { locGregoryAr } from "@/i18n/ws26";
it("keeps Western digits across legacy screen/date formatters without changing calendars", () => {
  const date = new Date("2026-12-21T08:30:00Z");
  for (const locale of [lc("ar-SA"), lo("ar-SA"), loc("ar-SA"), localeArSA(), locGregoryAr()]) {
    expect(new Intl.NumberFormat(locale).format(1234.5)).not.toMatch(/[٠-٩۰-۹]/);
    expect(date.toLocaleString(locale)).not.toMatch(/[٠-٩۰-۹]/);
  }
  for (const result of [
    fmtDateOnly(date),
    fmtDateTime(date),
    dateShort(date),
    fmtDate(date),
    fmtNumber(1234.5, { numberingSystem: "arab" }),
  ])
    expect(result).not.toMatch(/[٠-٩۰-۹]/);
  expect(
    new Intl.DateTimeFormat(latinNumberLocale("ar-SA-u-ca-islamic-umalqura")).resolvedOptions()
      .calendar,
  ).toBe("islamic-umalqura");
  expect(
    new Intl.DateTimeFormat(latinNumberLocale("ar-SA-u-ca-gregory")).resolvedOptions().calendar,
  ).toBe("gregory");
});
it("normalizes displayed translated digits only and retains leading zeros", () => {
  registerDict("ar", { "digits.example": "الرقم ٠٠١٢ · {amount}" });
  expect(translate("digits.example", { amount: "۵۰۰" }, "ar")).toBe("الرقم 0012 · 500");
  expect(latinDigits("٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789 0123456789");
});
