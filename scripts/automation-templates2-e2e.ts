import "./lib/user-pool.ts";
// Phase 9 templates (maintenance by category, activities, integrations): each is listed without a problem for a fresh
// group, creates only an INACTIVE draft, passes engine validation and simulation; the maintenance category must be one
// of the group's own active categories. Nothing is activated or sent.
// Run: NODE_PATH=node_modules bun scripts/automation-templates2-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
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
const URL = env["VITE_SUPABASE_URL"]!,
  PK = env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(
  process.env["SUPABASE_URL"]!,
  process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
  { auth: { persistSession: false } },
);
const tr = new TestRun(admin, "automation-templates2-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 600));
  return c;
};
const NEW = [
  "mt.category_followup",
  "evt.registration_opened",
  "evt.upcoming_reminder",
  "evt.trip_low_registration",
  "evt.capacity_full",
  "evt.course_upcoming",
  "api.key_expiring",
  "api.webhook_failures",
];
async function user(tag: string) {
  const email = `aut2-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr.addUser(s.data.user!.id);
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    other = await user("other"),
    te = await user("te");
  const org = (
    await owner.c.rpc("create_organization", {
      _org_name: "قوالب 2 " + run,
      _school_name: "فرع",
    })
  ).data as string;
  orgs.push(org);
  const S = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(S);
  const org2 = (
    await other.c.rpc("create_organization", {
      _org_name: "قوالب أخرى " + run,
      _school_name: "فرع",
    })
  ).data as string;
  orgs.push(org2);
  tr.addSchool((await admin.from("schools").select("id").eq("org_id", org2).single()).data!.id);
  await admin
    .from("memberships")
    .insert({ user_id: te.id, org_id: org, school_id: S, role: "teacher" });
  // before any category exists the maintenance template explains what is missing
  const l0 = ((await owner.c.rpc("au_tpl_list", { _org: org })).data ?? []) as unknown[];
  const mt0 = l0.find((t) => t.code === "mt.category_followup");
  // categories the maintenance section offers this group: platform-wide ones plus its own (never «أخرى»)
  const hadCats = (
    (
      await admin
        .from("mt_categories")
        .select("id")
        .or(`org_id.is.null,org_id.eq.${org}`)
        .eq("active", true)
        .is("parent_id", null)
        .eq("kind", "school")
        .eq("is_other", false)
    ).data ?? []
  ).length;
  check(
    "maintenance-category template is listed",
    !!mt0,
    l0.map((t) => t.code),
  );
  if (!hadCats)
    check(
      "without a category it states what to add first",
      /فئة صيانة/.test(mt0?.problem ?? ""),
      mt0?.problem,
    );
  else
    check(
      "platform-wide maintenance categories are offered, as in the maintenance section",
      !mt0?.problem && ((mt0?.choices?.cat ?? []) as unknown[]).length >= hadCats,
      mt0?.problem,
    );
  let cat = ((
    await admin
      .from("mt_categories")
      .select("id")
      .eq("org_id", org)
      .eq("active", true)
      .is("parent_id", null)
      .eq("kind", "school")
      .limit(1)
  ).data ?? [])[0]?.id as string | undefined;
  if (!cat)
    cat = (
      await admin
        .from("mt_categories")
        .insert({ org_id: org, kind: "school", name: "كهرباء" })
        .select("id")
        .single()
    ).data!.id;
  const foreign = (
    await admin
      .from("mt_categories")
      .insert({ org_id: org2, kind: "school", name: "سباكة أخرى" })
      .select("id")
      .single()
  ).data!.id;
  const list = ((await owner.c.rpc("au_tpl_list", { _org: org })).data ?? []) as unknown[];
  for (const code of NEW) {
    const t = list.find((x) => x.code === code);
    if (
      !check(
        `${code}: listed for the group without a problem`,
        !!t && !t.problem,
        t ? t.problem : "missing",
      )
    )
      continue;
    const vals = code === "mt.category_followup" ? { cat, days: 3 } : {};
    if (code === "mt.category_followup")
      check(
        `${code}: offers only this group's categories`,
        ((t.choices?.cat ?? []) as unknown[]).some((x) => x.id === cat) &&
          !((t.choices?.cat ?? []) as unknown[]).some((x) => x.id === foreign),
        t.choices,
      );
    const u = await owner.c.rpc("au_tpl_use", {
      _org: org,
      _id: t.id,
      _name: null,
      _schools: null,
      _vals: vals,
    });
    if (!check(`${code}: creates a draft`, !u.error && !!u.data, u.error?.message)) continue;
    const r = (
      await admin.from("au_rules").select("active,stage,template_id").eq("id", u.data).single()
    ).data!;
    check(
      `${code}: draft is inactive and linked to its template`,
      r.active === false && r.template_id === t.id,
      r,
    );
    const v = await owner.c.rpc("au_rule_validate", { _id: u.data });
    check(`${code}: engine validation passes`, !v.error, v.error?.message);
    const sm = await owner.c.rpc("au_rule_simulate", { _id: u.data });
    check(`${code}: simulation runs with no side effects`, !sm.error, sm.error?.message);
  }
  const mt = list.find((x) => x.code === "mt.category_followup");
  if (mt) {
    const f = await owner.c.rpc("au_tpl_use", {
      _org: org,
      _id: mt.id,
      _name: null,
      _schools: null,
      _vals: { cat: foreign, days: 3 },
    });
    check(
      "another group's maintenance category is refused",
      !!f.error && /فئة صيانة/.test(f.error.message),
      f.error?.message,
    );
    const g = await owner.c.rpc("au_tpl_use", {
      _org: org,
      _id: mt.id,
      _name: null,
      _schools: null,
      _vals: { cat: crypto.randomUUID(), days: 3 },
    });
    check("an unknown category is refused", !!g.error, g.error?.message);
  }
  const tl = await te.c.rpc("au_tpl_list", { _org: org });
  check(
    "a teacher without automation permission cannot list templates",
    !!tl.error,
    tl.data?.length,
  );
  const active = (
    (await admin.from("au_rules").select("id").eq("org_id", org).eq("active", true)).data ?? []
  ).length;
  check("no rule was activated", active === 0, active);
} catch (e) {
  bad++;
  console.error("ERROR", (e as Error).message);
} finally {
  await tr.deleteNotifications().catch(() => {});
  for (const o of orgs)
    await tr.purgeOrg(o).catch((e: Error) => {
      bad++;
      console.error("cleanup", e.message);
    });
  check(
    "test groups removed",
    !((await admin.from("organizations").select("id").in("id", orgs)).data ?? []).length,
  );
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
