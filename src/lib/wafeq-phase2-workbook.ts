import { p2Row, p2Rows, verifyPhase2Items, type P2Row } from "./wafeq-phase2";
// The four additional rows in the owner's Dec15 Items.xlsx, not inferred services.
export const WAFEQ_WORKBOOK_ADDITIONAL = [
  {
    sku: "DHB-COURSE-ACH",
    name_ar: "دورة التحصيلي",
    active: true,
    revenue_account: "417",
    vat_percent: 15,
    wafeq_item_id: "itm_75NnnDCr8WSoLBFGv6jKJB",
  },
  {
    sku: "DHB-COURSE-APT",
    name_ar: "دورة القدرات",
    active: true,
    revenue_account: "417",
    vat_percent: 15,
    wafeq_item_id: "itm_ehXGeMMfuYvfVmGgkPFdEf",
  },
  {
    sku: "DHB-TRN-FAR",
    name_ar: "الضاحية بنين | المواصلات المدرسية | أحياء بعيدة",
    active: false,
    wafeq_item_id: "",
  },
  {
    sku: "DHG-TRN-FAR",
    name_ar: "الضاحية بنات | المواصلات المدرسية | أحياء بعيدة",
    active: false,
    wafeq_item_id: "",
  },
] as const;
const referenceId = (value: unknown) => String(p2Row(value)["id"] ?? value ?? "");
export function unmappedWorkbookItems(items: P2Row[]) {
  const expected: Set<string> = new Set([
    ...verifyPhase2Items(items).map((i) => i.sku),
    ...WAFEQ_WORKBOOK_ADDITIONAL.map((i) => i.sku),
  ]);
  return p2Rows(items)
    .filter((i) => !expected.has(String(i["sku"] ?? "")))
    .map((i) => ({
      id: i["id"] ?? null,
      sku: i["sku"] ?? "",
      name: i["name"] ?? "",
      active: i["is_active"] === true,
      state: "unmapped",
      reason: "خارج Items(3).xlsx؛ لا يُقبل ضمن خريطة الـ68 ولا يُنشأ بديل عنه",
    }));
}
export function additionalWorkbookItems(items: P2Row[]) {
  return WAFEQ_WORKBOOK_ADDITIONAL.map((m) => {
    const found = p2Rows(items).filter((i) => i["sku"] === m.sku);
    const item = found[0];
    const exactCourse =
      m.active &&
      found.length === 1 &&
      item?.["id"] === m.wafeq_item_id &&
      item["name"] === m.name_ar &&
      item["is_active"] === true &&
      item["is_tracked_inventory"] === false &&
      referenceId(item["revenue_account"]) === "acc_CLMAoz344Ly9JTdJhveAEq" &&
      referenceId(item["revenue_tax_rate"]) === "tax_Ykun2b5GEeMZFZTMpvBQ32";
    const state =
      found.length === 0
        ? "missing"
        : exactCourse || (!m.active && found.length === 1 && item?.["is_active"] === false)
          ? "present"
          : "conflict";
    const reason = m.active
      ? state === "present"
        ? "الصنف متحقق بالحساب 417 وضريبة 15%؛ لا توجد حاليًا خدمة رسوم قدرات أو تحصيلي في ركاز لربطه بها"
        : state === "missing"
          ? "الحساب 417 وضريبة 15% معتمدان؛ الصنف غير موجود"
          : "الصنف موجود لكن هويته أو حسابه أو ضريبته أو حالته لا تطابق الاعتماد"
      : "معطّل بقرار ملف Items.xlsx؛ يبقى خارج التفعيل";
    return {
      ...m,
      state,
      usable: false,
      itemId: state === "present" && m.active ? m.wafeq_item_id : null,
      reason,
    };
  });
}
