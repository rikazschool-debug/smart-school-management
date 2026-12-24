// Deterministic SHA-256 content fingerprints of the five finance tables (sorted by fixed keys, canonical JSON with
// sorted keys). Read-only. Modes: live (service role on the TEST db) | backup <dir> | selftest <dir> (mutates an
// in-memory copy of the backup only, proving add/delete/amount/status/allocation/receipt/student/year edits are caught).
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { gunzipSync } from "zlib";
import { createHash } from "crypto";
import { assertTestUrl } from "./lib/cleanup-policy";
export const TABLES: Record<string, string[]> = {
  sf_collections: ["id"],
  sf_receipts: ["id"],
  sf_obligations: ["id"],
  sf_credit_moves: ["id"],
  sf_allocations: ["collection_id", "obligation_id"],
};
const canon = (v: unknown): string =>
  v === null || typeof v !== "object"
    ? JSON.stringify(v)
    : Array.isArray(v)
      ? `[${v.map(canon).join(",")}]`
      : `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
          .join(",")}}`;
export function fp(rows: unknown[], pk: string[]) {
  const s = [...rows].sort((a, b) => {
    for (const k of pk) {
      const c = String(a[k]).localeCompare(String(b[k]));
      if (c) return c;
    }
    return 0;
  });
  return {
    rows: s.length,
    sha256: createHash("sha256").update(s.map(canon).join("\n")).digest("hex"),
  };
}
const fromBackup = (dir: string, t: string) =>
  gunzipSync(readFileSync(`${dir}/${t}.ndjson.gz`))
    .toString()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
async function live(excludeOrgs: string[] = []) {
  const URL = process.env["SUPABASE_URL"];
  assertTestUrl(URL);
  const a = createClient(URL!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
    auth: { persistSession: false },
  });
  const out = {};
  // excludeOrgs: synthetic test orgs whose append-only finance rows must not count as changes to the original rows
  const xs = new Set<string>();
  for (const o of excludeOrgs) {
    const r = await a.from("schools").select("id").eq("org_id", o);
    if (r.error) throw r.error;
    r.data.forEach((x) => xs.add(x.id));
  }
  const xcol = new Set<string>();
  for (const [t, pk] of Object.entries(TABLES)) {
    let rows: unknown[] = [];
    for (let f = 0; ; f += 1000) {
      let q = a.from(t).select("*");
      for (const k of pk) q = q.order(k);
      const r = await q.range(f, f + 999);
      if (r.error) throw r.error;
      rows.push(...r.data);
      if (r.data.length < 1000) break;
    }
    if (xs.size) {
      if (t === "sf_allocations") rows = rows.filter((x) => !xcol.has(x.collection_id));
      else if (t === "sf_credit_moves") rows = rows.filter((x) => !excludeOrgs.includes(x.org_id));
      else {
        const drop = rows.filter((x) => xs.has(x.school_id));
        if (t === "sf_collections") drop.forEach((x) => xcol.add(x.id));
        rows = rows.filter((x) => !xs.has(x.school_id));
      }
    }
    out[t] = fp(rows, pk);
  }
  return out;
}
const [mode, dir] = process.argv.slice(2);
if (mode === "live") console.log(JSON.stringify(await live(), null, 1));
else if (mode === "live-excluding")
  console.log(JSON.stringify(await live(dir!.split(",")), null, 1));
else if (mode === "backup")
  console.log(
    JSON.stringify(
      Object.fromEntries(Object.entries(TABLES).map(([t, pk]) => [t, fp(fromBackup(dir!, t), pk)])),
      null,
      1,
    ),
  );
else if (mode === "selftest") {
  let pass = 0,
    fail = 0;
  const ok = (n: string, c: boolean) => {
    console.log(`${c ? "PASS" : "FAIL"} ${n}`);
    if (c) {
      pass++;
    } else {
      fail++;
    }
  };
  const mut = (t: string, name: string, f: (rows: unknown[]) => void) => {
    const rows = fromBackup(dir!, t);
    const base = fp(rows, TABLES[t]!);
    const copy = structuredClone(rows);
    f(copy);
    const after = fp(copy, TABLES[t]!);
    ok(`${t}: ${name} changes sha256`, base.sha256 !== after.sha256);
  };
  const sumKeep = (rows: unknown[], col: string) => {
    const a = rows[0],
      b = rows[1];
    const d = 1;
    a[col] = Number(a[col]) + d;
    b[col] = Number(b[col]) - d;
  };
  mut("sf_collections", "row added", (r) =>
    r.push({ ...r[0], id: "00000000-0000-0000-0000-000000000001" }),
  );
  mut("sf_collections", "row deleted", (r) => r.pop());
  mut("sf_collections", "amount swapped (count+total equal)", (r) => sumKeep(r, "amount"));
  mut("sf_collections", "status changed", (r) => {
    r[0].status = r[0].status === "void" ? "posted" : "void";
  });
  mut("sf_allocations", "allocation moved (count+total equal)", (r) => sumKeep(r, "amount"));
  mut("sf_receipts", "receipt data edited", (r) => {
    const k = Object.keys(r[0]).find((x) => typeof r[0][x] === "string" && x !== "id")!;
    r[0][k] = r[0][k] + "x";
  });
  mut("sf_obligations", "student link changed", (r) => {
    [r[0].student_id, r[1].student_id] = [
      r[1].student_id,
      r[0].student_id === r[1].student_id
        ? "00000000-0000-0000-0000-000000000002"
        : r[0].student_id,
    ];
  });
  mut("sf_obligations", "year link changed", (r) => {
    r[0].year_id = "00000000-0000-0000-0000-000000000003";
  });
  mut("sf_credit_moves", "amount edited", (r) => {
    r[0].amount = Number(r[0].amount) + 1;
  });
  const same = Object.entries(TABLES).every(([t, pk]) => {
    const rows = fromBackup(dir!, t);
    return fp(rows, pk).sha256 === fp([...rows].reverse(), pk).sha256;
  });
  ok("row order independent (deterministic)", same);
  console.log(`selftest ${pass}/${pass + fail}`);
  if (fail) process.exit(1);
}
