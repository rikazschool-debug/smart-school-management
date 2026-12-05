import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

for (const name of ['cairo-regular.ttf', 'cairo-bold.ttf']) {
  test(`${name} contains intact TrueType tables for Arabic reports`, () => {
    const bytes = readFileSync(new URL(`../web/vendor/${name}`, import.meta.url));
    assert.ok(bytes.length >= 12, 'font is empty or truncated');
    assert.equal(bytes.readUInt32BE(0), 0x00010000);
    const count = bytes.readUInt16BE(4);
    assert.ok(count > 0 && count <= 64 && bytes.length >= 12 + count * 16);
    for (let i = 0; i < count; i++) {
      const entry = 12 + i * 16;
      const tag = bytes.toString('ascii', entry, entry + 4);
      const expected = bytes.readUInt32BE(entry + 4);
      const offset = bytes.readUInt32BE(entry + 8);
      const length = bytes.readUInt32BE(entry + 12);
      assert.ok(offset + length <= bytes.length, `${tag} is truncated`);
      const table = Buffer.alloc(Math.ceil(length / 4) * 4);
      bytes.copy(table, 0, offset, offset + length);
      if (tag === 'head') table.fill(0, 8, 12);
      let sum = 0;
      for (let at = 0; at < table.length; at += 4) sum = (sum + table.readUInt32BE(at)) >>> 0;
      assert.equal(sum, expected, `${tag} checksum differs`);
    }
  });
}
