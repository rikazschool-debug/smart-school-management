// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1),
  connection = id(2),
  student = id(3),
  sibling = id(4),
  owner = id(5),
  staff = id(6),
  guardian = id(7),
  source = id(8);
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TABLE organizations(id uuid PRIMARY KEY);CREATE TABLE students(id uuid PRIMARY KEY);CREATE TABLE pc_suppliers(id uuid PRIMARY KEY,org_id uuid,name text,active boolean);CREATE TABLE wf_connections(id uuid PRIMARY KEY,org_id uuid,environment text,status text,wafeq_organization_id text,revision integer);
 CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${owner}'$$;
 CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF $1<>'${owner}' THEN RAISE EXCEPTION 'owner_required';END IF;END$$;
 CREATE FUNCTION _wf_p2_authorize(uuid,uuid,uuid,uuid,text) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN IF $1='${guardian}' OR $4 NOT IN ('${student}','${sibling}') THEN RAISE EXCEPTION 'not_authorized';END IF;RETURN '{}'::jsonb;END$$;
 CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,uuid,jsonb,text) RETURNS void LANGUAGE sql AS $$SELECT$$;
 INSERT INTO organizations VALUES('${org}');INSERT INTO students VALUES('${student}'),('${sibling}');INSERT INTO wf_connections VALUES('${connection}','${org}','demo','connected','provider',1);`);
  for (const path of [
    "20261215180750_a7f88d34-c211-4fdb-bb79-9cff643e97e1.sql",
    "20261215180830_4fb33a9a-eb95-4a57-a8a2-c374849023da.sql",
    "20261215180921_b5d22a10-3649-47dc-971e-5b15e635068b.sql",
    "20261215181418_296ab6cb-a2e0-4d18-bc61-81460a9e9182.sql",
  ])
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${path}`, import.meta.url), "utf8"),
    );
  await db.exec(
    "GRANT ALL ON wf_phase2_simulations,wf_phase2_supplier_links TO authenticated,anon",
  );
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261215182211_9d32f3ba-0ba9-41c2-8760-791063dc2b3a.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
const save = (
  actor: string,
  child: string | null,
  src: string,
  operation: string,
  request: unknown,
) =>
  db.query<{ result: { id: string; replayed: boolean } }>(
    "SELECT _wf_p2_sim_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) result",
    [
      actor,
      org,
      connection,
      child,
      src,
      operation,
      "provider",
      1,
      JSON.stringify(request),
      JSON.stringify({
        isolated: true,
        noProviderWrites: true,
        outcome: "succeeded",
      }),
    ],
  );
const read = (actor: string, child: string | null, src: string, operation: string) =>
  db.query<{ result: unknown }>("SELECT _wf_p2_sim_read($1,$2,$3,$4,$5,$6) result", [
    actor,
    org,
    connection,
    child,
    src,
    operation,
  ]);
