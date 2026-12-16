import { p2Rows, type P2Row } from './wafeq-phase2';
// The four additional rows in the owner's Dec15 Items.xlsx, not inferred services.
export const WAFEQ_WORKBOOK_ADDITIONAL = [
  { sku: 'DHB-COURSE-ACH', name_ar: 'دورة التحصيلي', active: true, revenue_account: '417', vat_percent: 15 },
  { sku: 'DHB-COURSE-APT', name_ar: 'دورة القدرات', active: true, revenue_account: '417', vat_percent: 15 },
  { sku: 'DHB-TRN-FAR', name_ar: 'الضاحية بنين | المواصلات المدرسية | أحياء بعيدة', active: false },
  { sku: 'DHG-TRN-FAR', name_ar: 'الضاحية بنات | المواصلات المدرسية | أحياء بعيدة', active: false },
] as const;
export function additionalWorkbookItems(items: P2Row[]) {
  return WAFEQ_WORKBOOK_ADDITIONAL.map(m => {
    const found = p2Rows(items).filter(i => i['sku'] === m.sku);
    return { ...m, state: found.length === 0 ? 'missing' : found.length !== 1 || found[0]?.['is_active'] !== m.active ? 'conflict' : 'present', usable: false, reason: m.active ? 'الحساب 417 وضريبة 15% معتمدان؛ الصنف غير موجود ولا يُنشأ ضمن هذه المهمة' : 'معطّل بقرار ملف Items.xlsx؛ يبقى خارج التفعيل' };
  });
}