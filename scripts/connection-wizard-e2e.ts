import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  pk = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const adminUrl = process.env["SUPABASE_URL"],
  adminKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url?.includes("czoaudsfbinpkwqsmhrd") ||
  !pk ||
  !adminUrl?.includes("czoaudsfbinpkwqsmhrd") ||
  !adminKey
)
  throw Error("test DB only");
const admin = createClient(adminUrl, adminKey, {
  auth: { persistSession: false },
});
const path = "/tmp/browser/fp-int/fixture.json";
const f = JSON.parse(readFileSync(path, "utf8")) as {
  org: string;
  A: string;
  B?: string;
  schools: string[];
  pw: string;
  creds: Record<string, string>;
  students?: string[];
};
const shim = (input: RequestInfo | URL, init: RequestInit = {}) => {
  const h = new Headers(init.headers);
  if (h.get("Authorization") === `Bearer ${pk}`) h.delete("Authorization");
  h.set("apikey", pk);
  return fetch(input, { ...init, headers: h });
};
async function login(tag: string) {
  const email = f.creds[tag];
  if (!email) throw Error("fixture missing");
  const c = createClient(url, pk, {
    auth: { persistSession: false },
    global: { fetch: shim },
  });
  const r = await c.auth.signInWithPassword({ email, password: f.pw });
  if (r.error) throw r.error;
  return c;
}
const owner = await login("owner"),
  teacher = await login("teacher");
if (process.argv.includes("seed")) {
  if (!f.B) {
    const r = await owner.rpc("org_school_save", {
      _org: f.org,
      _id: null,
      _name: "مدرسة الربط ب",
      _code: null,
      _city: null,
      _stage_type: null,
    });
    if (r.error) throw r.error;
    f.B = String(r.data);
    f.schools.push(f.B);
    writeFileSync(path, JSON.stringify(f));
  }
  const s = await admin
    .from("students")
    .insert([
      { school_id: f.A, full_name: "طالب الربط أ" },
      { school_id: f.B, full_name: "طالب الربط ب" },
    ])
    .select("id");
  if (s.error) throw s.error;
  f.students = s.data.map((r) => String(r.id));
  writeFileSync(path, JSON.stringify(f));
  console.log("Test schools and synthetic students ready");
  process.exit(0);
}
let ok = 0,
  bad = 0;
const check = (name: string, pass: boolean) => {
  if (pass) {
    ok++;
  } else {
    bad++;
  }
  console.log(pass ? "PASS" : "FAIL", name);
};
const keys = await owner.rpc("api_keys_list", { _org: f.org });
if (keys.error) throw keys.error;
type Key = {
  id: string;
  name: string;
  env: string;
  scopes: Record<string, unknown>;
};
const rows = keys.data as Key[];
const incoming = rows.find((k) => k.name === "ربط القبول التجريبي"),
  read = rows.find((k) => k.name === "ربط طلاب تجريبي");
if (!incoming || !read || !f.B) throw Error("run browser journey first");
check(
  "teacher cannot list own organization's connections",
  !!(await teacher.rpc("api_keys_list", { _org: f.org })).error,
);
check(
  "teacher cannot create a connection",
  !!(
    await teacher.rpc("api_key_save", {
      _org: f.org,
      _id: null,
      _p: {
        name: "forged",
        system_name: "forged",
        env: "test",
        school_ids: [f.A],
        scopes: read.scopes,
      },
      _reason: null,
    })
  ).error,
);
check(
  "teacher cannot edit an existing connection",
  !!(
    await teacher.rpc("api_key_save", {
      _org: f.org,
      _id: read.id,
      _p: {
        name: "forged",
        system_name: "forged",
        env: "test",
        school_ids: [f.A],
        scopes: read.scopes,
      },
      _reason: "test",
    })
  ).error,
);
check(
  "teacher cannot execute the explorer",
  !!(
    await teacher.rpc("api_explore", {
      _key: incoming.id,
      _method: "POST",
      _path: "admissions",
      _q: {},
      _body: {},
    })
  ).error,
);
const hash = await admin.from("api_keys").select("key_hash").eq("id", incoming.id).single();
if (hash.error) throw hash.error;
const call = async (body: Record<string, unknown>, idem: string) => {
  const r = await admin.rpc("_api_call", {
    _hash: hash.data.key_hash,
    _env: "live",
    _ip: "198.51.100.7",
    _method: "POST",
    _path: ["admissions"],
    _q: {},
    _body: body,
    _idem: idem,
  });
  if (r.error) throw r.error;
  return r.data as { status: number };
};
const input = {
  school_id: f.B,
  external_id: "scope-refused",
  student_name: "غير مسموح",
  guardian_phone: "0551112222",
};
check(
  "receiver rejects a school outside the key's scope",
  (await call(input, crypto.randomUUID())).status === 403,
);
const apps = await admin.from("ad_applications").select("id,school_id").eq("org_id", f.org);
if (apps.error) throw apps.error;
check(
  "browser request saved exactly once in school A",
  apps.data.length === 1 && apps.data[0]?.school_id === f.A,
);
check(
  "no incoming record reached school B",
  apps.data.every((r) => r.school_id !== f.B),
);
const readProbe = await owner.rpc("api_explore", {
  _key: read.id,
  _method: "GET",
  _path: "students",
  _q: { school_id: f.B },
  _body: null,
});
check(
  "read explorer refuses school B",
  !readProbe.error && (readProbe.data as { status: number }).status === 403,
);
console.log(`${ok} passed / ${bad} failed`);
if (bad) process.exit(1);
