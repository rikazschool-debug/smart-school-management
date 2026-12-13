import { it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
it('an empty metadata inventory cannot count as a successful restore', () => {
 const dir=mkdtempSync(join(tmpdir(),'rikaz-empty-backup-'));
 try {
  writeFileSync(join(dir,'manifest.json'),JSON.stringify({project:'czoaudsfbinpkwqsmhrd',tables:{}}));
  writeFileSync(join(dir,'data-schema.json'),JSON.stringify({tables:{},enums:{},foreign_keys:[]}));
  const r=spawnSync('bun',['scripts/restore-test-backup.ts',dir],{encoding:'utf8',timeout:10000});
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('Empty backup inventory cannot prove restoration');
 } finally {rmSync(dir,{recursive:true,force:true});}
});
