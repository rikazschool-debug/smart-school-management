import { buildSourcePreview, money, moneyText, validateContract, type JsonRow } from './wafeq/financial';
import { contactIdentity, p2Row, p2Rows, phase2Term, studentMissing, type P2Row } from './wafeq-phase2';
export function distributeDiscount(gross: string[], discount: { kind: 'fixed' | 'percent'; value: string }) {
  const amounts = gross.map(money), total = amounts.reduce((a, b) => a + b, 0n);
  if (total <= 0n || amounts.some(a => a < 0n)) throw new Error('invalid_discount_base');
  const value = money(discount.value);
  const amount = discount.kind === 'fixed' ? value : (total * value + 5000n) / 10000n;
  if (value < 0n || amount > total || (discount.kind === 'percent' && value > 10000n)) throw new Error('invalid_discount');
  const allocations = amounts.map(a => amount * a / total);
  let remainder = amount - allocations.reduce((a, b) => a + b, 0n);
  for (let i = 0; remainder > 0n; i = (i + 1) % allocations.length) if (allocations[i]! < amounts[i]!) { allocations[i] = allocations[i]! + 1n; remainder--; }
  return allocations.map(moneyText);
}
/** Uses the established source/tax resolver; all extra phase-two checks are blockers, never authority. */
export function phase2InvoicePreview(source: JsonRow, snapshot: JsonRow, student: P2Row, fields: P2Row[], enabledTerms: number[]) {
  const preview = buildSourcePreview(source, snapshot);
  if (preview.kind !== 'invoice') preview.blockers.push('يلزم مسار الفاتورة القياسية المسودة دون سداد');
  preview.blockers.push(...studentMissing(student).map(label => `بيانات ناقصة: ${label}`));
  const link = p2Row(snapshot['linked_student_customer']);
  if (!link['verified_at'] || link['student_number'] !== student['student_number'] || link['wafeq_organization_id'] !== snapshot['wafeq_organization_id']) preview.blockers.push('يلزم ربط الطالب بالمرجعين والتحقق من المنشأة');
  const term = phase2Term(fields.find(f => f['name_ar'] === 'الفصل الدراسي' || f['name'] === 'Academic term'), Number(source['term']), enabledTerms);
  if (!term) preview.blockers.push('يلزم حقل الفصل الدراسي وخيار مطابق لتقويم العام');
  const lines = p2Rows(preview.payload['line_items']);
  if (lines.some(l => !l['item'])) preview.blockers.push('يلزم ربط الصنف بكل بند');
  const guardianFields: P2Row = {};
  for (const [label, value] of [['اسم ولي الأمر', student['guardian_name']], ['رقم هوية ولي الأمر', student['guardian_national_id']]] as const) {
    const valid = fields.filter(f => f['name_ar'] === label && f['is_active'] !== false && !f['is_line_item_field'] && Array.isArray(f['apply_to']) && f['apply_to'].includes('SALES') && p2Row(f['config'])['field_type'] === 'TEXT');
    if (valid.length === 1 && value) guardianFields[String(valid[0]!['id'])] = value;
  }
  preview.payload['status'] = 'DRAFT';
  preview.payload['custom_fields'] = { ...guardianFields, ...term };
  const label = source['service_label'] ?? (source['kind'] === 'tuition' ? 'رسوم دراسية' : source['kind'] === 'transport' ? 'مواصلات مدرسية' : source['kind']);
  const termLabel = ['الأول', 'الثاني', 'الثالث'][Number(source['term']) - 1] ?? 'غير متحقق';
  preview.payload['line_items'] = lines.map(l => ({ ...l, description: `${String(label)}${source['grade_label'] ? ` | ${source['grade_label']}` : ''}\nالفصل الدراسي ${termLabel}` }));
  return { ...preview, blockers: [...new Set(preview.blockers)], studentNumber: student['student_number'], studentName: student['name'] };
}
export function phase2CreditPreview(original: JsonRow, amount: string, reason: string, date: string, number: string) {
  if (!['SENT', 'FINALIZED'].includes(String(original['status'])) || !original['id'] || !original['contact'] || !original['branch'] || !reason.trim()) throw new Error('issued_original_required');
  const lines = p2Rows(original['line_items']);
  if (lines.length !== 1 || !lines[0]?.['item'] || !lines[0]['tax_rate']) throw new Error('original_line_selection_required');
  if (money(amount) <= 0n || money(amount) > money(original['amount'])) throw new Error('credit_exceeds_original');
  const payload = validateContract('credit', { status: 'DRAFT', contact: original['contact'], branch: original['branch'], currency: original['currency'], credit_note_date: date, credit_note_number: number, tax_amount_type: original['tax_amount_type'], notes: reason, external_id: `rikaz:credit:${original['id']}:${number}`, line_items: [{ ...lines[0], quantity: 1, unit_amount: amount, description: reason }] });
  return { payload, originalInvoiceId: String(original['id']), application: { invoice: original['id'], amount }, noOriginalEdit: true };
}
export function verifyContactReadback(student: P2Row, contact: P2Row, field: string) {
  return contact['external_id'] === student['student_number'] && p2Row(contact['custom_fields'])[field] === student['student_number'] && contactIdentity(contact).includes(student['national_id']);
}