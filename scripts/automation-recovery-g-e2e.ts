import "./lib/user-pool.ts";
import "./lib/au-suite-lock.ts";
// Phase G recovery (isolated synthetic org, in-app notifications only): per-record rules over 90 students need several
// worker cycles (this group's share is lowered to 40 per cycle). (A) a run cut between cycles resumes, even with parallel
// workers, and delivers every notice exactly once; (B) the group emergency stop pulled mid-run cancels the queued items
// with a recorded reason, nothing is sent while stopped or later, and nothing is duplicated.
// Run: NODE_PATH=node_modules bun scripts/automation-recovery-g-e2e.ts
import { auApprove } from "./lib/au-approve";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run";
import { auTick } from "./lib/au-tick";
import { purgeLoadOrg } from "./lib/load-cleanup";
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
const tr = new TestRun(admin, "automation-recovery-g-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  N = 90;
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 700));
  return c;
};
const orgs: string[] = [];
let c: unknown,
  uid = "",
  org = "";
const notes = async (like: string) =>
  (
    (await admin.from("notifications").select("title").eq("user_id", uid).like("title", like))
      .data ?? []
  ).map((x) => x.title as string);
const jobs = async (rid: string, st: string) =>
  (
    await admin
      .from("au_jobs")
      .select("id", { count: "exact", head: true })
      .eq("rule_id", rid)
      .eq("status", st)
  ).count ?? 0;
