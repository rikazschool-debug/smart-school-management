/** Exact decimal arithmetic shared with the browser; no transport or Node dependencies. */
export function money(value: unknown): bigint {
 const s = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
 if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error('invalid_money');
 const negative = s.startsWith('-'); const [whole = '', fraction = ''] = s.replace(/^-/, '').split('.');
 return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2,'0'))) * (negative ? -1n : 1n);
}
export function moneyText(value: bigint): string { const abs=value<0n?-value:value; return `${value<0n?'-':''}${abs/100n}.${String(abs%100n).padStart(2,'0')}`; }
