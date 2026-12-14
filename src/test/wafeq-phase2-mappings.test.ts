import { describe, expect, it } from 'vitest';
import { MAPPING_FIELDS } from '../lib/wafeq-model';
import { compatibleMappingOptions, mappingCategory, mappingKindOf, mappingSourceLabel } from '../lib/wafeq-setup';

const account = (id: string, accountType: string) => ({ external_id: id, payload: { account_type: accountType, classification: 'ASSET', is_posting: true } });

describe('phase 2 mapping fields', () => {
  it('uses the existing revenue mapping for the general extra-fee fallback', () => {
    expect(mappingSourceLabel({ category: 'revenue', key: 'revenue.extra' })).toBe('الرسوم الإضافية — التعيين العام');
    expect(mappingCategory('revenue')).toBe('revenue');
  });

  it('stores opening receivables in their own category and accepts only accounts-receivable references', () => {
    expect(mappingCategory('receivable')).toBe('receivable');
    expect(mappingKindOf({ category: 'receivable', key: 'receivable.opening' })).toBe('receivable');
    expect(mappingSourceLabel({ category: 'receivable', key: 'receivable.opening' })).toBe('ذمم الأرصدة الافتتاحية');
    const options = compatibleMappingOptions(MAPPING_FIELDS.receivable[0]!, [account('112', 'ACCOUNTS_RECEIVABLE'), account('116', 'OTHER_CURRENT_ASSETS')]);
    expect(options.map(row => row['external_id'])).toEqual(['112']);
  });

  it('keeps POS commission purchase tax in the existing expense mapping editor', () => {
    expect(mappingSourceLabel({ category: 'expense', key: 'expense.pos_commission' })).toBe('عمولة نقاط البيع وضريبة مشترياتها');
    expect(MAPPING_FIELDS.expense.find(field => field.key === 'tax_rate_id')?.taxTypes).toContain('PURCHASES');
  });
});
