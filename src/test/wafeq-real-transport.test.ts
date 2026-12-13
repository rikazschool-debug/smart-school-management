import { describe, expect, it, vi } from 'vitest';
import { createWafeqHttpProvider } from '../lib/wafeq-transport.server';
import { dispatchFinancial, recoverFinancial } from '../lib/wafeq/worker';
import { validateContract, collectionEligibility } from '../lib/wafeq/financial';
describe('installed real transport with substitute HTTP only', () => {
  it('disabled financial posting stops before any HTTP request', async () => {
    const network = vi.fn(); const p = createWafeqHttpProvider({ kind: 'apiKey', value: 'synthetic' }, async () => false, network);
    await expect(p.request({ kind: 'contact', method: 'POST', payload: { name: 'x' }, organization: 'org', idempotencyKey: crypto.randomUUID(), path: '' })).rejects.toThrow('external_posting_disabled'); expect(network).not.toHaveBeenCalled();
  });
  it('2xx requires matching current-state readback', async () => {
    const network = vi.fn().mockResolvedValueOnce(new Response('{"id":"doc"}', { status: 201 })).mockResolvedValueOnce(new Response('{"id":"doc","name":"x","external_id":"fact"}'));
    const p = createWafeqHttpProvider({ kind: 'apiKey', value: 'synthetic' }, async () => true, network);
    expect(await dispatchFinancial(p, { kind: 'contact', method: 'POST', payload: { name: 'x', external_id: 'fact' }, organization: 'org', idempotencyKey: crypto.randomUUID() })).toMatchObject({ outcome: 'succeeded', result: { readbackVerified: true } });
    expect(network).toHaveBeenCalledTimes(2);
  });
  it('mismatching readback stays unknown, not retryable', async () => {
    const network = vi.fn().mockResolvedValueOnce(new Response('{"id":"doc"}', { status: 201 })).mockResolvedValueOnce(new Response('{"id":"doc","name":"changed"}'));
    const p = createWafeqHttpProvider({ kind: 'apiKey', value: 'synthetic' }, async () => true, network);
    expect((await dispatchFinancial(p, { kind: 'contact', method: 'POST', payload: { name: 'x' }, organization: 'org', idempotencyKey: crypto.randomUUID() })).outcome).toBe('unknown');
  });
  it('recovery enumerates beyond page twenty and proves complete uniqueness', async () => {
    let page = 0; const network = vi.fn(async () => new Response(JSON.stringify({ results: page === 24 ? [{ id: 'doc', name: 'x', external_id: 'fact' }] : [], next: ++page < 25 ? `https://api.wafeq.com/v1/contacts/?page=${page}` : null })));
    const p = createWafeqHttpProvider({ kind: 'apiKey', value: 'synthetic' }, async () => true, network);
    expect((await recoverFinancial(p, { kind: 'contact', method: 'POST', payload: { name: 'x', external_id: 'fact' }, organization: 'org', idempotencyKey: crypto.randomUUID() })).outcome).toBe('succeeded'); expect(network).toHaveBeenCalledTimes(25);
  });
  it('resource schemas preserve approved contact tax fields and item prices', () => {
    expect(validateContract('contact', { name: 'x', tax_registration_number: 'approved', revenue_account: 'wrong-resource' })).toEqual({ name: 'x', tax_registration_number: 'approved' });
    expect(validateContract('item', { name: 'x', unit_price: '10.00', revenue_account: 'a' })).toMatchObject({ unit_price: '10.00', revenue_account: 'a' });
  });
  it('PATCH accepts only supplied writable fields without requiring create fields', () => expect(validateContract('contact', { tax_registration_number: 'approved' }, 'PATCH')).toEqual({ tax_registration_number: 'approved' }));
  it('an unfinished non-bank collection is not a new completed payment', () => expect(collectionEligibility({ method: 'cash', status: 'draft' })).toContain('collection_not_completed'));
});