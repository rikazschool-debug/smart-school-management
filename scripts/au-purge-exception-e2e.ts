import "./lib/user-pool.ts";
// Narrow permanent exception (approved 28 Nov 2026): automation rule versions can never be edited, and can be
// deleted only by the service-only test-org purge, only for the org being purged; protected orgs always refuse.
// Run: NODE_PATH=node_modules bun scripts/au-purge-exception-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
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
const PROTECTED = ["a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074", "916b6457-526a-48d0-b854-85547fb72305"];
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 300));
};
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  email = `aupx-${run}@rikaz.test`;
const cu = await admin.auth.admin.createUser({
  email,
  password: pw,
  email_confirm: true,
  user_metadata: { full_name: "aupx" },
});
const uid = cu.data.user!.id;
const owner = createClient(URL, PK, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: shim(PK) },
});
await owner.auth.signInWithPassword({ email, password: pw });
const mk = async (orgName: string) => {
  const org = (
    await owner.rpc("create_organization", {
      _org_name: orgName,
      _school_name: "فرع",
    })
  ).data as string;
  made.push(org);
  const r = await admin
    .from("au_rules")
    .insert({
      org_id: org,
      name: "قاعدة اختبار",
      event_code: "edu.results.published",
      draft: {},
      created_by: uid,
    })
    .select("id")
    .single();
  if (r.error) throw r.error;
  const v = await admin.from("au_rule_versions").insert({
    rule_id: r.data.id,
    version: 1,
    definition: {},
    fingerprint: "f",
    approved_by: uid,
  });
  if (v.error) throw v.error;
  return { org, rule: r.data.id as string };
};
const made: string[] = [];
let A: { org: string; rule: string } | null = null,
  B: { org: string; rule: string } | null = null;
try {
  A = await mk("استثناء أ " + run);
  B = await mk("استثناء ب " + run);
  const up = await admin
    .from("au_rule_versions")
    .update({ fingerprint: "changed" })
    .eq("rule_id", A.rule)
    .select();
  check(
    "editing a rule version is refused even for the service role",
    !!up.error || !(up.data ?? []).length,
    up,
  );
  const del = await admin.from("au_rule_versions").delete().eq("rule_id", A.rule).select();
  check("deleting a rule version outside the purge is refused", !!del.error, del);
  const delRule = await admin.from("au_rules").delete().eq("id", A.rule).select();
  check("deleting the rule (cascade) outside the purge is refused", !!delRule.error, delRule);
  const anonCall = await createClient(URL, PK, {
    auth: { persistSession: false },
    global: { fetch: shim(PK) },
  }).rpc("_purge_test_org", { _org: A.org, _confirm: "purge:" + A.org });
  check("visitors cannot call the purge", !!anonCall.error, anonCall);
  const userCall = await owner.rpc("_purge_test_org", {
    _org: A.org,
    _confirm: "purge:" + A.org,
  });
  check("signed-in users (even the org owner) cannot call the purge", !!userCall.error, userCall);
  for (const p of PROTECTED) {
    const r = await admin.rpc("_purge_test_org", {
      _org: p,
      _confirm: "purge:" + p,
    });
    check(
      `protected org ${p.slice(0, 8)} refuses the purge`,
      !!r.error && /protected/.test(r.error.message),
      r,
    );
  }
  const pa = await admin.rpc("_purge_test_org", {
    _org: A.org,
    _confirm: "purge:" + A.org,
  });
  check("purge of a test org with rule history succeeds", !pa.error && pa.data?.ok === true, pa);
  check(
    "its org is gone",
    !((await admin.from("organizations").select("id").eq("id", A.org)).data ?? []).length,
  );
  check(
    "its rule versions are gone",
    !((await admin.from("au_rule_versions").select("rule_id").eq("rule_id", A.rule)).data ?? [])
      .length,
  );
  check(
    "the other org's rule version is untouched",
    ((await admin.from("au_rule_versions").select("rule_id").eq("rule_id", B.rule)).data ?? [])
      .length === 1,
  );
  const after = await admin.from("au_rule_versions").delete().eq("rule_id", B.rule).select();
  check("after the purge, the lock is back for everything else", !!after.error, after);
  const pv = await admin
    .from("au_rule_versions")
    .select("rule_id, au_rules!inner(org_id)")
    .in("au_rules.org_id", PROTECTED);
  check("protected orgs' rule history still readable", !pv.error, pv.error);
} catch (e) {
  bad++;
  console.log("FAIL setup", (e as Error).message);
} finally {
  for (const o of made) await admin.rpc("_purge_test_org", { _org: o, _confirm: "purge:" + o });
  const left = (await admin.from("organizations").select("id").in("id", made)).data ?? [];
  check("no test org left behind", !left.length, left);
  await admin.auth.admin.deleteUser(uid);
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
