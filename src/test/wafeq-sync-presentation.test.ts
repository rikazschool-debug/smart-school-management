import { expect, it } from 'vitest';
import { wafeqSyncPresentation } from '@/lib/wafeq-sync-stats';

it('separates the six synchronization states from the accounting document state', () => {
  expect(wafeqSyncPresentation('blocked', null).label).toBe('غير مرتبط');
  expect(wafeqSyncPresentation('pending', null).label).toBe('جاهز للإرسال');
  expect(wafeqSyncPresentation('processing', null).label).toBe('قيد الإرسال');
  expect(wafeqSyncPresentation('succeeded', 'inv_1').label).toBe('تمت المزامنة');
  expect(wafeqSyncPresentation('failed', null).label).toBe('فشل الإرسال');
  expect(wafeqSyncPresentation('unknown', null).label).toBe('يحتاج مراجعة');
  expect(wafeqSyncPresentation('needs_review', 'inv_1').label).toBe('يحتاج مراجعة');
  expect(wafeqSyncPresentation('succeeded', 'inv_1').accountingStatus).toBe('مستقلة عن المزامنة');
});
