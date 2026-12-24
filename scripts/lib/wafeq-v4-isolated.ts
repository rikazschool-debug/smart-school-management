import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
export async function verifyWafeqV4(
  db: PGlite,
  owner: string,
  staff: string,
  org: string,
  connection: string,
): Promise<number> {
  let passed = 0;
  const check = (name: string, value: boolean) => {
    if (!value) throw new Error(`FAIL ${name}`);
    passed++;
    console.log(`PASS ${name}`);
  };
  const one = async (sql: string, args: unknown[] = []) =>
    (await db.query<Record<string, unknown>>(sql, args)).rows[0]!;
  const refused = async (sql: string, args: unknown[] = []) => {
    try {
      await db.query(sql, args);
      return false;
    } catch {
      return true;
    }
  };
  for (const file of [
    "20261213182319_457b561a-721f-488e-9c5a-381093341829.sql",
    "20261213182355_5e8aaeba-27fa-4b99-8b41-c78c437d6fd5.sql",
    "20261213182528_22b2d8c1-9287-48c1-b1da-e7acb9a84133.sql",
    "20261213182941_e11c1df4-0767-4aae-967d-1db226b3f862.sql",
    "20261213183109_8df19440-fb1b-48bb-8881-49feefe4259d.sql",
    "20261213183521_907ec6b3-91e6-49a8-b1b5-a47a3e019b08.sql",
    "20261213183830_1daa320a-e1f2-48f2-b249-87777b609425.sql",
    "20261213183948_40ea94a6-cae2-43e1-8113-32c5347fbd08.sql",
    "20261213184031_efe9d6d1-da74-43bc-883e-dbac8a7cf302.sql",
    "20261213184252_dbf6d199-8776-4ca6-9c8f-3e9963bf63e2.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  const approve = (
    actor = owner,
    organization: string | null = "demo",
    resources = ["accounts", "oauth", "webhooks"],
  ) =>
    one(
      "select _wf_read_approve($1,$2,$3,1,$4,$5,now()+interval '1 hour','https://rikaz.test') p",
      [actor, org, connection, organization, resources],
    );
  check(
    "phase04 approval forbidden to nonowner",
    await refused(
      "select _wf_read_approve($1,$2,$3,1,'demo',array['accounts'],now()+interval '1 hour','https://rikaz.test')",
      [staff, org, connection],
    ),
  );
  check(
    "phase04 discovery cannot include scoped resources",
    await refused(
      "select _wf_read_approve($1,$2,$3,1,null,array['accounts'],now()+interval '1 hour','https://rikaz.test')",
      [owner, org, connection],
    ),
  );
  const approval = (await approve()).p;
  check("phase04 approval has permanent transaction identity", !!approval.id);
  check(
    "phase04 unchecked writer is no longer service-executable",
    (
      await one(
        "select has_function_privilege('service_role','_wf_reference_sync(uuid,uuid,text,jsonb,timestamptz)','EXECUTE') v",
      )
    ).v === false,
  );
  const pageArgs = [
    owner,
    connection,
    1,
    "demo",
    approval.id,
    "accounts",
    "accounts",
    [{ id: "phase04-account", organization_id: "demo" }],
    "2026-12-13T00:00:00Z",
  ];
  check(
    "phase04 checked page saves atomically",
    (await one("select _wf_reference_page($1,$2,$3,$4,$5,$6,$7,$8,$9) n", pageArgs)).n === 1,
  );
  check(
    "phase04 wrong organization page rejected",
    await refused("select _wf_reference_page($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      ...pageArgs.slice(0, 3),
      "other",
      ...pageArgs.slice(4),
    ]),
  );
  check(
    "phase04 cross-organization payload rejected",
    await refused("select _wf_reference_page($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      ...pageArgs.slice(0, 7),
      [{ id: "other", organization_id: "other" }],
      "2099-01-01",
    ]),
  );
  await approve();
  check(
    "phase04 replaced approval cannot save old page",
    await refused("select _wf_reference_page($1,$2,$3,$4,$5,$6,$7,$8,$9)", pageArgs),
  );
  await db.query(
    "update wf_connections set webhook_cipher=_wf_crypt('whsec_c3ludGhldGlj'),auth_method='oauth' where id=$1",
    [connection],
  );
  const signing = (await one("select _wf_webhook_context($1) p", [connection])).p;
  check(
    "phase04 signing context has no API or OAuth credentials",
    Object.keys(signing).sort().join(",") === "organization,revision,signing_secret",
  );
  const generation = (
    await one("select token_generation g from wf_connections where id=$1", [connection])
  ).g;
  const claim = (
    await one("select _wf_refresh_claim($1,$2,1,$3) p", [owner, connection, generation])
  ).p;
  check(
    "phase04 second refresh claim refused",
    await refused("select _wf_refresh_claim($1,$2,1,$3)", [owner, connection, generation]),
  );
  check(
    "phase04 null generation cannot complete",
    await refused("select _wf_refresh_finish($1,$2,1,null,$3,$4)", [
      owner,
      connection,
      claim.lease,
      { access_token: "synthetic", refresh_token: "synthetic" },
    ]),
  );
  check(
    "phase04 null lease cannot complete",
    await refused("select _wf_refresh_finish($1,$2,1,$3,null,$4)", [
      owner,
      connection,
      generation,
      { access_token: "synthetic", refresh_token: "synthetic" },
    ]),
  );
  await db.query("select _wf_refresh_finish($1,$2,1,$3,$4,$5)", [
    owner,
    connection,
    generation,
    claim.lease,
    { access_token: "synthetic", refresh_token: "synthetic" },
  ]);
  check(
    "phase04 refresh advances token generation",
    Number(
      (await one("select token_generation g from wf_connections where id=$1", [connection])).g,
    ) ===
      Number(generation) + 1,
  );
  check(
    "phase04 generic OAuth store no longer service-executable",
    (
      await one(
        "select has_function_privilege('service_role','_wf_oauth_store(uuid,integer,jsonb)','EXECUTE') v",
      )
    ).v === false,
  );
  await db.query("select _wf_connection_disabled($1,$2,true,'Synthetic closure')", [
    owner,
    connection,
  ]);
  check(
    "phase04 disabled connection loses approval",
    (await one("select read_approval from wf_connections where id=$1", [connection]))
      .read_approval === null,
  );
  check(
    "phase04 late test cannot reactivate disabled connection",
    await refused("select _wf_record_test($1,$2,1,true,'connected',null,$3)", [
      owner,
      connection,
      { id: "demo" },
    ]),
  );
  check(
    "phase04 disabled signing secret unavailable",
    await refused("select _wf_webhook_context($1)", [connection]),
  );
  check(
    "phase04 real worker stays disabled",
    await refused("select _wf_fin_claim($1,$2,$3,$4)", [
      owner,
      org,
      connection,
      crypto.randomUUID(),
    ]),
  );
  check(
    "phase04 internals not executable by authenticated",
    (
      await one(
        "select has_function_privilege('authenticated','_wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text)','EXECUTE') v",
      )
    ).v === false,
  );
  check(
    "phase04 financial posting cannot be enabled",
    await refused("update wf_connections set financial_posting_enabled=true where id=$1", [
      connection,
    ]),
  );
  const snapshot = await db.dumpDataDir();
  const { PGlite } = await import("@electric-sql/pglite");
  const restored = new PGlite({ loadDataDir: snapshot });
  try {
    const original = await db.query(
      "select id,source_id,fence,state,wafeq_id from wf_operations order by id",
    );
    const copy = await restored.query(
      "select id,source_id,fence,state,wafeq_id from wf_operations order by id",
    );
    check(
      "phase04 local snapshot preserves operation identities and fences",
      JSON.stringify(original.rows) === JSON.stringify(copy.rows),
    );
    const security = (
      await restored.query<Record<string, unknown>>(
        "select bool_and(relrowsecurity) rls from pg_class where relnamespace='public'::regnamespace and relname like 'wf_%' and relkind='r'",
      )
    ).rows[0]!;
    check("phase04 local restore preserves Wafeq RLS", security["rls"] === true);
    let rejected = false;
    try {
      await restored.query("update wf_connections set financial_posting_enabled=true where id=$1", [
        connection,
      ]);
    } catch {
      rejected = true;
    }
    check("phase04 restored trigger and posting constraint refuse activation", rejected);
    const privileges = (
      await restored.query<Record<string, unknown>>(
        "select has_function_privilege('authenticated','_wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text)','EXECUTE') v",
      )
    ).rows[0]!;
    check("phase04 restored internal RPC privileges remain closed", privileges["v"] === false);
  } finally {
    await restored.close();
  }
  return passed;
}
