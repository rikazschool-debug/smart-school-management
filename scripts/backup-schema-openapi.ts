// Builds tables.json + data-schema.json for backup-test-db/restore-test-backup from the TEST project's PostgREST OpenAPI
// (service role, read-only). Single-column public FKs only. Refuses any other project.
// Usage: bun scripts/backup-schema-openapi.ts <outDir>
import { writeFileSync, mkdirSync } from "fs";
import { assertTestUrl } from "./lib/cleanup-policy";
const URL = process.env["SUPABASE_URL"];
assertTestUrl(URL);
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
const out = process.argv[2];
if (!out) throw new Error("output dir required");
mkdirSync(out, { recursive: true });
const spec = await (
  await fetch(`${URL}/rest/v1/`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/openapi+json",
    },
  })
).json();
const enums: Record<string, string[]> = {},
  tables: Record<string, unknown> = {},
  fks: unknown[] = [],
  inv: Record<string, string[]> = {};
const views = new Set<string>(
  Object.entries(spec.paths ?? {})
    .filter(([p, v]) => p !== "/" && !p.startsWith("/rpc/") && !v.post)
    .map(([p]) => p.slice(1)),
);
for (const [name, def] of Object.entries<unknown>(spec.definitions ?? {})) {
  if (views.has(name)) continue;
  const req = new Set<string>(def.required ?? []);
  const pk: string[] = [];
  const columns: unknown[] = [];
  for (const [col, p] of Object.entries<unknown>(def.properties ?? {})) {
    let type: string = p.format ?? p.type;
    if (p.enum && type.startsWith("public.")) {
      enums[type.slice(7)] = p.enum;
      type = `public."${type.slice(7)}"`;
    } else if (type.startsWith("public.")) type = "text";
    if (p.type === "array" && p.items?.format)
      type = p.items.format.replace(/^public\./, "") + "[]";
    type =
      (
        {
          int32: "integer",
          int64: "bigint",
          double: "double precision",
          float: "real",
          "character varying": "text",
          character: "text",
        } as Record<string, string>
      )[type] ?? type;
    if (type.endsWith("[]"))
      type = type.replace(
        /^(int32|int64|character varying)\[\]$/,
        (m, b) =>
          (
            ({
              int32: "integer",
              int64: "bigint",
              "character varying": "text",
            }) as Record<string, string>
          )[b] + "[]",
      );
    columns.push({ name: col, type, not_null: req.has(col) });
    const d: string = p.description ?? "";
    if (d.includes("<pk/>")) pk.push(col);
    const fk = d.match(/<fk table='([^']+)' column='([^']+)'\/>/);
    if (fk)
      fks.push({
        table: name,
        name: `${name}_${col}_bkfk`,
        sql: `FOREIGN KEY ("${col}") REFERENCES public."${fk[1]}"("${fk[2]}")`,
        target_schema: "public",
      });
  }
  tables[name] = { columns, pk };
  inv[name] = pk.length ? pk : [columns[0].name];
}
writeFileSync(`${out}/tables.json`, JSON.stringify(inv));
writeFileSync(`${out}/data-schema.json`, JSON.stringify({ enums, tables, foreign_keys: fks }));
console.log(
  "tables",
  Object.keys(tables).length,
  "enums",
  Object.keys(enums).length,
  "fks",
  fks.length,
);
