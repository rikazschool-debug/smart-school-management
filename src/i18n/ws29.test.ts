import { describe, expect, it } from "vitest";
import "./dict";
import { setLangMemory, translate } from "./core";
import { fmtDT, riyadhDT } from "./ws29";
import { RES_KIND, RES_STATUS, resMissing } from "@/components/supervision/res-model";
import { MQ_LABEL } from "@/components/support/calls-caps";

const iso = "2026-11-30T09:15:00Z";
describe("ws29", () => {
  it("Arabic output is unchanged", () => {
    setLangMemory("ar");
    expect(fmtDT(iso)).toBe(
      new Date(iso).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
    expect(fmtDT(null)).toBe("—");
    expect(riyadhDT(iso)).toMatch(/\(الرياض\)$/);
    expect(translate("{n} مكالمة", { n: 5 })).toBe("5 مكالمة");
    expect(RES_KIND["bulletin"]).toBe("نشرة إشرافية");
    expect(RES_STATUS["published"]).toBe("منشور");
    expect(MQ_LABEL.live).toBe("لوحة الاتصال");
    expect(
      resMissing({
        summary: "",
        body: "",
        files: 0,
        domain: "",
        source: "",
        usage_rights: "",
        no_personal_data: false,
      })[0],
    ).toBe("الملخص");
  });
  it("English translates labels and params", () => {
    setLangMemory("en");
    expect(translate("{n} مكالمة", { n: 5 })).toBe("5 calls");
    expect(RES_KIND["bulletin"]).toBe("Supervision bulletin");
    expect(MQ_LABEL.live).toBe("Call panel");
    expect(fmtDT(iso)).toMatch(/Nov 2026/);
    expect(riyadhDT(iso)).toMatch(/\(Riyadh\)$/);
    setLangMemory("ar");
  });
});
