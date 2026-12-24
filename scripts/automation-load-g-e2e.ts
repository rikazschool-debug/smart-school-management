import "./lib/user-pool.ts";
import "./lib/au-suite-lock.ts";
// Phase G load with REAL execution (isolated synthetic org, in-app notifications only, nothing leaves the platform):
// for N = 1k/10k/50k synthetic students (grouped mode groups per school) a grouped rule is approved, activated, run by the real engine and must deliver
// exactly one result counting all N (no loss); a second cycle must not repeat it (no duplicate); parallel workers must
// serialise; the group emergency stop must hold the run and release it once; worker capacity is measured to compare a
// 1-minute vs 5-minute central cadence (computed from measurements — the live schedule is not changed).
// Run: NODE_PATH=node_modules bun scripts/automation-load-g-e2e.ts [1000,10000,50000]   (writes /tmp/au-load-g.json)
import { auApprove } from "./lib/au-approve";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "fs";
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
const tr = new TestRun(admin, "automation-load-g-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
const SIZES = (process.argv[2] ?? "1000,10000,50000").split(",").map(Number);
let ok = 0,
  bad = 0;
const M: Record<string, unknown> = { sizes: [] };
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
let owner: unknown,
  org = "",
  S = "";
const notes = async (like: string) =>
  ((
    await admin.from("notifications").select("id,title").eq("user_id", owner.id).like("title", like)
  ).data ?? []) as unknown[];
try {
  const email = `aulg-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: "حمل" },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  owner = { c, id: s.data.user!.id };
  tr.addUser(owner.id);
  org = (
    await c.rpc("create_organization", {
      _org_name: "حمل تنفيذ " + run,
      _school_name: "فرع الحمل",
    })
  ).data as string;
  orgs.push(org);
  S = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(S);
  let have = 0;
  for (const N of SIZES) {
    const t0 = performance.now();
    for (let i = have; i < N; i += 1000) {
      const r = await admin.from("students").insert(
        Array.from({ length: Math.min(1000, N - i) }, (_, k) => ({
          school_id: S,
          full_name: "طالب حمل " + (i + k + 1),
        })),
      );
      if (r.error) throw new Error("insert: " + r.error.message);
    }
    have = N;
    const insMs = Math.round(performance.now() - t0);
    const title = `حمل ${N}: {{batch_count}}`;
    const def = {
      mode: "batch",
      schedule: { type: "daily", at: "07:00", quiet: false },
      steps: [{ type: "notify", title, recipients: ["owner"] }],
    };
    const sv = await c.rpc("au_rule_save", {
      _org: org,
      _id: null,
      _name: `حمل ${N}`,
      _event: "ds.api.students",
      _schools: null,
      _def: def,
    });
    if (sv.error) throw new Error("save: " + sv.error.message);
    const id = sv.data as string;
    const ap = await auApprove(c, id);
    if (ap.error) throw new Error("approve: " + ap.error.message);
    const rec = { N, insert_ms: insMs };
    const first = N === SIZES[0];
    if (first) {
      const k = await c.rpc("au_set_kill", {
        _org: org,
        _on: true,
        _reason: "اختبار الإيقاف",
      });
      rec.kill_rpc = k.error?.message ?? "ok";
    }
    const on = await c.rpc("au_rule_set_active", { _id: id, _on: true });
    if (on.error) throw new Error("activate: " + on.error.message);
    // emergency stop for the group: rule due, worker runs, nothing must happen
    if (first) {
      await admin
        .from("au_rules")
        .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
        .eq("id", id);
      await auTick(admin);
      await auTick(admin);
      check(
        `${N}: group emergency stop holds the due run (nothing delivered)`,
        rec.kill_rpc === "ok" && (await notes(`حمل ${N}:%`)).length === 0,
        rec.kill_rpc,
      );
      const k2 = await c.rpc("au_set_kill", {
        _org: org,
        _on: false,
        _reason: null,
      });
      if (k2.error) throw new Error("unkill: " + k2.error.message);
    }
    await admin
      .from("au_rules")
      .update({ next_run_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", id);
    const t1 = performance.now();
    let ticks = 0;
    const tickMs: number[] = [];
    let cronOnly = false;
    // parallel workers on the first cycle: the engine must let only one run at a time
    const par = await Promise.all(Array.from({ length: 4 }, () => admin.rpc("automation_tick")));
    const lockedCount = par.filter((p) => p.data?.skipped === "locked").length;
    ticks++;
    if (par.some((p) => p.error && /statement timeout/.test(p.error.message))) cronOnly = true;
    for (; ticks < (cronOnly ? 200 : 120); ticks++) {
      const got = await notes(`حمل ${N}:%`);
      const q = await admin
        .from("au_jobs")
        .select("id", { count: "exact", head: true })
        .eq("rule_id", id)
        .in("status", ["queued", "running"]);
      if (got.length && !(q.count ?? 0)) break;
      // REST calls stop at the 8-second request limit; a cycle that needs longer is left to the real every-minute job
      // (runs inside the database without that limit), which is the production path anyway.
      if (cronOnly) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      const a = performance.now();
      try {
        await auTick(admin);
      } catch (e) {
        if (!/statement timeout/.test((e as Error).message)) throw e;
        cronOnly = true;
        rec.driven_by = "real every-minute job (cycle longer than the 8 s request limit)";
      }
      tickMs.push(Math.round(performance.now() - a));
    }
    rec.exec_wall_ms = Math.round(performance.now() - t1);
    rec.ticks = ticks;
    rec.max_tick_ms = Math.max(0, ...tickMs);
    rec.parallel_locked = lockedCount;
    const got = await notes(`حمل ${N}:%`);
    rec.delivered = got.map((g) => g.title);
    const parTimeout = par.filter(
      (p) => p.error && /statement timeout/.test(p.error.message),
    ).length;
    if (parTimeout) {
      cronOnly = true;
      rec.driven_by =
        "real every-minute job (cycle longer than the 8 s request limit; the cut request rolled back)";
    }
    rec.parallel_timeouts = parTimeout;
    check(
      `${N}: parallel workers serialise (others report locked or nothing to do)`,
      par.every((p) => !p.error || /statement timeout/.test(p.error.message)) && lockedCount >= 2,
      par.map((p) => p.error?.message ?? p.data?.skipped ?? "ran"),
    );
    check(
      `${N}: real execution delivered exactly one grouped result counting all ${N} records`,
      got.length === 1 && got[0].title === `حمل ${N}: ${N}`,
      rec.delivered,
    );
    // no duplicate: run again without making it due → nothing new; make it due again → today's result is not duplicated
    if (cronOnly) await new Promise((r) => setTimeout(r, 70000));
    else {
      await auTick(admin);
      await auTick(admin);
    }
    check(
      `${N}: further cycles do not repeat the result`,
      (await notes(`حمل ${N}:%`)).length === 1,
    );
    const jb =
      (await admin.from("au_jobs").select("status,last_error").eq("rule_id", id)).data ?? [];
    rec.jobs = jb.map((j) => j.status);
    check(
      `${N}: run recorded as done without errors`,
      jb.length >= 1 && jb.every((j) => j.status === "done" && !j.last_error),
      jb,
    );
    const runs =
      (
        await admin
          .from("au_runs")
          .select("ms,started_at")
          .gte("started_at", new Date(Date.now() - (performance.now() - t1) - 120000).toISOString())
      ).data ?? [];
    rec.engine_max_cycle_ms = Math.max(0, ...runs.map((r) => r.ms ?? 0));
    await c.rpc("au_rule_set_active", { _id: id, _on: false });
    M.sizes.push(rec);
    console.log(JSON.stringify(rec));
  }
  // cadence comparison from measured cycle cost (live schedule unchanged: rikaz-automation stays every minute)
  const big = M.sizes[M.sizes.length - 1];
  const cycles = big?.ticks ?? 1;
  M.cadence = {
    note: "computed from measured cycles; schedule not changed",
    "1min": {
      avg_wait_s: 30,
      worst_wait_s: 60,
      largest_run_completes_s: Math.round(cycles * 60),
      cycles_per_day: 1440,
    },
    "5min": {
      avg_wait_s: 150,
      worst_wait_s: 300,
      largest_run_completes_s: Math.round(cycles * 300),
      cycles_per_day: 288,
    },
    measured_max_cycle_ms: Math.max(...M.sizes.map((x) => x.engine_max_cycle_ms)),
  };
  check(
    "every engine cycle stays inside the 1-minute slot (no overlap at the current cadence)",
    M.cadence.measured_max_cycle_ms < 55000,
    M.cadence,
  );
} catch (e) {
  bad++;
  console.error("ERROR", (e as Error).message);
} finally {
  if (bad && org) {
    console.log(
      "debug rules",
      JSON.stringify((await admin.from("au_rules").select("*").eq("org_id", org)).data).slice(
        0,
        2500,
      ),
    );
    console.log(
      "debug skips",
      JSON.stringify(
        (await admin.from("au_skips").select("reason,rule_id").eq("org_id", org).limit(20)).data,
      ),
    );
    console.log(
      "debug audit",
      JSON.stringify(
        (
          await admin
            .from("au_audit")
            .select("action,details")
            .eq("org_id", org)
            .order("id", { ascending: false })
            .limit(15)
        ).data,
      ).slice(0, 2500),
    );
  }
  if (owner)
    for (const x of (await admin.from("au_rules").select("id").eq("org_id", org).eq("active", true))
      .data ?? [])
      await owner.c.rpc("au_rule_set_active", { _id: x.id, _on: false });
  await tr.deleteNotifications().catch((e) => console.error("notifications cleanup:", e.message));
  for (const o of orgs) {
    const err = await purgeLoadOrg(admin, tr, o);
    if (err) {
      bad++;
      console.error("cleanup failed", o, err);
    }
  }
  const left = (await admin.from("organizations").select("id").in("id", orgs)).data ?? [];
  check("isolated load org removed after the run", !left.length, left);
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  writeFileSync("/tmp/au-load-g.json", JSON.stringify(M, null, 1));
}
console.log(`\n${ok} passed, ${bad} failed`);
console.log("RESULT " + JSON.stringify(M));
process.exit(bad ? 1 : 0);
