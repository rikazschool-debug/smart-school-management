import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
it("an empty metadata inventory cannot count as a successful restore", () => {
  const dir = mkdtempSync(join(tmpdir(), "rikaz-empty-backup-"));
  try {
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({ project: "czoaudsfbinpkwqsmhrd", tables: {} }),
    );
    writeFileSync(
      join(dir, "data-schema.json"),
      JSON.stringify({ tables: {}, enums: {}, foreign_keys: [] }),
    );
    const r = spawnSync("bun", ["scripts/restore-test-backup.ts", dir], {
      encoding: "utf8",
      timeout: 10000,
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("Empty backup inventory cannot prove restoration");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 15_000);
it("restores a foreign key targeting an alternate unique key", () => {
  const dir = mkdtempSync(join(tmpdir(), "rikaz-alternate-key-"));
  try {
    const records = {
      parent: [{ id: "p1", event_key: "event1" }],
      child: [{ id: "c1", event_key: "event1" }],
    };
    const tables: Record<string, unknown> = {};
    for (const [name, rows] of Object.entries(records)) {
      const bytes = gzipSync(Buffer.from(rows.map((r) => JSON.stringify(r)).join("\n")));
      writeFileSync(join(dir, `${name}.ndjson.gz`), bytes);
      tables[name] = {
        rows: 1,
        expected: 1,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    }
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({ project: "czoaudsfbinpkwqsmhrd", tables }),
    );
    const columns = [
      { name: "id", type: "text", not_null: true },
      { name: "event_key", type: "text", not_null: true },
    ];
    writeFileSync(
      join(dir, "data-schema.json"),
      JSON.stringify({
        enums: {},
        tables: {
          parent: { columns, pk: ["id"] },
          child: { columns, pk: ["id"] },
        },
        foreign_keys: [
          {
            table: "child",
            name: "child_event",
            target_schema: "public",
            sql: 'FOREIGN KEY ("event_key") REFERENCES public."parent"("event_key")',
          },
        ],
      }),
    );
    const r = spawnSync("bun", ["scripts/restore-test-backup.ts", dir], {
      encoding: "utf8",
      timeout: 30000,
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("VERIFIED 2 2 public FKs 1");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 45_000);
