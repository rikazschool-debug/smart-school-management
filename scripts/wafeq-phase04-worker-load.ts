import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
import { buildSourcePreview } from "../src/lib/wafeq/financial";
import { simulateFinancialOperation } from "../src/lib/wafeq-financial.server";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const fixture = JSON.parse(readFileSync("/tmp/browser/wafeq-v4-v2/fixture.json", "utf8")) as {
  org: string;
  owner: string;
  connection: string;
  schools: string[];
  session: { access_token: string; refresh_token: string };
};
const run = new TestRun(admin, "wafeq-v4-v2-db-worker-load");
async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error("db_worker_fixture_action_failed");
  return r.data;
}
const clients: { id: string; client: SupabaseClient }[] = [];
const results: unknown[] = [];
try {
  const second = await must(
    admin
      .from("schools")
      .insert({ org_id: fixture.org, name: "مدرسة اختبار حمل وافق v2" })
      .select("id")
      .single(),
  );
  fixture.schools.push(second.id);
  writeFileSync("/tmp/browser/wafeq-v4-v2/fixture.json", JSON.stringify(fixture));
  await must(
    admin.from("wf_school_links").upsert(
      fixture.schools.map((school_id) => ({
        school_id,
        connection_id: fixture.connection,
        approved: true,
        created_by: fixture.owner,
      })),
    ),
  );
  // Explicitly artificial fixture decisions only; never approve the owner's real accounting configuration.
  await must(
    admin.from("wf_mappings").insert(
      [
        { key: "D02", value: { customer_type: "student" } },
        { key: "D04", value: { currency: "SAR" } },
        { key: "D18", value: { period_open: true } },
      ].map((m) => ({
        ...m,
        category: "policy",
        connection_id: fixture.connection,
        approved: true,
        created_by: fixture.owner,
      })),
    ),
  );
  for (let i = 0; i < 20; i++) {
    const password = `Wf-${crypto.randomUUID()}`;
    const user = await must(
      admin.auth.admin.createUser({
        email: `wf04v2load-${crypto.randomUUID()}@rikaz.test`,
        password,
        email_confirm: true,
      }),
    );
    if (!user.user) throw new Error("load_user_missing");
    run.addUser(user.user.id);
    await must(
      admin.from("memberships").insert({
        org_id: fixture.org,
        user_id: user.user.id,
        role: "org_owner",
        is_active: true,
      }),
    );
    const client = createClient(url!, process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, {
      auth: { persistSession: false },
    });
    await must(client.auth.signInWithPassword({ email: user.user.email!, password }));
    clients.push({ id: user.user.id, client });
  }
  const sources: { id: string; school_id: string }[] = [];
  for (let i = 0; i < 20; i++) {
    const rows = await must(
      admin
        .from("students")
        .insert(
          Array.from({ length: 200 }, (_, n) => ({
            school_id: fixture.schools[(i * 200 + n) % fixture.schools.length]!,
            full_name: `طالب حمل اصطناعي ${i * 200 + n}`,
            status: "active",
          })),
        )
        .select("id,school_id"),
    );
    sources.push(...rows);
  }
  for (const concurrency of [10, 20]) {
    const times: number[] = [];
    const operationIds: string[] = [];
    let errors = 0;
    const started = performance.now();
    const batch = sources.slice(concurrency === 10 ? 0 : 2000, concurrency === 10 ? 2000 : 4000);
    await Promise.all(
      clients.slice(0, concurrency).map(async ({ id: actor, client }, worker) => {
        for (let index = worker; index < batch.length; index += concurrency) {
          const source = batch[index]!;
          const t = performance.now();
          try {
            const projection = await must(
              client.rpc("wf_preview_source", {
                _org: fixture.org,
                _connection: fixture.connection,
                _type: "students",
                _id: source.id,
              }),
            );
            const preview = buildSourcePreview(projection.source, projection.mapping_snapshot);
            if (preview.blockers.length) throw new Error("unexpected_fixture_blocker");
            const operation = (await must(
              admin.rpc("_wf_stage_preview", {
                _actor: actor,
                _org: fixture.org,
                _connection: fixture.connection,
                _type: "students",
                _id: source.id,
                _source_hash: projection.source_hash,
                _operation: preview.operation,
                _request: {
                  ...preview.payload,
                  _document_kind: preview.kind,
                  _simulation_blockers: preview.blockers,
                },
                _mapping: preview.mappingSnapshot,
              }),
            )) as string;
            const outcome = await simulateFinancialOperation(
              actor,
              fixture.org,
              fixture.connection,
              operation,
            );
            if (outcome.outcome !== "succeeded") throw new Error("worker_not_succeeded");
            operationIds.push(operation);
          } catch {
            errors++;
          }
          times.push(performance.now() - t);
        }
      }),
    );
    times.sort((a, b) => a - b);
    const durationMs = performance.now() - started;
    results.push({
      concurrency,
      independentAuthUsers: concurrency,
      sourceRecords: batch.length,
      completed: operationIds.length,
      errors,
      duplicates: operationIds.length - new Set(operationIds).size,
      durationMs,
      p50Ms: times[Math.floor(times.length * 0.5)],
      p95Ms: times[Math.floor(times.length * 0.95)],
      operationsPerSecond: operationIds.length / (durationMs / 1000),
    });
    console.log(`LOAD users=${concurrency} completed=${operationIds.length} errors=${errors}`);
    if (errors || new Set(operationIds).size !== batch.length)
      throw new Error("db_worker_load_failed");
  }
  const count: {
    id: string;
    state: string;
    wafeq_id: string | null;
    simulation_state: string;
  }[] = [];
  for (let offset = 0; offset < 4000; offset += 500)
    count.push(
      ...(await must(
        admin
          .from("wf_operations")
          .select("id,state,wafeq_id,simulation_state")
          .eq("connection_id", fixture.connection)
          .order("id")
          .range(offset, offset + 499),
      )),
    );
  if (
    count.length !== 4000 ||
    count.some(
      (o) => o.state !== "blocked" || o.wafeq_id !== null || o.simulation_state !== "succeeded",
    )
  )
    throw new Error("db_worker_count_or_gate_failed");
  writeFileSync(
    "/tmp/wafeq-v4-v2/evidence/database-worker-load.json",
    JSON.stringify(
      {
        scope:
          "4000 actual synthetic student sources: 2000 at each of 10/20 independent users; installed simulateFinancialOperation with persisted claims. Not external posting, multi-document or service crash/restart acceptance.",
        results,
        completedSources: count.length,
        externalWafeqRequests: 0,
        realPostingEnabled: false,
      },
      null,
      2,
    ),
  );
} finally {
  for (const id of run.users) {
    await must(admin.from("memberships").delete().eq("org_id", fixture.org).eq("user_id", id));
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) await must(admin.auth.admin.updateUserById(id, { ban_duration: "87600h" }));
  }
}
