import "./lib/user-pool";
import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";

const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const fixture = JSON.parse(readFileSync("/tmp/browser/wafeq-phase03/fixture.json", "utf8")) as {
  org: string;
  school: string;
  connection: string;
  users: { owner: { session: Session } };
};
const owner = createClient(url!, key, { auth: { persistSession: false } });
const run = new TestRun(admin, "wafeq-phase04-independent-reads");
const clients: SupabaseClient[] = [];
const out = "/tmp/wafeq-v4/evidence";
mkdirSync(out, { recursive: true });
async function must<T>(value: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const result = await value;
  if (result.error) throw new Error("independent_user_load_failed");
  return result.data;
}
try {
  await must(owner.auth.setSession(fixture.users.owner.session));
  for (let i = 0; i < 20; i++) {
    const email = `wf04-load-${crypto.randomUUID()}@rikaz.test`,
      password = `Wf-${crypto.randomUUID()}`;
    const user = await must(
      admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "اختبار حمل وافق المستقل" },
      }),
    );
    if (!user.user) throw new Error("independent_user_missing");
    run.addUser(user.user.id);
    await must(
      admin.from("memberships").insert({
        org_id: fixture.org,
        school_id: fixture.school,
        user_id: user.user.id,
        role: "teacher",
        is_active: true,
      }),
    );
    await must(
      owner.rpc("perm_apply", {
        _org: fixture.org,
        _user: user.user.id,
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
        _reason: "اختبار قراءة مستقل فقط",
      }),
    );
    const client = createClient(url!, key, { auth: { persistSession: false } });
    await must(client.auth.signInWithPassword({ email, password }));
    clients.push(client);
  }
  const before = await admin
    .from("wf_operations")
    .select("id", { count: "exact", head: true })
    .eq("connection_id", fixture.connection);
  if (before.error || before.count !== 2001) throw new Error("synthetic_load_baseline_mismatch");
  const results = [];
  for (const concurrentUsers of [10, 20]) {
    const times: number[] = [];
    let failures = 0,
      scopeViolations = 0;
    const started = performance.now();
    await Promise.all(
      clients.slice(0, concurrentUsers).map(async (client) => {
        for (let i = 0; i < 100; i++) {
          const start = performance.now();
          const r = await client.rpc("wf_operations_list", {
            _org: fixture.org,
            _connection: fixture.connection,
            _offset: i % 2 ? 50 : 0,
          });
          times.push(performance.now() - start);
          if (r.error) {
            failures++;
            continue;
          }
          const rows = r.data as {
            items: { school_id: string }[];
            total: number;
          };
          if (rows.total !== 1001 || rows.items.some((item) => item.school_id !== fixture.school))
            scopeViolations++;
        }
      }),
    );
    const durationMs = performance.now() - started;
    times.sort((a, b) => a - b);
    results.push({
      concurrentUsers,
      independentAuthUsers: concurrentUsers,
      requests: times.length,
      failures,
      scopeViolations,
      meanMs: times.reduce((a, b) => a + b, 0) / times.length,
      p95Ms: times[Math.ceil(times.length * 0.95) - 1],
      maxMs: times.at(-1),
      durationMs,
      requestsPerSecond: times.length / (durationMs / 1000),
    });
  }
  const after = await admin
    .from("wf_operations")
    .select("id", { count: "exact", head: true })
    .eq("connection_id", fixture.connection);
  if (after.error || after.count !== before.count) throw new Error("synthetic_operations_changed");
  writeFileSync(
    `${out}/independent-user-reads.json`,
    JSON.stringify(
      {
        scope:
          "Hosted test Auth identities and scoped RPC reads over 2001 operations. NOT financial worker throughput or Wafeq performance.",
        operationsBefore: before.count,
        operationsAfter: after.count,
        results,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify(results));
  if (results.some((r) => r.failures || r.scopeViolations))
    throw new Error("independent_user_load_acceptance_failed");
} finally {
  await run.deleteNotifications();
  for (const id of run.users) {
    await must(admin.from("memberships").delete().eq("user_id", id).eq("org_id", fixture.org));
    await must(admin.from("perm_overrides").delete().eq("user_id", id).eq("org_id", fixture.org));
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) {
      process.exitCode = 1;
      console.error("independent_user_cleanup_failed");
    }
  }
}
