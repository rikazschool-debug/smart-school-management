import "./lib/user-pool.ts";
// Fixture for the fingerprint-devices connected-service journey: one group with an owner (may manage the link)
// and a teacher (may not). Writes /tmp/browser/fp-int/fixture.json; remove it with --teardown.
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";

const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env["VITE_SUPABASE_URL"],
  PK = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (
  !URL?.includes("czoaudsfbinpkwqsmhrd") ||
  !PK ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw Error("test DB only");
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey)
  throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const shim =
  (key: string) =>
  (input: RequestInfo | URL, init: RequestInit = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const tr = new TestRun(admin, "fp-int-fixture");
const run = Date.now(),
  password = `Fpint-${crypto.randomUUID()}`;
const fixture = "/tmp/browser/fp-int/fixture.json";
let org = "";
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw Error(`${what}: ${JSON.stringify(r.error)}`);
  return r.data;
};
type Account = { id: string; email: string; password: string };
const accounts: Record<string, Account> = {};
async function user(tag: string) {
  const email = `fpint-${tag}-${run}@rikaz.test`;
  const made = must(
    (await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `اختبار البصمة ${tag}` },
    })) as { data: { user: { id: string } }; error: unknown },
    "user",
  );
  tr.addUser(made.user.id);
  const c = createClient(URL!, PK!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK!) },
  });
  must(await c.auth.signInWithPassword({ email, password }), "sign in");
  accounts[tag] = { id: made.user.id, email, password };
  return { c, id: made.user.id };
}
async function cleanup() {
  await tr.deleteNotifications();
  if (org) await tr.purgeOrg(org);
  for (const id of tr.users) await admin.auth.admin.deleteUser(id);
}
if (process.argv.includes("--teardown")) {
  if (!existsSync(fixture)) process.exit(0);
  const f = JSON.parse(readFileSync(fixture, "utf8")) as {
    org: string;
    schools: string[];
    users: Account[];
  };
  org = f.org;
  f.schools.forEach((s) => tr.addSchool(s));
  f.users.forEach((u) => tr.addUser(u.id));
  await cleanup();
  console.log("fp-int fixture removed");
  process.exit(0);
}
const owner = await user("owner"),
  teacher = await user("teacher");
org = must(
  await owner.c.rpc("create_organization", {
    _org_name: `مجموعة البصمة المتصلة ${run}`,
    _school_name: "مدرسة البصمة أ",
  }),
  "org",
) as string;
const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")
  .id as string;
tr.addSchool(A);
must(
  await admin.from("memberships").insert({
    user_id: teacher.id,
    org_id: org,
    school_id: A,
    role: "teacher",
    is_active: true,
  }),
  "teacher membership",
);
writeFileSync(
  fixture,
  JSON.stringify(
    {
      org,
      schools: [A],
      A,
      pw: password,
      users: Object.values(accounts),
      creds: Object.fromEntries(Object.entries(accounts).map(([k, v]) => [k, v.email])),
    },
    null,
    2,
  ),
);
console.log("KEEP", fixture, org);
