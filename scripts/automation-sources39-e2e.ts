import "./lib/user-pool.ts";
import "./lib/au-suite-lock.ts";
// Phase 9: end-to-end pass over every tested automation data source (ds.*, 39). For each source, in an isolated
// synthetic group: save a per-record rule and a grouped rule, validate, simulate, approve, activate, make due and run the
// real engine; the run must finish without a scan error, failed job or error skip. Nothing leaves the platform.
// Data-backed delivery per source is covered by the B/B2/B3 suites; this sweep proves every source runs through the
// whole lifecycle and the engine. Run: NODE_PATH=node_modules bun scripts/automation-sources39-e2e.ts
import { auApprove } from "./lib/au-approve";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "fs";
import { TestRun } from "./lib/test-run";
import { auTick } from "./lib/au-tick";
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
const tr = new TestRun(admin, "automation-sources39-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const R: unknown[] = [];
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  if (!c) console.log("FAIL", n, JSON.stringify(e)?.slice(0, 500));
  return c;
};
const orgs: string[] = [];
try {
  const email = `aus39-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: "مصادر" },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr.addUser(s.data.user!.id);
  const org = (
    await c.rpc("create_organization", {
      _org_name: "مصادر 39 " + run,
      _school_name: "فرع",
    })
  ).data as string;
  orgs.push(org);
  tr.addSchool((await admin.from("schools").select("id").eq("org_id", org).single()).data!.id);
  const evs = ((
    await admin
      .from("au_events")
      .select("code,label,recipients,status")
      .like("code", "ds.%")
      .eq("status", "tested")
      .order("code")
  ).data ?? []) as unknown[];
  check("39 tested data sources registered", evs.length === 39, evs.length);
  for (const e of evs) {
    const rc = ((e.recipients ?? []) as string[]).includes("owner")
      ? "owner"
      : ((e.recipients ?? [])[0] ?? "owner");
    const rec = { code: e.code };
    for (const mode of ["each", "batch"]) {
      const def = {
        schedule: { type: "daily", at: "07:00", quiet: false },
        steps: [
          {
            type: "notify",
            title: mode === "batch" ? "مصدر {{batch_count}}" : "مصدر",
            recipients: [rc],
          },
        ],
      };
      if (mode === "batch") def.mode = "batch";
      const sv = await c.rpc("au_rule_save", {
        _org: org,
        _id: null,
        _name: `${e.code} ${mode}`,
        _event: e.code,
        _schools: null,
        _def: def,
      });
      if (!check(`${e.code} ${mode}: save`, !sv.error, sv.error?.message)) {
        rec[mode] = "save: " + sv.error?.message;
        continue;
      }
      const id = sv.data as string;
      const sim = await c.rpc("au_simulate_def", {
        _org: org,
        _event: e.code,
        _schools: null,
        _def: def,
      });
      check(
        `${e.code} ${mode}: simulate`,
        !sim.error && sim.data?.ok === true,
        sim.error?.message ?? sim.data?.error,
      );
      const ap = await auApprove(c, id);
      if (!check(`${e.code} ${mode}: validate→simulate→approve`, !ap.error, ap.error?.message)) {
        rec[mode] = "approve: " + ap.error?.message;
        continue;
      }
      const on = await c.rpc("au_rule_set_active", { _id: id, _on: true });
      if (!check(`${e.code} ${mode}: activate`, !on.error, on.error?.message)) {
        rec[mode] = "activate: " + on.error?.message;
        continue;
      }
      await admin
        .from("au_rules")
        .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
        .eq("id", id);
      await auTick(admin);
      await auTick(admin);
      const r = (
        await admin.from("au_rules").select("last_run_at,next_run_at").eq("id", id).single()
      ).data!;
      const jf =
        (
          await admin
            .from("au_jobs")
            .select("id", { count: "exact", head: true })
            .eq("rule_id", id)
            .eq("status", "failed")
        ).count ?? 0;
      const sk = ((await admin.from("au_skips").select("reason").eq("rule_id", id)).data ?? [])
        .map((x) => x.reason as string)
        .filter((x) => /error|mismatch|fail/i.test(x));
      check(`${e.code} ${mode}: engine ran it (last run recorded)`, !!r.last_run_at, r);
      check(`${e.code} ${mode}: no failed job, no scan/finance error`, jf === 0 && !sk.length, {
        jf,
        sk,
      });
      rec[mode] = !!r.last_run_at && jf === 0 && !sk.length ? "ok" : { r, jf, sk };
      await c.rpc("au_rule_set_active", { _id: id, _on: false });
    }
    R.push(rec);
    console.log(JSON.stringify(rec));
  }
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
    "test group removed",
    !((await admin.from("organizations").select("id").in("id", orgs)).data ?? []).length,
  );
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  writeFileSync("/tmp/au-sources39.json", JSON.stringify(R, null, 1));
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
