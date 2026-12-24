import { describe, expect, it } from "vitest";
import { staffQuickReply, waTemplateValues } from "@/lib/wa-outbound";
import { waTplCheck, type WaTpl } from "@/lib/wa-template";

const tpl: WaTpl = {
  id: "t1",
  name: "approved_notice",
  category: "UTILITY",
  language: "ar",
  body: "مرحبًا {{name}} من {{branch}}",
  header: null,
  buttons: [],
  vars: [
    { name: "name", where: "body", sample: "" },
    { name: "branch", where: "body", sample: "" },
  ],
};

describe("WhatsApp outbound content authority", () => {
  it("uses the exact active owner-managed quick reply", () => {
    expect(
      staffQuickReply(
        [{ id: "r1", body: "أهلًا {{operator.name}}", is_active: true }],
        "r1",
        "موظف اختبار",
      ),
    ).toBe("أهلًا موظف اختبار");
  });
  it("refuses unknown, inactive or oversized staff content", () => {
    expect(() =>
      staffQuickReply([{ id: "r1", body: "نص حر", is_active: false }], "r1", null),
    ).toThrow("الرد المعتمد");
    expect(() => staffQuickReply([], "missing", null)).toThrow("الرد المعتمد");
    expect(() =>
      staffQuickReply([{ id: "r1", body: "x".repeat(4001), is_active: true }], "r1", null),
    ).toThrow("غير صالح");
  });
  it("ignores staff-supplied template text and uses conversation facts", () => {
    const values = waTemplateValues(
      false,
      tpl,
      { name: "انتحال", branch: "وجهة أخرى" },
      { name: "ولي أمر", branch: "مدرسة الاختبار" },
    );
    expect(values).toEqual({ name: "ولي أمر", branch: "مدرسة الاختبار" });
    expect(waTplCheck(tpl, values)).toBeNull();
  });
  it("keeps owner template editing within the approved template contract", () => {
    expect(waTemplateValues(true, tpl, { name: " اسم ", branch: " فرع " }, {})).toEqual({
      name: "اسم",
      branch: "فرع",
    });
  });
});
