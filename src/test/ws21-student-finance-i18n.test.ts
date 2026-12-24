import { afterEach, describe, expect, it } from "vitest";
import "@/i18n/dict";
import { setLangMemory, translate } from "@/i18n/core";
import { formatAcademicYear } from "@/lib/academic-year";
import {
  KIND_LABEL,
  METHOD_LABEL,
  PRICE_STATUS,
  TERM_LABEL,
  TRANSPORT_LABEL,
  DISCOUNT_STATUS,
  COLLECTION_STATUS,
  fmtDateTime,
  fmtDateShort,
  fmtStamp,
  fy,
  money as money2,
  paymentState as ps2,
} from "@/components/student-finance/sf-i18n";
import * as L from "@/lib/student-finance/labels";

afterEach(() => setLangMemory("ar"));

describe("ws/21 student finance: Arabic output is unchanged", () => {
  it("labels, money, year and payment states match the original helpers in Arabic", () => {
    setLangMemory("ar");
    expect({ ...KIND_LABEL }).toEqual(L.KIND_LABEL);
    expect({ ...TRANSPORT_LABEL }).toEqual(L.TRANSPORT_LABEL);
    expect({ ...METHOD_LABEL }).toEqual(L.METHOD_LABEL);
    expect({ ...PRICE_STATUS }).toEqual(L.PRICE_STATUS);
    expect({ ...DISCOUNT_STATUS }).toEqual(L.DISCOUNT_STATUS);
    expect({ ...COLLECTION_STATUS }).toEqual(L.COLLECTION_STATUS);
    expect([1, 2].map(TERM_LABEL)).toEqual([1, 2].map(L.TERM_LABEL));
    for (const v of [0, 12.5, 1234567.891, "x"]) expect(money2(v)).toBe(L.money(v));
    for (const y of ["1448/1449", "2026", "", null]) expect(fy(y)).toBe(formatAcademicYear(y));
    const d = "2026-09-02T09:00:00Z";
    expect(fmtDateTime(d)).toBe(
      new Date(d).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
      }),
    );
    expect(fmtDateShort(d)).toBe(
      new Date(d).toLocaleDateString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
      }),
    );
    expect(fmtStamp(d, "medium")).toBe(
      new Date(d).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
    const bal = {
      gross: 1,
      discount: 0,
      net: 1,
      recorded: 0,
      remaining: 1,
      credit: 0,
    };
    const cases = [
      null,
      { status: "exempt", balance: bal },
      { status: "void", balance: bal },
      { status: "pending", balance: bal },
      { status: "pending", balance: { ...bal, credit: 5 } },
      { status: "pending", balance: { ...bal, remaining: 0 } },
      { status: "pending", balance: { ...bal, recorded: 1 } },
    ] as never[];
    for (const c of cases) expect(ps2(c)).toBe(L.paymentState(c));
  });
  it("English output is fully English and keeps placeholders", () => {
    setLangMemory("en");
    expect(KIND_LABEL["tuition"]).toBe("Tuition fees");
    expect(money2(1234.5)).toBe("1,234.50 SAR");
    expect(fy("1448/1449")).toBe("2026/2027 CE");
    expect(translate("sf.t00", { p0: "A", p1: "B" })).toBe("From A to B");
    expect(/[\u0600-\u06FF]/.test(translate("sf.t01", { p0: 1, p1: 2, p2: 3 }))).toBe(false);
  });
});
