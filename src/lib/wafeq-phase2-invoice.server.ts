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
  delete preview.payload['notes'];
  preview.payload['status'] = 'DRAFT';
  preview.payload['custom_fields'] = { ...guardianFields, ...term };
  const label = source['service_label'] ?? (source['kind'] === 'tuition' ? 'رسوم دراسية' : source['kind'] === 'transport' ? 'مواصلات مدرسية' : source['kind']);
  const termLabel = ['الأول', 'الثاني', 'الثالث'][Number(source['term']) - 1] ?? 'غير متحقق';
  preview.payload['line_items'] = lines.map(l => ({ ...l, description: `${String(label)}${source['grade_label'] ? ` | ${source['grade_label']}` : ''}\nالفصل الدراسي ${termLabel}` }));
  return { ...preview, blockers: [...new Set(preview.blockers)], studentNumber: student['student_number'], studentName: student['name'] };
}
export function phase2CreditPreview(original: JsonRow, amount: string, reason: string, date: string, number: string, lineIndex?: number) {
  if (!['SENT', 'FINALIZED'].includes(String(original['status'])) || !original['id'] || !original['contact'] || !original['branch'] || !reason.trim()) throw new Error('issued_original_required');
  const lines = p2Rows(original['line_items']);
  const index = lineIndex ?? (lines.length === 1 ? 0 : -1), line = lines[index];
  if (!line?.['item'] || !line['tax_rate']) throw new Error('original_line_selection_required');
  const netLine = money(line['unit_amount']) * money(line['quantity']) / 100n - money(line['discount_amount'] ?? '0');
  if (money(amount) <= 0n || money(amount) > money(original['amount']) || money(amount) > netLine) throw new Error('credit_exceeds_original');
  const originalFields = Object.fromEntries(['item','account','tax_rate','tax_exemption_reason','cost_center'].filter(k => line[k] != null).map(k => [k,line[k]]));
  const payload = validateContract('credit', { status: 'DRAFT', contact: original['contact'], branch: original['branch'], currency: original['currency'], credit_note_date: date, credit_note_number: number, tax_amount_type: original['tax_amount_type'], notes: reason, external_id: `rikaz:credit:${original['id']}:${number}:${index}`, line_items: [{ ...originalFields, quantity: 1, unit_amount: amount, description: reason }] });
  return { payload, originalInvoiceId: String(original['id']), application: { invoice: original['id'], amount }, noOriginalEdit: true };
}
export function verifyContactReadback(student: P2Row, contact: P2Row, field: string) {
  return contact['external_id'] === student['student_number'] && p2Row(contact['custom_fields'])[field] === student['student_number'] && contactIdentity(contact).includes(student['national_id']);
}
export type InvoiceDiscount = { kind: 'fixed' | 'percent'; value: string };
export type InvoiceLineEdit = { obligationId: string; quantity: string; unitAmount: string; discount?: InvoiceDiscount | undefined; eligible: boolean };
/** Integer-cent totals; every quantity/price split must retain the existing approved source amount. */
export function combinePhase2Previews(previews: P2Row[], edits: InvoiceLineEdit[], invoiceDiscount: InvoiceDiscount | undefined, rates: P2Row[]) {
  if (!previews.length || previews.length > 10) throw new Error('اختر من بند واحد إلى عشرة بنود');
  const first = previews[0]!, head = p2Row(first['payload']), original = p2Row(first['source']);
  const blockers = previews.flatMap(p => Array.isArray(p['blockers']) ? p['blockers'].map(String) : []);
  const ids = previews.map(p => String(p2Row(p['source'])['id']));
  if (new Set(ids).size !== ids.length) throw new Error('لا يجوز تكرار الاستحقاق في الفاتورة');
  if (previews.some(p => ['contact', 'branch', 'currency', 'tax_amount_type'].some(k => p2Row(p['payload'])[k] !== head[k]) || ['school_id', 'year_id', 'term', 'student_id'].some(k => p2Row(p['source'])[k] !== original[k]))) throw new Error('بنود الفاتورة يجب أن تخص الطالب والفرع والعام والفصل والعملة نفسها');
  const lines = previews.map(p => {
    const source = p2Row(p['source']), payload = p2Row(p['payload']), line = p2Rows(payload['line_items'])[0] ?? {};
    const edit = edits.find(e => e.obligationId === source['id']);
    const quantity = edit?.quantity ?? String(line['quantity'] ?? 1), unitAmount = edit?.unitAmount ?? String(line['unit_amount'] ?? source['approved_gross'] ?? source['amount']);
    const q = money(quantity); if (q <= 0n || q > 100000000n) throw new Error('كمية غير صالحة');
    const gross = (q * money(unitAmount) + 50n) / 100n;
    const approved = money(source['approved_gross'] ?? source['amount']); if (gross !== approved) throw new Error('الكمية والسعر يجب أن يحافظا على مبلغ ركاز المعتمد؛ لا يُستخدم سعر صنف وافق');
    const saved = money(payload['discount_amount'] ?? line['discount_amount'] ?? '0');
    if (saved < 0n || saved > gross) throw new Error('خصم المصدر غير صالح');
    const extra = edit?.discount ? money(distributeDiscount([moneyText(gross - saved)], edit.discount)[0]) : 0n;
    return { sourceId: String(source['id']), line: { ...line, quantity, unit_amount: unitAmount } as P2Row, gross, saved, extra, eligible: edit?.eligible !== false, discountAccount: payload['discount_account'] ?? line['discount_account'] };
  });
  const allocationBase = lines.filter(l => l.eligible).map(l => moneyText(l.gross - l.saved - l.extra));
  if (invoiceDiscount && !allocationBase.length) throw new Error('اختر بندًا مستحقًا لخصم الفاتورة');
  const allocated = invoiceDiscount ? distributeDiscount(allocationBase, invoiceDiscount).map(money) : allocationBase.map(() => 0n);
  let index = 0; const totals = { gross: 0n, savedDiscount: 0n, extraDiscount: 0n, subtotal: 0n, tax: 0n, total: 0n };
  const detail = lines.map(l => {
    const invoiceAmount = l.eligible ? allocated[index++] ?? 0n : 0n, discount = l.saved + l.extra + invoiceAmount, net = l.gross - discount;
    const rate = rates.find(r => r['id'] === l.line['tax_rate'] && r['is_active'] !== false && r['tax_type'] === 'SALES');
    let tax = 0n, base = net;
    if (!rate || rate['rate'] == null) blockers.push(`البند ${l.sourceId}: معدل الضريبة النظامي غير متحقق`);
    else { const percent = money(rate['rate']); if (percent < 0n) throw new Error('معدل ضريبة غير صالح'); if (l.line['tax_exemption_reason'] && percent !== 0n) blockers.push(`البند ${l.sourceId}: سبب المعاملة الصفرية لا يطابق معدل الضريبة`); if (head['tax_amount_type'] === 'TAX_INCLUSIVE') { tax = (net * percent + (10000n + percent) / 2n) / (10000n + percent); base = net - tax; } else if (head['tax_amount_type'] === 'TAX_EXCLUSIVE') tax = (net * percent + 5000n) / 10000n; else blockers.push('سياسة احتساب الضريبة غير معتمدة'); }
    if (discount > 0n) blockers.push(`البند ${l.sourceId}: واجهة وافق الموثقة تدعم خصم رأس الفاتورة؛ توزيع خصم متعدد الضرائب يحتاج تمثيلًا محاسبيًا معتمدًا قبل الإرسال`);
    if (discount > 0n && !l.discountAccount) blockers.push(`البند ${l.sourceId}: حساب خصم المبيعات غير معتمد`);
    const total = base + tax;
    totals.gross += l.gross; totals.savedDiscount += l.saved; totals.extraDiscount += l.extra + invoiceAmount; totals.subtotal += base; totals.tax += tax; totals.total += total;
    return { ...l.line, sourceId: l.sourceId, discount_amount: moneyText(discount), ...(l.discountAccount ? { discount_account: l.discountAccount, discount_tax_rate: l.line['tax_rate'], ...(l.line['tax_exemption_reason'] ? { discount_tax_exemption_reason: l.line['tax_exemption_reason'] } : {}) } : {}), gross: moneyText(l.gross), savedDiscount: moneyText(l.saved), lineDiscount: moneyText(l.extra), invoiceDiscount: moneyText(invoiceAmount), net: moneyText(base), tax: moneyText(tax), total: moneyText(total), rate: rate?.['rate'] ?? null, eligible: l.eligible };
  });
  const { discount_amount: _amount, discount_account: _account, discount_tax_rate: _rate, ...header } = head;
  return { studentName: first['studentName'], studentNumber: first['studentNumber'], branchName: first['branchName'], yearName: first['yearName'], term: first['term'], sourceIds: ids, payload: { ...header, status: 'DRAFT', external_id: `rikaz:phase2:${ids.sort().join(':')}`, line_items: detail.map(({ sourceId: _id, gross: _g, savedDiscount: _s, lineDiscount: _l, invoiceDiscount: _i, net: _n, tax: _t, total: _total, rate: _r, eligible: _e, discount_amount: _da, discount_account: _dac, discount_tax_rate: _dtr, discount_tax_exemption_reason: _dte, ...line }) => line) }, lines: detail, totals: Object.fromEntries(Object.entries(totals).map(([k,v]) => [k, moneyText(v)])), blockers: [...new Set(blockers)], realSendAllowed: false };
}
