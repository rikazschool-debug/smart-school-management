import "./lib/user-pool.ts";
import "./lib/au-suite-lock.ts";
// Phase G recovery (isolated synthetic org, in-app notifications only): a per-record rule over 150 students needs two
// worker cycles (100 jobs per group per cycle). The group emergency stop is pulled between the cycles (an interrupted
// run): remaining jobs must stay queued, nothing is sent while stopped, and after release every student's notice arrives
// exactly once — no loss, no duplicate — even when the rule is made due again and extra cycles run in parallel.
// Run: NODE_PATH=node_modules bun scripts/automation-recovery-g-e2e.ts
import { auApprove } from "./lib/au-approve";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run";
import { auTick } from "./lib/au-tick";
import { purgeLoadOrg } from "./lib/load-cleanup";
const env = Object.fromEntries(readFileSync("/dev-server/.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const URL = env["VITE_SUPABASE_URL"]!, PK = env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
const shim = (key: string) => (input: any, init: any = {}) => { const h = new Headers(init.headers); if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); };
const admin = createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, { auth: { persistSession: false } });
const tr = new TestRun(admin, "automation-recovery-g-e2e");
const run = Date.now(), pw = "Test-" + crypto.randomUUID(), N = 150;
let ok = 0, bad = 0;
const check = (n: string, c: boolean, e?: unknown) => { c ? ok++ : bad++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 700)); return c; };
const orgs: string[] = []; let c: any, uid = "", org = "";
const notes = async () => ((await admin.from("notifications").select("title").eq("user_id", uid).like("title", "استعادة %")).data ?? []).map((x: any) => x.title as string);
const jobs = async (rid: string, st: string) => (await admin.from("au_jobs").select("id", { count: "exact", head: true }).eq("rule_id", rid).eq("status", st)).count ?? 0;
try {
  const email = `aurg-${run}@rikaz.test`; await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { full_name: "استعادة" } });
  c = createClient(URL, PK, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: shim(PK) as any } });
  const s = await c.auth.signInWithPassword({ email, password: pw }); if (s.error) throw s.error; uid = s.data.user!.id; tr.addUser(uid);
  org = (await c.rpc("create_organization", { _org_name: "استعادة " + run, _school_name: "فرع" })).data as string; orgs.push(org);
  const S = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id; tr.addSchool(S);
  const st = await c.rpc("au_settings_save", { _org: org, _quiet_start: null, _quiet_end: null, _workdays: [0, 1, 2, 3, 4, 5, 6], _max: 200 }); if (st.error) throw new Error("settings: " + st.error.message);
  const ins = await admin.from("students").insert(Array.from({ length: N }, (_, k) => ({ school_id: S, full_name: `طالب ${String(k + 1).padStart(3, "0")}` }))); if (ins.error) throw new Error(ins.error.message);
  const def = { schedule: { type: "daily", at: "07:00", quiet: false }, steps: [{ type: "notify", title: "استعادة {{full_name}}", recipients: ["owner"] }] };
  const sv = await c.rpc("au_rule_save", { _org: org, _id: null, _name: "استعادة لكل سجل", _event: "ds.api.students", _schools: null, _def: def }); if (sv.error) throw new Error("save: " + sv.error.message);
  const id = sv.data as string; const ap = await auApprove(c, id); if (ap.error) throw new Error("approve: " + ap.error.message);
  const on = await c.rpc("au_rule_set_active", { _id: id, _on: true }); if (on.error) throw new Error(on.error.message);
  await admin.from("au_rules").update({ next_run_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id);
  // first cycle(s) until something is delivered but not everything (or everything, if the real worker raced us)
  for (let i = 0; i < 20 && (await notes()).length === 0; i++) await auTick(admin);
  const k = await c.rpc("au_set_kill", { _org: org, _on: true, _reason: "انقطاع اختباري" }); if (k.error) throw new Error(k.error.message);
  const part = (await notes()).length; const q1 = await jobs(id, "queued");
  console.log("after first cycle:", { delivered: part, queued: q1 });
  check("interrupted mid-run: part delivered and the rest still queued", part > 0 && part < N && q1 === N - part, { part, q1 });
  await admin.from("au_jobs").update({ next_at: new Date(Date.now() - 1000).toISOString() }).eq("rule_id", id).eq("status", "queued");
  await auTick(admin); await auTick(admin);
  check("while stopped nothing more is sent and nothing is lost from the queue", (await notes()).length === part && (await jobs(id, "queued")) === q1);
  const k2 = await c.rpc("au_set_kill", { _org: org, _on: false, _reason: null }); if (k2.error) throw new Error(k2.error.message);
  await admin.from("au_jobs").update({ next_at: new Date(Date.now() - 1000).toISOString() }).eq("rule_id", id).eq("status", "queued");
  await Promise.all([admin.rpc("automation_tick"), admin.rpc("automation_tick"), admin.rpc("automation_tick")]);
  for (let i = 0; i < 20 && (await jobs(id, "queued")) > 0; i++) await auTick(admin);
  // made due again the same day: per-record idempotency must stop repeats
  await admin.from("au_rules").update({ next_run_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id);
  await auTick(admin); await auTick(admin);
  const all = await notes(); const uniq = new Set(all);
  check(`after release all ${N} students notified`, uniq.size === N, { got: uniq.size });
  check("no student notified twice (parallel cycles + re-run)", all.length === uniq.size, { total: all.length, uniq: uniq.size });
  const failed = await jobs(id, "failed");
  check("no job ended in failure", failed === 0, { failed });
  await c.rpc("au_rule_set_active", { _id: id, _on: false });
} catch (e) { bad++; console.error("ERROR", (e as Error).message); }
finally {
  await tr.deleteNotifications().catch((e) => console.error("notifications cleanup:", e.message));
  for (const o of orgs) { const err = await purgeLoadOrg(admin, tr, o); if (err) { bad++; console.error("cleanup failed", o, err); } }
  check("isolated org removed", !((await admin.from("organizations").select("id").in("id", orgs)).data ?? []).length);
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
