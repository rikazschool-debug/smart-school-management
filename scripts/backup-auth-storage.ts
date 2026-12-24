// Backup of TEST login accounts (Auth admin API) and every Storage object, with an independent verification pass.
// Password hashes are not exposed by the Auth admin API, so this backup lets accounts be recreated but not with their
// old passwords: cleanup must therefore never delete login accounts on the strength of it.
// Usage: bun scripts/backup-auth-storage.ts <storage-inventory.json> <outDir>   (inventory: [{b,n,size,etag}])
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { gzipSync, gunzipSync } from "zlib";
import { createHash } from "crypto";
import { dirname, join } from "path";
import { assertTestUrl } from "./lib/cleanup-policy";
const URL = process.env["SUPABASE_URL"];
assertTestUrl(URL);
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!URL || !key) throw new Error("Test database credentials unavailable");
const admin = createClient(URL, key, { auth: { persistSession: false } });
const [invFile, out] = process.argv.slice(2);
if (!invFile || !out) throw new Error("Storage inventory and output directory required");
const inv = JSON.parse(readFileSync(invFile, "utf8")) as {
  b: string;
  n: string;
  size: number;
  etag: string | null;
}[];
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const md5 = (b: Buffer) => createHash("md5").update(b).digest("hex");

// Auth users (paged)
const users: unknown[] = [];
for (let page = 1; ; page++) {
  const r = await admin.auth.admin.listUsers({ page, perPage: 1000 });
  if (r.error) throw new Error("Auth listing failed");
  users.push(...r.data.users);
  if (r.data.users.length < 1000) break;
}
const authBuf = gzipSync(Buffer.from(users.map((u) => JSON.stringify(u)).join("\n")));
writeFileSync(join(out, "auth-users.ndjson.gz"), authBuf);
const ids = (users as { identities?: unknown[] }[]).reduce(
  (a, u) => a + (u.identities?.length ?? 0),
  0,
);

// Storage objects
const files: {
  b: string;
  n: string;
  size: number;
  sha256: string;
  md5ok: boolean | null;
  error?: string;
}[] = [];
for (const o of inv) {
  const r = await admin.storage.from(o.b).download(o.n);
  if (r.error) {
    files.push({
      b: o.b,
      n: o.n,
      size: -1,
      sha256: "",
      md5ok: null,
      error: String(r.error.message ?? r.error),
    });
    continue;
  }
  const buf = Buffer.from(await r.data.arrayBuffer());
  const p = join(out, "storage", o.b, o.n);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
  const et = o.etag?.replaceAll('"', "") ?? null;
  files.push({
    b: o.b,
    n: o.n,
    size: buf.length,
    sha256: sha(buf),
    md5ok: et && !et.includes("-") ? et === md5(buf) : null,
  });
}
// Verification pass: re-read everything written and compare with the inventory and recorded hashes.
const back = gunzipSync(readFileSync(join(out, "auth-users.ndjson.gz")))
  .toString()
  .split("\n")
  .filter(Boolean).length;
let bad = 0;
for (const [i, f] of files.entries()) {
  const ok =
    !f.error &&
    f.size === inv[i]!.size &&
    f.md5ok !== false &&
    sha(readFileSync(join(out, "storage", f.b, f.n))) === f.sha256;
  if (!ok) {
    bad++;
    console.log("BAD", f.b, f.n, f.error ?? "");
  }
}
const evidence = {
  project: "czoaudsfbinpkwqsmhrd",
  taken_at: new Date().toISOString(),
  auth_users: users.length,
  auth_users_reread: back,
  identities: ids,
  auth_sha256: sha(authBuf),
  password_hashes: "not available via Auth admin API",
  storage_objects: files.length,
  storage_bytes: files.reduce((a, f) => a + Math.max(f.size, 0), 0),
  storage_md5_checked: files.filter((f) => f.md5ok === true).length,
  storage_bad: bad,
  files,
};
writeFileSync(join(out, "auth-storage-evidence.json"), JSON.stringify(evidence, null, 1));
console.log(
  "auth",
  users.length,
  "reread",
  back,
  "identities",
  ids,
  "objects",
  files.length,
  "md5",
  evidence.storage_md5_checked,
  "bad",
  bad,
);
if (bad || back !== users.length) process.exitCode = 1;