try {
  const email = `aurg-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: "استعادة" },
  });
  c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  uid = s.data.user!.id;
  tr.addUser(uid);
  org = (
    await c.rpc("create_organization", {
      _org_name: "استعادة " + run,
      _school_name: "فرع",
    })
  ).data as string;
  orgs.push(org);
  const S = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(S);
  const st = await c.rpc("au_settings_save", {
    _org: org,
    _quiet_start: null,
    _quiet_end: null,
    _workdays: [0, 1, 2, 3, 4, 5, 6],
    _max: 200,
  });
  if (st.error) throw new Error("settings: " + st.error.message);
  // smaller per-cycle share for this isolated group only, so one run needs several cycles (default stays 100)
  const pb = await admin.from("au_settings").update({ per_org_batch: 40 }).eq("org_id", org);
  if (pb.error) throw new Error(pb.error.message);
  const ins = await admin.from("students").insert(
    Array.from({ length: N }, (_, k) => ({
      school_id: S,
      full_name: `طالب ${String(k + 1).padStart(3, "0")}`,
    })),
  );
  if (ins.error) throw new Error(ins.error.message);
  const mkRule = async (label: string) => {
    const def = {
      schedule: { type: "daily", at: "07:00", quiet: false },
      steps: [
        {
          type: "notify",
          title: `${label} {{full_name}}`,
          recipients: ["owner"],
        },
      ],
    };
    const sv = await c.rpc("au_rule_save", {
      _org: org,
      _id: null,
      _name: label,
      _event: "ds.api.students",
      _schools: null,
      _def: def,
    });
    if (sv.error) throw new Error("save: " + sv.error.message);
    const id = sv.data as string;
    const ap = await auApprove(c, id);
    if (ap.error) throw new Error("approve: " + ap.error.message);
    const on = await c.rpc("au_rule_set_active", { _id: id, _on: true });
    if (on.error) throw new Error(on.error.message);
    await admin
      .from("au_rules")
      .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", id);
    return id;
  };
  const brk = async (rid: string) => {
    const r =
      (await admin.from("au_jobs").select("status,last_error").eq("rule_id", rid)).data ?? [];
    const m: Record<string, number> = {};
    for (const j of r as unknown[]) {
      const k = j.status + (j.last_error ? ":" + String(j.last_error).slice(0, 40) : "");
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  };
  const due = (rid: string) =>
    admin
      .from("au_jobs")
      .update({ next_at: new Date(Date.now() - 1000).toISOString() })
      .eq("rule_id", rid)
      .eq("status", "queued");
  // A) interrupted between worker cycles (worker absent), then resumed by parallel workers: all delivered exactly once
  const A = await mkRule("استعادة");
  for (let i = 0; i < 20 && (await notes("استعادة %")).length === 0; i++) await auTick(admin);
  const partA = (await notes("استعادة %")).length;
  console.log("A after first cycle:", partA, JSON.stringify(await brk(A)));
  check(
    "A: one cycle handles part of the run (40 per group per cycle in this test group)",
    partA > 0 && partA <= N,
    partA,
  );
  await due(A);
  await Promise.all([
    admin.rpc("automation_tick"),
    admin.rpc("automation_tick"),
    admin.rpc("automation_tick"),
  ]);
  for (let i = 0; i < 20 && (await jobs(A, "queued")) > 0; i++) {
    await due(A);
    await auTick(admin);
  }
  await admin
    .from("au_rules")
    .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", A);
  await auTick(admin);
  await auTick(admin);
  const allA = await notes("استعادة %");
  console.log("A final:", allA.length, JSON.stringify(await brk(A)));
  check(`A: after resuming, all ${N} students notified`, new Set(allA).size === N, {
    got: new Set(allA).size,
  });
  check(
    "A: no student notified twice (parallel workers + re-run the same day)",
    allA.length === new Set(allA).size,
    { total: allA.length },
  );
  await c.rpc("au_rule_set_active", { _id: A, _on: false });
  // B) emergency stop mid-run: queued items are cancelled with a recorded reason and never sent later (current design)
  const Bid = await mkRule("طارئ");
  for (let i = 0; i < 20 && (await notes("طارئ %")).length === 0; i++) await auTick(admin);
  const k = await c.rpc("au_set_kill", {
    _org: org,
    _on: true,
    _reason: "إيقاف طارئ اختباري",
  });
  if (k.error) throw new Error(k.error.message);
  const partB = (await notes("طارئ %")).length;
  await due(Bid);
  await auTick(admin, { expectKill: true });
  await auTick(admin, { expectKill: true });
  const stopped = await brk(Bid);
  console.log("B while stopped:", partB, JSON.stringify(stopped));
  check("B: stop pulled mid-run (part delivered)", partB > 0 && partB < N, partB);
  check("B: nothing more is sent while stopped", (await notes("طارئ %")).length === partB);
  const cancelled =
    (
      await admin
        .from("au_jobs")
        .select("id", { count: "exact", head: true })
        .eq("rule_id", Bid)
        .eq("status", "cancelled")
        .not("last_error", "is", null)
    ).count ?? 0;
  check(
    "B: every item not sent is cancelled with a recorded reason (no silent loss)",
    cancelled === N - partB,
    { cancelled, expected: N - partB },
  );
  const k2 = await c.rpc("au_set_kill", {
    _org: org,
    _on: false,
    _reason: null,
  });
  if (k2.error) throw new Error(k2.error.message);
  await auTick(admin);
  await admin
    .from("au_rules")
    .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", Bid);
  await auTick(admin);
  await auTick(admin);
  const allB = await notes("طارئ %");
  check(
    "B: after release no stale item is sent later and nothing is duplicated",
    allB.length === partB && new Set(allB).size === partB,
    { total: allB.length, partB },
  );
  const failed = (await jobs(A, "failed")) + (await jobs(Bid, "failed"));
  check("no job ended in failure", failed === 0, { failed });
  await c.rpc("au_rule_set_active", { _id: Bid, _on: false });
} catch (e) {
  bad++;
  console.error("ERROR", (e as Error).message);
} finally {
  await tr.deleteNotifications().catch((e) => console.error("notifications cleanup:", e.message));
  for (const o of orgs) {
    const err = await purgeLoadOrg(admin, tr, o);
    if (err) {
      bad++;
      console.error("cleanup failed", o, err);
    }
  }
  check(
    "isolated org removed",
    !((await admin.from("organizations").select("id").in("id", orgs)).data ?? []).length,
  );
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
