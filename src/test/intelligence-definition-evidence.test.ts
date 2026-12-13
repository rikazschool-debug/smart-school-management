import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dirs: string[] = [];
const definition = (key: string, hash = 'a'.repeat(64), acl = '{service_role=X/postgres}') =>
  `map[acl:${acl} config:[search_path=public] key:${key} security_definer:true sha256:${hash}]`;
const policy = `map[key:public.sf_example.read sha256:${'b'.repeat(64)}]`;
const evidence = (functions: string[]) => `map[functions:[${functions.join(' ')}] policies:[${policy}]]`;
function compare(before: string, after: string) {
  const dir = mkdtempSync(join(tmpdir(), 'rikaz-definition-evidence-'));
  dirs.push(dir);
  const a = join(dir, 'before.txt'), b = join(dir, 'after.txt'), result = join(dir, 'result.json');
  writeFileSync(a, before); writeFileSync(b, after);
  execFileSync('python3', ['scripts/intelligence-package3-definitions.py', a, b, result], { stdio: 'pipe' });
  return JSON.parse(readFileSync(result, 'utf8')) as { verified: boolean; functions: number; policies: number };
}
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
describe('independent protected-definition evidence', () => {
  it('compares stable identities independently of aggregate ordering', () => {
    const a = definition('public.sf_a(_id uuid)'), b = definition('public.bank_b(_id uuid)');
    expect(compare(evidence([a, b]), evidence([b, a]))).toEqual(expect.objectContaining({ verified: true, functions: 2, policies: 1 }));
  });
  it('rejects an empty inventory rather than treating it as proof', () => {
    expect(() => compare('map[functions:[] policies:[]]', 'map[functions:[] policies:[]]')).toThrow();
  });
  it('detects one changed definition even with unchanged object counts', () => {
    expect(() => compare(evidence([definition('public.sf_a(_id uuid)')]), evidence([definition('public.sf_a(_id uuid)', 'c'.repeat(64))]))).toThrow();
  });
  it('detects permission changes independently of the definition hash', () => {
    expect(() => compare(evidence([definition('public.sf_a(_id uuid)')]), evidence([definition('public.sf_a(_id uuid)', 'a'.repeat(64), '{authenticated=X/postgres}')]))).toThrow();
  });
});