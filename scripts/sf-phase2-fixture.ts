import "./lib/user-pool.ts";
// Phase-2 signed-in review fixture: isolated org, 4 temporary users (owner/accountant/authorized collector/unauthorized staff),
// 2 synthetic students + 1 guardian. No Wafeq link, no real data. setup → /tmp/browser/sfp2/fixture.json; disable bans users + revokes sessions.
// Run: NODE_PATH=node_modules bun scripts/sf-phase2-fixture.ts setup|disable
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const FX = "/tmp/browser/sfp2/fixture.json";
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
if (process.argv[2] === "disable") {
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  for (const u of Object.values(fx.users) as unknown[]) {
    must(await admin.auth.admin.updateUserById(u.id, { ban_duration: "876000h" }), "ban");
    await admin
      .from("memberships")
      .update({ is_active: false })
      .eq("user_id", u.id)
      .eq("org_id", fx.org);
  }
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/logout?scope=global`, {
    method: "POST",
    headers: {
      apikey: PK,
      Authorization: `Bearer ${Object.values(fx.users)[0].token}`,
    },
  }).catch(() => null);
  const ok = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PK, "content-type": "application/json" },
    body: JSON.stringify({
      email: Object.values(fx.users)[1].email,
      password: fx.pw,
    }),
  });
  console.log(
    "disabled",
    Object.keys(fx.users).length,
    "users; logout",
    r?.status,
    "; sign-in after disable status",
    ok.status,
  );
  await admin.from("schools").update({ is_active: false }).eq("org_id", fx.org);
  process.exit(0);
}
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
const users: Record<string, unknown> = {};
async function user(tag: string, name: string) {
  const email = `sfp2-${tag}-${run}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: name },
    }),
    "user",
  );
  await admin.from("profiles").update({ full_name: name }).eq("id", u.user.id);
  const c = client();
  const s = must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  users[tag] = { id: s.user.id, email, token: s.session.access_token };
  return { c, id: s.user.id as string };
}
process.on("uncaughtException", async (e) => {
  console.error("setup failed:", e.message);
  for (const u of Object.values(users))
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
  process.exit(1);
});
const owner = await user("owner", "مدير نظام مؤقت"),
  acc = await user("accountant", "محاسب مؤقت"),
  col = await user("collector", "موظف تحصيل مؤقت"),
  no = await user("noperm", "موظف غير مصرح مؤقت");
const org = must(
  await owner.c.rpc("create_organization", {
    _org_name: `مراجعة المرحلة الثانية ${run}`,
    _school_name: "مدرسة اصطناعية",
  }),
  "org",
) as string;
const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
  .id as string;
for (const [u, acts] of [
  [acc, ["view", "collect", "discount", "transport", "export"]],
  [col, ["view", "collect"]],
] as const) {
  must(
    await admin
      .from("memberships")
      .insert({ user_id: u.id, org_id: org, school_id: A, role: "teacher" }),
    "m",
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: u.id,
      _changes: {
        overrides: acts.map((action) => ({
          section: "student_finance",
          action,
          effect: "grant",
          scope: "branch",
        })),
      },
      _reason: "مراجعة المرحلة الثانية",
    }),
    "grant",
  );
}
must(
  await admin
    .from("memberships")
    .insert({ user_id: no.id, org_id: org, school_id: A, role: "teacher" }),
  "m-no",
);
const stu = async (n: string, b: string) =>
  must(
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: n,
        birth_date: b,
        status: "active",
        national_id: "2" + String(run + Number(b.slice(-1))).slice(-9),
      })
      .select("id")
      .single(),
    "student",
  )!.id as string;
const S1 = await stu("طالب اصطناعي أول", "2013-01-01"),
  S2 = await stu("طالب اصطناعي ثان", "2015-02-02");
const GU = must(
  await admin
    .from("guardians")
    .insert({
      school_id: A,
      full_name: "ولي أمر اصطناعي",
      national_id: "1" + String(run).slice(-9),
    })
    .select("id")
    .single(),
  "guardian",
)!.id;
for (const k of [S1, S2])
  must(
    await admin.from("student_guardians").insert({
      school_id: A,
      student_id: k,
      guardian_id: GU,
      relationship: "father",
      verified: true,
      can_follow: true,
    }),
    "link",
  );
mkdirSync("/tmp/browser/sfp2", { recursive: true });
writeFileSync(FX, JSON.stringify({ org, A, S1, S2, GU, pw, users }, null, 1));
console.log("fixture ready", org, Object.keys(users).join(","));
