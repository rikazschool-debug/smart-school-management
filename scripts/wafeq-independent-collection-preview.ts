/** Offline proposal only. Never imports a database client, credentials or a transport. */
import { readFileSync, writeFileSync } from 'node:fs';
import { requestHash, validateContract, type JsonRow } from '../src/lib/wafeq/financial';
const input = process.argv[2], output = process.argv[3];
if (!input || !output) throw new Error('read_evidence_and_output_required');
const evidence = JSON.parse(readFileSync(input, 'utf8')) as JsonRow;
const account = evidence['account'] as JsonRow;
const item = evidence['item'] as JsonRow;
const taxes = (evidence['tax'] as JsonRow)['results'] as JsonRow[];
const tax = taxes.find(r => r['id'] === item['revenue_tax_rate']);
if (evidence['writes'] !== 0 || account['account_code'] !== '116' || account['is_payment_enabled'] !== true || account['is_posting'] !== true || item['is_active'] !== true || !tax || tax['rate'] !== 0.15 || tax['tax_type'] !== 'SALES') throw new Error('verified_reference_evidence_required');
const reference = 'SYN-P2-20261216-01';
// Placeholders intentionally cannot be mistaken for persisted provider/student identities.
const contact = 'PENDING_VERIFIED_SYNTHETIC_CONTACT';
const invoiceId = 'PENDING_ISSUED_SYNTHETIC_INVOICE';
const invoice = validateContract('invoice', {
 contact, currency: 'SAR', invoice_date: '2026-12-16', invoice_due_date: '2026-12-16',
 invoice_number: reference, external_id: `${reference}:invoice`, status: 'DRAFT',
 branch: 'br_PXkHQUgRqcUirChVrviAuL', tax_amount_type: 'TAX_INCLUSIVE',
 notes: 'اختبار صناعي مستقل فقط؛ لا يمثل بيعًا أو مديونية لطالبة حقيقية.',
 line_items: [{ description: 'الزي المدرسي — سيناريو قبول صناعي مستقل', quantity: 1, unit_amount: '250.00', item: item['id'], account: item['revenue_account'], tax_rate: tax['id'] }],
});
const payment = validateContract('payment', {
 contact, currency: 'SAR', date: '2026-12-16', amount: '100.00',
 paid_through_account: account['id'], external_id: `${reference}:payment`,
 invoice_payments: [{ invoice: invoiceId, amount: '100.00', amount_to_pcy: '100.00' }],
});
const proposal = {
 reference, status: 'AWAITING_EXPLICIT_APPROVAL', environment: 'isolated_synthetic_preparation',
 connection: 'b95a27b8-6adc-4f04-b752-1b8e1d7850f5', organization: 'org_jCBmR86vFM3esU',
 school: 'مدارس الضاحية الأهلية للبنات', student: { name: 'طالبة اختبار التحصيل المستقلة', proposedTestReference: reference, synthetic: true, persistedStudentId: null, verifiedContactId: null },
 invoice: { payload: invoice, persistedId: null, gross: '250.00', net: '217.39', tax: '32.61', taxPercent: 15 },
 payment: { payload: payment, persistedCollectionId: null, method: 'mada', outletId: '2ae3f538-960c-4b96-8a8e-c342604ed678', accountCode: '116', expectedInvoiceBalance: '150.00', count: 1 },
 blockers: ['specific_fixture_and_invoice_approval_required', 'synthetic_identity_and_contact_readback_required', 'D18_approved_only_2026_12_14_not_proposed_2026_12_16', 'issued_invoice_readback_required', 'separate_payment_send_approval_required'],
 scope: { financialWrites: 0, recordedCollections: 0, generalPosting: false, publish: false, old150And200Untouched: true, previous250ReceiptUntouched: true },
 approval: 'إنشاء حالة صناعية مستقلة وعميلها فقط في البيئة المعزولة/الراء، واعتماد فترة اختبار 16 ديسمبر دون تغيير التاريخ أو التفعيل العام، ثم إنشاء مسودة الفاتورة250 فقط. إصدارها وإرسال السداد100 يحتاجان اعتمادًا محددًا لاحقًا.',
};
writeFileSync(output, JSON.stringify({ ...proposal, previewHash: requestHash(proposal) }, null, 2) + '\n');
console.log(JSON.stringify({ reference, invoiceTotal: 250, payment: 100, expectedBalance: 150, status: proposal.status, financialWrites: 0, blockers: proposal.blockers }));
