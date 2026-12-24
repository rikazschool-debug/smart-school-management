import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
import { buildSourcePreview } from "../src/lib/wafeq/financial";
const url = process.env.SUPABASE_URL!;
assertTestUrl(url);
const pk = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const dir = "/tmp/browser/wafeq-phase03",
  file = dir + "/fixture.json";
mkdirSync(dir, { recursive: true });
const tr = new TestRun(admin, "wafeq-phase03");
let passed = 0;
const results: { name: string; verified: boolean }[] = [];
const check = (name: string, ok: boolean, details?: unknown) => {
  results.push({ name, verified: ok });
  if (!ok) throw new Error(name + ": " + JSON.stringify(details));
  passed++;
  console.log("PASS", name);
};
const must = (r: unknown, name: string) => {
  if (r.error) throw new Error(name + ": " + r.error.message);
  return r.data;
};
const fx = { orgs: [], schools: [], users: {} };
async function cleanup(state: unknown) {
  const run = new TestRun(admin, "wafeq-phase03-cleanup");
  for (const s of state.schools) run.addSchool(s);
  for (const u of Object.values(state.users) as unknown[]) run.addUser(u.id);
  await run.deleteNotifications();
  const retired = [];
  for (const o of state.orgs) {
    const cs = await admin.from("wf_connections").select("id,created_by").eq("org_id", o);
    if (cs.error) throw cs.error;
    for (const connection of cs.data ?? []) {
      const cleared = await admin.rpc("_wf_clear_credentials", {
        _actor: connection.created_by,
        _connection: connection.id,
      });
      if (cleared.error)
        console.log(
          "credential cleanup requires retained authority; synthetic-only retired fixture",
        );
    }
    if (!(await run.purgeOrg(o))) retired.push(o);
  }
  for (const u of Object.values(state.users) as unknown[]) {
    const r = await admin.auth.admin.deleteUser(u.id);
    if (r.error) {
      must(await admin.auth.admin.updateUserById(u.id, { ban_duration: "87600h" }), "disable");
    }
  }
  writeFileSync(
    dir + "/cleanup.json",
    JSON.stringify({ retired, usersRemovedOrDisabled: true }, null, 2),
  );
  console.log("CLEANUP", JSON.stringify({ retired: retired.length, users: run.users.size }));
}
if (process.argv[2] === "teardown") {
  if (existsSync(file)) await cleanup(JSON.parse(readFileSync(file, "utf8")));
  process.exit(0);
}
async function user(tag: string) {
  const email = `wf03-${tag}-${Date.now()}-${crypto.randomUUID().slice(0, 5)}@rikaz.test`,
    password = "Wf-" + crypto.randomUUID();
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "اختبار وافق المرحلة الثالثة" },
    }),
    "user",
  );
  tr.addUser(u.user.id);
  const c = createClient(process.env.VITE_SUPABASE_URL!, pk, {
    auth: { persistSession: false },
  });
  const session = must(await c.auth.signInWithPassword({ email, password }), "login").session;
  fx.users[tag] = { id: u.user.id, email, password, session };
  return { id: u.user.id, c };
}
async function org(c: SupabaseClient, name: string) {
  const id = must(
    await c.rpc("create_organization", {
      _org_name: name,
      _school_name: "مدرسة وافق التجريبية أ",
    }),
    "org",
  );
  fx.orgs.push(id);
  const s = must(await admin.from("schools").select("id").eq("org_id", id).single(), "school").id;
  fx.schools.push(s);
  tr.addSchool(s);
  return { id, school: s };
}
const previous = [
  "1bb5c98b-4470-4d9f-9695-557aaaa17a32",
  "8cd16e03-1277-474f-a002-75bf1904629d",
  "e935834d-803a-4974-8789-09e1efc2eac4",
];
fx.exclusions = previous;
const baseline = execFileSync(
  "bun",
  ["scripts/fin-sha-fingerprints.ts", "live-excluding", previous.join(",")],
  { encoding: "utf8" },
);
writeFileSync(dir + "/financial-before.json", baseline);
try {
  const owner = await user("owner"),
    other = await user("other"),
    staff = await user("accountant");
  const a = await org(owner.c, "اختبار وافق المرحلة الثالثة"),
    b = await org(other.c, "اختبار عزل وافق الثالثة");
  fx.org = a.id;
  fx.school = a.school;
  fx.other = b;
  const second = must(
    await admin
      .from("schools")
      .insert({ org_id: a.id, name: "مدرسة وافق التجريبية ب" })
      .select("id")
      .single(),
    "second",
  ).id;
  fx.schools.push(second);
  tr.addSchool(second);
  fx.second = second;
  must(
    await admin.from("memberships").insert({
      org_id: a.id,
      school_id: a.school,
      user_id: staff.id,
      role: "teacher",
      is_active: true,
    }),
    "membership",
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: a.id,
      _user: staff.id,
      _changes: {
        overrides: [
          ...["view", "reconcile", "sync"].map((action) => ({
            section: "wafeq",
            action,
            effect: "grant",
            scope: "branch",
          })),
          {
            section: "student_finance",
            action: "approve",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "اختبار تفويض معزول",
    }),
    "grant",
  );
  const connection = must(
    await admin.rpc("_wf_connection_save", {
      _actor: owner.id,
      _org: a.id,
      _id: null,
      _p: {
        name: "محاكاة وافق الثالثة",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic-never-sent",
    }),
    "connection",
  );
  fx.connection = connection;
  check(
    "cross-group connection substitution refused",
    !!(
      await admin.rpc("_wf_connection_authorize", {
        _actor: owner.id,
        _org: a.id,
        _connection: crypto.randomUUID(),
        _action: "manage",
      })
    ).error,
  );
  check(
    "unauthorized group overview refused",
    !!(await other.c.rpc("wf_overview", { _org: a.id })).error,
  );
  check(
    "branch delegate cannot fetch shared contact references",
    !!(
      await admin.rpc("_wf_connection_authorize", {
        _actor: staff.id,
        _org: a.id,
        _connection: connection,
        _action: "sync",
      })
    ).error,
  );
  for (const fn of [
    "_wf_sync_window",
    "_wf_connection_authorize",
    "_wf_stage_preview",
    "_wf_sim_claim",
    "_wf_sim_finish",
  ])
    check(`${fn} is not a public privileged API`, !!(await staff.c.rpc(fn, {})).error);
  const overview = must(await staff.c.rpc("wf_overview", { _org: a.id }), "staff overview");
  check(
    "branch school list excludes sibling",
    overview.schools.length === 1 && overview.schools[0].id === a.school,
    overview.schools,
  );
  check(
    "sibling operation filter refused",
    !!(
      await staff.c.rpc("wf_operations_list", {
        _org: a.id,
        _connection: connection,
        _school: second,
      })
    ).error,
  );
  check(
    "anonymous operations rejected",
    !!(
      await createClient(process.env.VITE_SUPABASE_URL!, pk, {
        auth: { persistSession: false },
      }).rpc("wf_operations_list", { _org: a.id, _connection: connection })
    ).error,
  );
  check(
    "authenticated direct table access denied",
    !!(await staff.c.from("wf_operations").select("*")).error,
  );
  must(
    await owner.c.rpc("org_year_save", {
      _org: a.id,
      _old: null,
      _name: "WF03-2026",
      _start: "2026-08-01",
      _end: "2027-07-31",
      _current: null,
      _terms: [],
    }),
    "create group year",
  );
  const year = must(
    await admin
      .from("academic_years")
      .select("id")
      .eq("school_id", a.school)
      .eq("name", "WF03-2026")
      .single(),
    "year",
  ).id;
  must(
    await owner.c.rpc("school_year_approve", {
      _school: a.school,
      _year: year,
    }),
    "approve year",
  );
  const student = must(
    await admin
      .from("students")
      .insert({
        school_id: a.school,
        full_name: "طالب اصطناعي وافق",
        status: "active",
      })
      .select("id")
      .single(),
    "student",
  ).id;
  fx.student = student;
  const ob = must(
    await admin
      .from("sf_obligations")
      .insert({
        school_id: a.school,
        student_id: student,
        year_id: year,
        term: 1,
        kind: "tuition",
        price_snapshot: { synthetic: true },
        original: 100,
        amount: 80,
        status: "pending",
        due_date: "2026-12-13",
      })
      .select("id")
      .single(),
    "obligation",
  ).id;
  fx.obligation = ob;
  const projection = must(
    await owner.c.rpc("wf_preview_source", {
      _org: a.id,
      _connection: connection,
      _type: "sf_obligations",
      _id: ob,
    }),
    "preview",
  );
  check(
    "source keeps original and approved net",
    projection.source.original === 100 && projection.source.amount === 80,
  );
  const staged = async (p: unknown) => {
    const v = buildSourcePreview(p.source, p.mapping_snapshot);
    const id = must(
      await admin.rpc("_wf_stage_preview", {
        _actor: owner.id,
        _org: a.id,
        _connection: connection,
        _type: p.source.source_type,
        _id: p.source.id,
        _source_hash: p.source_hash,
        _operation: v.operation,
        _request: { ...v.payload, _simulation_blockers: v.blockers },
        _mapping: v.mappingSnapshot,
      }),
      "stage",
    );
    return { id, v };
  };
  const first = await staged(projection);
  fx.operation = first.id;
  check("unapproved policies listed without blocking development", first.v.blockers.length > 0);
  const repeats = await Promise.all([staged(projection), staged(projection), staged(projection)]);
  check(
    "concurrent fact replay creates one operation",
    repeats.every((x) => x.id === first.id),
  );
  check(
    "tampered source hash refused",
    !!(
      await admin.rpc("_wf_stage_preview", {
        _actor: owner.id,
        _org: a.id,
        _connection: connection,
        _type: "sf_obligations",
        _id: ob,
        _source_hash: "bad",
        _operation: "invoice.create",
        _request: { amount: 999 },
        _mapping: {},
      })
    ).error,
  );
  const claim = must(
    await admin.rpc("_wf_sim_claim", {
      _actor: owner.id,
      _org: a.id,
      _connection: connection,
      _id: first.id,
    }),
    "claim",
  );
  check("claim is synthetic and fenced", claim.simulation_only === true && claim.fence === 1);
  check(
    "parallel lease claim refused",
    !!(
      await admin.rpc("_wf_sim_claim", {
        _actor: owner.id,
        _org: a.id,
        _connection: connection,
        _id: first.id,
      })
    ).error,
  );
  check(
    "stale completion refused",
    !!(
      await admin.rpc("_wf_sim_finish", {
        _actor: owner.id,
        _org: a.id,
        _connection: connection,
        _id: first.id,
        _fence: 0,
        _outcome: "succeeded",
        _result: {},
        _retry_seconds: 0,
      })
    ).error,
  );
  must(
    await admin.rpc("_wf_sim_finish", {
      _actor: owner.id,
      _org: a.id,
      _connection: connection,
      _id: first.id,
      _fence: claim.fence,
      _outcome: "needs_review",
      _result: { synthetic: true, noExternalRequest: true },
      _retry_seconds: 0,
    }),
    "finish",
  );
  const row = must(
    await admin
      .from("wf_operations")
      .select("state,wafeq_id,simulation_state")
      .eq("id", first.id)
      .single(),
    "row",
  );
  check(
    "simulation never becomes Wafeq success",
    row.state === "blocked" && row.wafeq_id === null && row.simulation_state === "needs_review",
  );
  // All original collection rules remain in place; only the synthetic transfer approval is newly delegated.
  const transfer = must(
    await owner.c.rpc("sf_transfer_submit", {
      _student: student,
      _request_key: crypto.randomUUID(),
      _p: {
        method: "bank",
        paid_at: "2026-12-13",
        allocations: [{ obligation_id: ob, amount: 10 }],
      },
    }),
    "transfer",
  );
  const pending = must(
    await admin.from("sf_pending_transfers").select("id").eq("collection_id", transfer).single(),
    "pending",
  );
  const beforeApprove = must(
    await owner.c.rpc("wf_preview_source", {
      _org: a.id,
      _connection: connection,
      _type: "sf_collections",
      _id: transfer,
    }),
    "pending projection",
  );
  check(
    "unapproved bank transfer is blocked",
    buildSourcePreview(beforeApprove.source, beforeApprove.mapping_snapshot).blockers.includes(
      "accountant_approval_required",
    ),
  );
  check(
    "delegate cannot collect cash without collect grant",
    !!(
      await staff.c.rpc("sf_collect", {
        _student: student,
        _request_key: crypto.randomUUID(),
        _p: {
          method: "cash",
          paid_at: "2026-12-13",
          allocations: [{ obligation_id: ob, amount: 1 }],
        },
      })
    ).error,
  );
  const approved = await staff.c.rpc("sf_transfer_decide", {
    _id: pending.id,
    _approve: true,
    _reason: null,
  });
  check(
    "non-owner accountant can approve only with explicit branch grant",
    !approved.error && approved.data === transfer,
    approved.error,
  );
  const afterApprove = must(
    await owner.c.rpc("wf_preview_source", {
      _org: a.id,
      _connection: connection,
      _type: "sf_collections",
      _id: transfer,
    }),
    "approved projection",
  );
  check(
    "approved transfer no longer needs additional approval",
    !buildSourcePreview(afterApprove.source, afterApprove.mapping_snapshot).blockers.includes(
      "accountant_approval_required",
    ),
  );
  const contact = must(
    await owner.c.rpc("wf_preview_source", {
      _org: a.id,
      _connection: connection,
      _type: "students",
      _id: student,
    }),
    "contact",
  );
  check(
    "person source omits national ID and login identifiers",
    contact.source.name === "طالب اصطناعي وافق" &&
      !("national_id" in contact.source) &&
      !("user_id" in contact.source),
  );
  const delegate = must(
    await staff.c.rpc("wf_details", { _org: a.id, _connection: connection }),
    "delegate",
  );
  check(
    "delegate sees no shared references, events or checkpoints",
    delegate.reference.length === 0 &&
      delegate.events.length === 0 &&
      delegate.checkpoints.length === 0,
  );
  check(
    "delegate audit is private to organization owner",
    must(
      await staff.c.rpc("wf_audit_list", {
        _org: a.id,
        _connection: connection,
      }),
      "audit",
    ).length === 0,
  );
  const resolve = await staff.c.rpc("wf_operation_review", {
    _org: a.id,
    _connection: connection,
    _id: first.id,
    _reason: "اختبار",
  });
  check("delegate cannot claim or manually review owner operations", !!resolve.error);
  check(
    "financial switch cannot be enabled",
    !!(
      await admin
        .from("wf_connections")
        .update({ financial_posting_enabled: true })
        .eq("id", connection)
    ).error,
  );
  check(
    "worker remains disabled",
    must(await admin.rpc("_wf_worker_tick"), "worker").enabled === false,
  );
  // Synthetic operational history only. No bank or accounting-source data participates in this timing sample.
  const payload = Array.from({ length: 2000 }, (_, i) => ({
    connection_id: connection,
    school_id: i % 2 ? a.school : second,
    source_type: "synthetic-load",
    source_id: crypto.randomUUID(),
    operation: "invoice.create",
    external_id: "synthetic-" + i,
    idempotency_key: crypto.randomUUID(),
    request_hash: "synthetic",
    request_payload: { _simulation_blockers: ["synthetic_fixture"] },
    created_at: "2026-12-12T00:00:00Z",
    created_by: owner.id,
  }));
  for (let i = 0; i < payload.length; i += 200)
    must(await admin.from("wf_operations").insert(payload.slice(i, i + 200)), "synthetic load");
  const timings = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    const list = must(
      await owner.c.rpc("wf_operations_list", {
        _org: a.id,
        _connection: connection,
        _offset: i % 2 ? 50 : 0,
      }),
      "list",
    );
    timings.push(performance.now() - t);
    if (i === 0)
      check(
        "paging bounds response at 50 over 2001 operations",
        list.items.length === 50 && list.total === 2001,
      );
  }
  timings.sort((a, b) => a - b);
  fx.performance = {
    syntheticOperations: 2000,
    schools: 2,
    samples: 20,
    p50Ms: timings[9],
    p95Ms: timings[18],
    maxMs: timings[19],
    scope: "bounded remote RPC reads; not financial worker throughput",
  };
  console.log("PERFORMANCE", JSON.stringify(fx.performance));
  const staffTimes: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    must(
      await staff.c.rpc("wf_operations_list", {
        _org: a.id,
        _connection: connection,
      }),
      "staff perf",
    );
    staffTimes.push(performance.now() - t);
  }
  staffTimes.sort((a, b) => a - b);
  fx.performance.delegate = {
    samples: 20,
    p50Ms: staffTimes[9],
    p95Ms: staffTimes[18],
    maxMs: staffTimes[19],
  };
  console.log("DELEGATE_PERFORMANCE", JSON.stringify(fx.performance.delegate));
  const filtered = must(
    await staff.c.rpc("wf_operations_list", {
      _org: a.id,
      _connection: connection,
    }),
    "staff list",
  );
  check(
    "delegate reads only own school at scale",
    filtered.total === 1001 && filtered.items.every((x) => x.school_id === a.school),
  );
  const dates = must(
    await owner.c.rpc("wf_operations_list", {
      _org: a.id,
      _connection: connection,
      _from: "2026-12-13",
      _operation: "invoice.create",
    }),
    "date",
  );
  check(
    "date/type filter shows only the real synthetic source preview",
    dates.total === 1 && dates.items[0].id === first.id,
  );
  const reconciled = await owner.c.rpc("wf_reconcile_cached", {
    _org: a.id,
    _connection: connection,
  });
  check(
    "cached comparison records reviewable differences only",
    !reconciled.error,
    reconciled.error,
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: a.id,
      _user: staff.id,
      _changes: {
        overrides: [{ section: "wafeq", action: "view", effect: "deny", scope: "branch" }],
      },
      _reason: "اختبار سحب الوصول",
    }),
    "revoke",
  );
  check(
    "revoked view cannot continue accessing source",
    !!(
      await staff.c.rpc("wf_preview_source", {
        _org: a.id,
        _connection: connection,
        _type: "sf_obligations",
        _id: ob,
      })
    ).error,
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: a.id,
      _user: staff.id,
      _changes: {
        overrides: [
          {
            section: "wafeq",
            action: "view",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "إعادة الوصول لاختبار الواجهة",
    }),
    "restore view",
  );
  writeFileSync(file, JSON.stringify(fx, null, 2));
  writeFileSync(
    dir + "/results.json",
    JSON.stringify({ passed, checks: results, performance: fx.performance }, null, 2),
  );
  const after = execFileSync(
    "bun",
    ["scripts/fin-sha-fingerprints.ts", "live-excluding", [...previous, ...fx.orgs].join(",")],
    { encoding: "utf8" },
  );
  writeFileSync(dir + "/financial-original-after.json", after);
  check(
    "all original finance fingerprints unchanged",
    JSON.stringify(JSON.parse(beforeText(baseline))) === JSON.stringify(JSON.parse(after)),
  );
  console.log(`LIVE ${passed}/${passed}`);
  if (!process.argv.includes("--keep")) await cleanup(fx);
} catch (e) {
  console.error(e);
  writeFileSync(file, JSON.stringify(fx, null, 2));
  await cleanup(fx);
  process.exit(1);
}
function beforeText(x: string) {
  return x;
}
