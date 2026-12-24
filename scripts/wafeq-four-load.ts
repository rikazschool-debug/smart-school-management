import {
  createFixture,
  custody,
  purchase,
  expense,
  user,
  must,
  admin,
  cleanup,
  dir,
  file,
  key,
  type Fixture,
} from "./wafeq-four-fixture";
import {
  stageWafeqSourceJourney,
  runSimulationWafeqWorker,
} from "../src/lib/wafeq-financial.server";
import { writeFileSync } from "node:fs";
let f: Fixture | undefined;
const results: unknown[] = [];
try {
  f = await createFixture("multi-document-load");
  const fixture = f;
  console.log("LOAD_STAGE fixture-ready");
  // One real generated supplier is deliberately mapped by the synthetic fixture owner, rather than fabricated.
  const contact = await must(
    admin.rpc("_wf_alt_request", {
      _actor: f.owner.id,
      _org: f.org,
      _connection: f.connection,
      _organization: "synthetic-" + f.org,
      _resource: "contacts",
      _method: "POST",
      _id: null,
      _payload: {
        name: "مورد اختبار وافق",
        is_supplier: true,
        external_id: "four-load-supplier",
      },
      _token: key(),
      _offset: 0,
      _limit: 100,
    }),
  );
  await must(
    admin
      .from("wf_mappings")
      .update({
        value: {
          account_id: "synthetic-accounts-1",
          tax_rate_id: "synthetic-tax-rates-1",
          contact_id: contact.body.id,
        },
      })
      .eq("connection_id", f.connection)
      .eq("category", "expense")
      .eq("key", "default"),
  );
  console.log("LOAD_STAGE supplier-ready");
  const funded = await custody(f, 20000);
  console.log("LOAD_STAGE custody-funded");
  const actors = [];
  for (let n = 0; n < 20; n++) {
    const a = await user(f.run);
    f.actors.push(a);
    await must(
      admin.from("memberships").insert({
        org_id: f.org,
        user_id: a.id,
        role: "org_owner",
        is_active: true,
      }),
    );
    actors.push(a);
  }
  console.log("LOAD_STAGE twenty-actors-ready");
  for (const concurrency of process.argv.includes("--20-only") ? [20] : [10, 20]) {
    const secret =
      concurrency === 10 ? "synthetic_four__rate_limit" : "synthetic_four__lost_response";
    await must(
      admin.rpc("_wf_connection_save", {
        _actor: f.owner.id,
        _org: f.org,
        _id: f.connection,
        _p: {
          name: "اختبار حمل متعدد المستندات",
          environment: "demo",
          auth_method: "api_key",
        },
        _api_key: secret,
      }),
    );
    const c = await must(
      admin.from("wf_connections").select("revision").eq("id", f.connection).single(),
    );
    await must(
      admin.rpc("_wf_record_test", {
        _actor: f.owner.id,
        _connection: f.connection,
        _revision: c.revision,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: { id: "synthetic-" + f.org, name: "Synthetic load" },
      }),
    );
    const before = await admin
      .from("wf_operations")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", f.connection);
    if (before.error) throw before.error;
    const baseline = before.count ?? 0;
    const times: number[] = [];
    let failures = 0;
    const graphs: string[] = [];
    const started = performance.now();
    console.log("LOAD_STAGE prepare-sources", concurrency);
    const inputs: { source: string; refund: string }[] = new Array(500);
    const prepStart = performance.now();
    // Source creation is fixture preparation, not financial worker load. Bound operational writers
    // so this test measures 10/20 accounting users rather than contention in the custody entry forms.
    await Promise.all(
      Array.from({ length: 4 }, async (_, producer) => {
        for (let index = producer; index < 500; index += 4) {
          const order = await purchase(fixture, funded.id, 20);
          const source = await expense(fixture, funded.id, 10, {
            purchase_request_id: order,
            invoice_no: `MULTI-${concurrency}-${index}`,
            description: `مصدر حمل ${concurrency}-${index}`,
            tax_invoice: index % 5 === 0,
            lines: [{ description: "مواد", amount: 10, taxable: index % 5 === 0 }],
          });
          const refund = (await must(
            fixture.holder.client.rpc("pc_refund_create", {
              _expense: source,
              _amount: 5,
              _reason: "رد جزء من مشتريات الحمل",
              _key: key(),
            }),
          )) as string;
          await file(fixture, "refund", refund, fixture.holder);
          await must(
            fixture.accountant.client.rpc("pc_refund_decide", {
              _id: refund,
              _collect: true,
              _reason: null,
            }),
          );
          inputs[index] = { source, refund };
        }
      }),
    );
    const fixturePreparationMs = performance.now() - prepStart;
    console.log("LOAD_STAGE sources-ready", concurrency);
    await Promise.all(
      actors.slice(0, concurrency).map(async (a, worker) => {
        for (let index = worker; index < inputs.length; index += concurrency) {
          const t = performance.now();
          try {
            const { source, refund } = inputs[index]!;
            await must(
              a.client.rpc("wf_preview_source", {
                _org: fixture.org,
                _connection: fixture.connection,
                _type: "pc_expenses",
                _id: source,
              }),
            );
            const staged = await stageWafeqSourceJourney(
              a.id,
              fixture.org,
              fixture.connection,
              "pc_expenses",
              source,
            );
            if (staged.blockers.length) throw new Error(JSON.stringify(staged.blockers));
            graphs.push(staged.id);
            const note = await stageWafeqSourceJourney(
              a.id,
              fixture.org,
              fixture.connection,
              "pc_refunds",
              refund,
            );
            if (note.blockers.length) throw new Error(JSON.stringify(note.blockers));
          } catch (err) {
            failures++;
            if (failures < 4) console.error("FLOW_FAILED", String(err));
          }
          times.push(performance.now() - t);
        }
      }),
    );
    if (failures) throw new Error("failed_actual_sources:" + failures);
    let rounds = 0;
    const workerStart = performance.now();
    for (; rounds < 100; rounds++) {
      const batch = await Promise.all(
        actors
          .slice(0, concurrency)
          .map((a) => runSimulationWafeqWorker(a.id, fixture.org, fixture.connection, 100)),
      );
      const pending = await must(
        admin
          .from("wf_operations")
          .select("id", { count: "exact" })
          .eq("connection_id", fixture.connection)
          .neq("simulation_state", "succeeded"),
      );
      if (!pending.length) break;
      if (batch.every((b) => b.processed === 0 && b.recovered === 0))
        await new Promise((r) => setTimeout(r, 1000));
    }
    const rows: unknown[] = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await must(
        admin
          .from("wf_operations")
          .select("id,simulation_state,state,wafeq_id,attempts")
          .eq("connection_id", fixture.connection)
          .order("id")
          .range(offset, offset + 499),
      );
      rows.push(...batch);
      if (batch.length < 500) break;
    }
    const expected = baseline + 2999 + 1;
    if (
      rows.length !== expected ||
      rows.some(
        (r) => r.simulation_state !== "succeeded" || r.state !== "blocked" || r.wafeq_id !== null,
      )
    )
      throw new Error(
        "multi_document_terminal_state:" +
          JSON.stringify({
            expected,
            rows: rows.length,
            incomplete: rows.filter((r) => r.simulation_state !== "succeeded").slice(0, 3),
          }),
      );
    const docs = await admin
      .from("wf_alt_documents")
      .select("document_id", { count: "exact", head: true })
      .eq("connection_id", fixture.connection);
    if (docs.error || docs.count !== expected + 1)
      throw new Error("provider_duplicate_or_missing:" + docs.count);
    times.sort((a, b) => a - b);
    results.push({
      concurrency,
      independentAuthUsers: concurrency,
      actualSourceJourneys: 500,
      newFinancialDocuments: 3000,
      completed: 3000,
      failed: 0,
      duplicates: 0,
      sourceP95Ms: times[Math.floor(times.length * 0.95)],
      fixturePreparationMs,
      sourceDurationMs: workerStart - started - fixturePreparationMs,
      workerDurationMs: performance.now() - workerStart,
      fault:
        concurrency === 10
          ? "429 then bounded retry"
          : "committed lost response then read-only recovery",
      rounds,
    });
    console.log("MULTI_LOAD " + JSON.stringify(results.at(-1)));
    const providerBefore = docs.count;
    await Promise.all(
      actors
        .slice(0, concurrency)
        .map((a) => runSimulationWafeqWorker(a.id, fixture.org, fixture.connection, 100)),
    );
    if (
      (
        await admin
          .from("wf_alt_documents")
          .select("document_id", { count: "exact", head: true })
          .eq("connection_id", fixture.connection)
      ).count !== providerBefore
    )
      throw new Error("worker_replay_duplicates");
  }
  writeFileSync(
    dir + "/load-with-payments.json",
    JSON.stringify({ results, org: f.org, externalPosting: false }, null, 2),
  );
  console.log("MULTI_DOCUMENT_LOAD_PASSED");
} finally {
  if (f) await cleanup(f);
}