it("same persistent contact simulation survives replay and concurrent requests without a second record", async () => {
  const results = await Promise.all([
    save(staff, student, student, "student.create", { external_id: "000158" }),
    save(staff, student, student, "student.create", { external_id: "000158" }),
  ]);
  expect(results[0]?.rows[0]?.result.id).toBe(results[1]?.rows[0]?.result.id);
  expect(results.map((r) => r.rows[0]?.result.replayed).sort()).toEqual([false, true]);
  expect((await read(staff, student, student, "student.create")).rows[0]?.result).not.toBeNull();
});
it("changed request cannot overwrite a completed simulation", async () => {
  await expect(
    save(staff, student, student, "student.create", { external_id: "000159" }),
  ).rejects.toThrow("simulation_replay_conflict");
});
it("student invoice recovery cannot read another student simulation even with a known source identity", async () => {
  await save(staff, student, source, "invoice.create", {
    status: "DRAFT",
    external_id: "synthetic:invoice",
  });
  expect((await read(staff, sibling, source, "invoice.create")).rows[0]?.result).toBeNull();
  await expect(
    save(staff, sibling, source, "invoice.create", {
      status: "DRAFT",
      external_id: "synthetic:invoice",
    }),
  ).rejects.toThrow("simulation_replay_conflict");
});
it("supplier simulations need owner authority; family cannot create or read simulations", async () => {
  await expect(
    save(staff, null, id(9), "supplier.create", { name: "Synthetic supplier" }),
  ).rejects.toThrow("owner_required");
  expect(
    (
      await save(owner, null, id(9), "supplier.create", {
        name: "Synthetic supplier",
      })
    ).rows[0]?.result.id,
  ).toBeTruthy();
  await expect(read(guardian, student, student, "student.create")).rejects.toThrow(
    "not_authorized",
  );
});
it("only DRAFT simulations are saved and changed connection identity is refused", async () => {
  await expect(save(staff, student, id(10), "invoice.create", { status: "SENT" })).rejects.toThrow(
    "draft_only",
  );
  await db.exec(`UPDATE wf_connections SET revision=2 WHERE id='${connection}'`);
  expect((await read(staff, student, source, "invoice.create")).rows[0]?.result).toBeNull();
  await expect(save(staff, student, id(11), "invoice.create", { status: "DRAFT" })).rejects.toThrow(
    "test_scope_changed",
  );
  await db.exec(`UPDATE wf_connections SET revision=1 WHERE id='${connection}'`);
});
it("private simulation tables and helpers expose no direct authenticated or anonymous access", async () => {
  expect(
    (
      await db.query(
        "SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname IN('_wf_p2_sim_save','_wf_p2_sim_read')",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('authenticated','wf_phase2_simulations','SELECT') allowed",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('authenticated','wf_phase2_supplier_links','SELECT') OR has_table_privilege('anon','wf_phase2_simulations','SELECT') allowed",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
});

const link = (actor: string, supplierId: string, contact: string, proof: unknown) =>
  db.query<{ link: string }>("SELECT _wf_p2_supplier_link($1,$2,$3,$4,$5,$6,$7,$8) link", [
    actor,
    org,
    connection,
    supplierId,
    "provider",
    1,
    contact,
    JSON.stringify(proof),
  ]);
it("explicit supplier link is owner-only, persistent and uses its registry reference without guardian fields", async () => {
  const supplierId = id(12);
  await db.exec(
    `INSERT INTO pc_suppliers VALUES('${supplierId}','${org}','Synthetic supplier',true)`,
  );
  const proof = {
    id: "contact",
    name: "Synthetic supplier",
    is_supplier: true,
    external_id: `rikaz:supplier:${supplierId}`,
  };
  await expect(link(staff, supplierId, "contact", proof)).rejects.toThrow("owner_required");
  const first = await link(owner, supplierId, "contact", proof),
    repeated = await link(owner, supplierId, "contact", proof);
  expect(first.rows[0]?.link).toBe(repeated.rows[0]?.link);
  expect(
    (await db.query("SELECT count(*)::integer count FROM wf_phase2_supplier_links")).rows[0],
  ).toEqual({ count: 1 });
  await expect(link(owner, supplierId, "other", { ...proof, id: "other" })).rejects.toThrow(
    "supplier_link_conflict",
  );
  await expect(
    link(owner, supplierId, "contact", { ...proof, is_supplier: false }),
  ).rejects.toThrow("supplier_proof_required");
});
it("different registered suppliers cannot share one verified supplier contact", async () => {
  const supplierId = id(13);
  await db.exec(`INSERT INTO pc_suppliers VALUES('${supplierId}','${org}','Other supplier',true)`);
  await expect(
    link(owner, supplierId, "contact", {
      id: "contact",
      name: "Other supplier",
      is_supplier: true,
      external_id: `rikaz:supplier:${supplierId}`,
    }),
  ).rejects.toThrow("unique");
});
