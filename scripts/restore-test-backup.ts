// Exhaustive PUBLIC DATA restore into isolated PostgreSQL/WASM, never the connected database.
// Auth users, Storage binaries, functions/triggers/RLS and Vault are not restored; do not call this a full project backup.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { TEST_PROJECT } from "./lib/cleanup-policy";

const dir = process.argv[2];
if (!dir) throw new Error("Backup directory required");
const manifestRaw = readFileSync(join(dir, "manifest.json"));
const schemaRaw = readFileSync(join(dir, "data-schema.json"));
const manifest = JSON.parse(manifestRaw.toString()) as {
  project: string;
  tables: Record<string, { rows: number; expected: number; sha256: string; error?: string }>;
};
type Table = {
  columns: { name: string; type: string; not_null: boolean }[];
  pk: string[];
};
const schema = JSON.parse(schemaRaw.toString()) as {
  enums: Record<string, string[]>;
  tables: Record<string, Table>;
  foreign_keys: {
    table: string;
    name: string;
    sql: string;
    target_schema: string;
  }[];
};
if (!Object.keys(manifest.tables).length || !Object.keys(schema.tables).length)
  throw new Error("Empty backup inventory cannot prove restoration");
if (!manifest.project.includes(TEST_PROJECT)) throw new Error("Not the approved test backup");
if (
  JSON.stringify(Object.keys(manifest.tables).sort()) !==
  JSON.stringify(Object.keys(schema.tables).sort())
)
  throw new Error("Incomplete table inventory");
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"';
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const db = new PGlite();
let rows = 0;
try {
  for (const [name, labels] of Object.entries(schema.enums)) {
    await db.exec(
      `CREATE TYPE public.${quote(name)} AS ENUM (${labels.map((v) => "'" + v.replaceAll("'", "''") + "'").join(",")});`,
    );
  }
  for (const [name, t] of Object.entries(schema.tables)) {
    await db.exec(
      `CREATE TABLE public.${quote(name)} (${t.columns.map((c) => `${quote(c.name)} ${c.type}${c.not_null ? " NOT NULL" : ""}`).join(",")}${t.pk.length ? `, PRIMARY KEY (${t.pk.map(quote).join(",")})` : ""});`,
    );
  }
  for (const [name, entry] of Object.entries(manifest.tables)) {
    const bytes = readFileSync(join(dir, name + ".ndjson.gz"));
    if (entry.error || entry.rows !== entry.expected || hash(bytes) !== entry.sha256)
      throw new Error(`Invalid backup: ${name}`);
    const text = gunzipSync(bytes).toString("utf8");
    const records = text
      ? text
          .split("\n")
          .filter(Boolean)
          .map((s) => JSON.parse(s) as unknown)
      : [];
    if (records.length !== entry.rows) throw new Error(`Row count differs: ${name}`);
    const table = `public.${quote(name)}`;
    const batchSize = name === "ie_runs" ? 5 : 500;
    for (let offset = 0; offset < records.length; offset += batchSize) {
      await db.query(
        `INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
        [JSON.stringify(records.slice(offset, offset + batchSize))],
      );
    }
    // Verify every typed row, preserving duplicates; primary-key batches avoid huge JSON query buffers.
    const pk = schema.tables[name]!.pk;
    for (
      let offset = 0;
      offset < records.length || (records.length === 0 && offset === 0);
      offset += pk.length ? batchSize : Math.max(1, records.length)
    ) {
      const expected = pk.length ? records.slice(offset, offset + batchSize) : records;
      const actual = pk.length
        ? `SELECT actual.* FROM ${table} actual JOIN expected ON ${pk.map((c) => `actual.${quote(c)} IS NOT DISTINCT FROM expected.${quote(c)}`).join(" AND ")}`
        : `SELECT * FROM ${table}`;
      const result = await db.query<{ differences: number }>(
        `WITH expected AS (SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)), actual AS (${actual}), diff AS ((SELECT * FROM actual EXCEPT ALL SELECT * FROM expected) UNION ALL (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual)) SELECT count(*)::int AS differences FROM diff`,
        [JSON.stringify(expected)],
      );
      if (result.rows[0]?.differences !== 0) throw new Error(`Restored values differ: ${name}`);
    }
    const count = await db.query<{ n: number }>(`SELECT count(*)::int n FROM ${table}`);
    if (count.rows[0]?.n !== records.length) throw new Error(`Restored count differs: ${name}`);
    rows += records.length;
    console.log("RESTORED", name, records.length);
  }
  const fks = schema.foreign_keys.filter((fk) => fk.target_schema === "public");
  // OpenAPI describes FK targets but not alternate UNIQUE keys. Re-create those
  // keys before FKs; duplicate data fails here rather than weakening integrity.
  const alternateKeys = new Set<string>();
  for (const fk of fks) {
    const target = fk.sql.match(/REFERENCES public\."([^"]+)"\("([^"]+)"\)/);
    if (!target) throw new Error(`Unsupported FK metadata: ${fk.name}`);
    const [, table, column] = target;
    if (!table || !column || !schema.tables[table])
      throw new Error(`Missing FK target: ${fk.name}`);
    const pk = schema.tables[table].pk;
    if (pk.length === 1 && pk[0] === column) continue;
    const key = `${table}:${column}`;
    if (alternateKeys.has(key)) continue;
    await db.exec(`ALTER TABLE public.${quote(table)} ADD UNIQUE (${quote(column)});`);
    alternateKeys.add(key);
  }
  for (const fk of fks)
    await db.exec(
      `ALTER TABLE public.${quote(fk.table)} ADD CONSTRAINT ${quote(fk.name)} ${fk.sql};`,
    );
  const evidence = {
    project: TEST_PROJECT,
    manifestSha256: hash(manifestRaw),
    schemaSha256: hash(schemaRaw),
    tables: Object.keys(schema.tables).length,
    rows,
    publicForeignKeys: fks.length,
    verified: true,
    scope: "public-data-only",
    verifiedAt: new Date().toISOString(),
    excluded: ["auth", "storage binaries", "Vault", "functions/triggers/RLS"],
  };
  writeFileSync(join(dir, "restore-evidence.json"), JSON.stringify(evidence, null, 2));
  console.log("VERIFIED", evidence.tables, rows, "public FKs", fks.length);
} finally {
  await db.close();
}
