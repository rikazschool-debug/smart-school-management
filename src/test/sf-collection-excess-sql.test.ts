// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
let db: PGlite;
const patch = readFileSync("db/sf-collection-excess.sql", "utf8");
const student = "00000000-0000-4000-8000-000000000001",
  school = "00000000-0000-4000-8000-000000000002",
  org = "00000000-0000-4000-8000-000000000003",
  due = "00000000-0000-4000-8000-000000000004",
  connection = "00000000-0000-4000-8000-000000000005";
const key = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const body = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    method: "cash",
    paid_at: "2026-12-21",
    allocations: [{ obligation_id: due, amount: 500 }],
    ...extra,
  });
const collect = (n: number, p: string) =>
  db.query<{ id: string }>("select sf_collect($1,$2,$3::jsonb) id", [student, key(n), p]);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role anon;create role authenticated;create role service_role;
create table schools(id uuid primary key,org_id uuid);create table students(id uuid primary key,school_id uuid,is_synthetic boolean default false);
create table sf_obligations(id uuid primary key,student_id uuid,school_id uuid,status text,amount numeric);
create table sf_collections(id uuid primary key default gen_random_uuid(),org_id uuid,student_id uuid,school_id uuid,request_key uuid,payload jsonb,amount numeric,method text,paid_at date,ref text,payer text,notes text,status text default 'pending_accounting');
create table sf_allocations(collection_id uuid,obligation_id uuid,amount numeric);
create table sf_pending_transfers(id uuid primary key default gen_random_uuid(),org_id uuid,school_id uuid,student_id uuid,request_key uuid,payload jsonb,amount numeric,collection_id uuid);
create table wf_connections(id uuid primary key,org_id uuid,status text,environment text);create table wf_school_links(connection_id uuid,school_id uuid,approved boolean,cancelled_at timestamptz);
create table wf_mappings(connection_id uuid,school_id uuid,category text,key text,value jsonb,approved boolean,effective_from date,effective_to date,revision integer default 1,disabled_at timestamptz,cancelled_at timestamptz);
create function _sf_guard(uuid,text) returns void language sql as 'select';
create function _sf_event(uuid,uuid,text,uuid,jsonb,jsonb) returns void language sql as 'select';
create function _sf_receipt_issue(_collection uuid,_synthetic_point_in_time boolean) returns void language plpgsql as $f$ declare c sf_collections; yr uuid; snap jsonb; begin snap:=jsonb_build_object('year',(SELECT name FROM academic_years WHERE id=yr),'amount',c.amount::text); end $f$;
create function _sf_balance(_ob uuid) returns jsonb language sql as $f$ select jsonb_build_object('remaining',o.amount-coalesce((select sum(a.amount) from sf_allocations a where a.obligation_id=o.id),0)) from sf_obligations o where o.id=_ob $f$;
CREATE FUNCTION public.sf_collect(_student uuid,_request_key uuid,_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE st students; o uuid; old sf_collections; item jsonb; b sf_obligations; v numeric; total numeric:=0; cid uuid; n integer; collection_school uuid;
BEGIN
  SELECT * INTO st FROM students WHERE id=_student FOR UPDATE;
  SELECT school_id INTO collection_school FROM sf_obligations WHERE id=(_p->'allocations'->0->>'obligation_id')::uuid AND student_id=_student;
  PERFORM _sf_guard(collection_school,'collect');
  SELECT org_id INTO o FROM schools WHERE id=st.school_id;
  SELECT * INTO old FROM sf_collections WHERE org_id=o AND request_key=_request_key;
  IF old.id IS NOT NULL THEN
    IF old.student_id<>_student OR old.payload<>_p THEN RAISE EXCEPTION 'مفتاح إعادة المحاولة مستخدم لعملية أخرى'; END IF;
    RETURN old.id;
  END IF;
  FOR item IN SELECT x FROM jsonb_array_elements(_p->'allocations') x ORDER BY x->>'obligation_id' LOOP
    SELECT * INTO b FROM sf_obligations WHERE id=(item->>'obligation_id')::uuid AND student_id=_student FOR UPDATE;
    v:=(item->>'amount')::numeric;
    IF b.id IS NULL OR b.status<>'pending' OR v IS NULL OR v<=0 OR v<>round(v,2) OR v>(_sf_balance(b.id)->>'remaining')::numeric THEN RAISE EXCEPTION 'مبلغ السداد غير صالح أو أكبر من المتبقي'; END IF;
    total:=total+v;
  END LOOP;
  INSERT INTO sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,notes)
    VALUES(o,st.id,collection_school,_request_key,_p,total,_p->>'method',(_p->>'paid_at')::date,_p->>'ref',_p->>'payer',_p->>'notes') RETURNING id INTO cid;
  FOR item IN SELECT * FROM jsonb_array_elements(_p->'allocations') LOOP
    INSERT INTO sf_allocations(collection_id,obligation_id,amount) VALUES(cid,(item->>'obligation_id')::uuid,(item->>'amount')::numeric);
  END LOOP;
  RETURN cid;
END $f$;
create function sf_transfer_submit(_student uuid,_request_key uuid,_p jsonb) returns uuid language plpgsql as $f$ declare total numeric:=0; cid uuid; item jsonb; begin
  for item in select x from jsonb_array_elements(_p->'allocations') x loop total:=total+(item->>'amount')::numeric; end loop;
  cid := sf_collect(_student, _request_key, _p);
  insert into sf_pending_transfers(student_id,request_key,payload,amount,collection_id) values(_student,_request_key,_p,total,cid);
  return cid; end $f$;
insert into schools values('${school}','${org}');insert into students values('${student}','${school}');
insert into wf_connections values('${connection}','${org}','connected','demo');insert into wf_school_links values('${connection}','${school}',true);
`);
  await db.exec(patch);
  await db.exec(patch);
}, 30000);
beforeEach(async () => {
  await db.exec(
    `truncate sf_collections,sf_allocations,sf_pending_transfers,wf_mappings,sf_obligations;insert into sf_obligations values('${due}','${student}','${school}','pending',500);`,
  );
});
afterAll(async () => {
  await db?.close();
});
const approve = (key: string, value: string) =>
  db.exec(
    `insert into wf_mappings(connection_id,category,key,value,approved) values('${connection}','policy','${key}','${value}',true)`,
  );
const totals = async () =>
  (
    await db.query<{
      collections: number;
      amount: string | null;
      allocated: string | null;
    }>(
      "select (select count(*)::int from sf_collections) collections,(select sum(amount)::text from sf_collections) amount,(select sum(amount)::text from sf_allocations) allocated",
    )
  ).rows[0];
it("refuses 600 against 500 while no approved Wafeq credit policy exists, leaving nothing recorded", async () => {
  expect(
    (
      await db.query<{ s: { ready: boolean; reason: string } }>(
        "select sf_collection_credit_status($1,$2) s",
        [student, school],
      )
    ).rows[0]?.s,
  ).toMatchObject({ ready: false });
  await expect(
    collect(1, body({ credit_amount: "100.00", received_amount: "600.00" })),
  ).rejects.toThrow("غير معتمدة");
  expect(await totals()).toEqual({
    collections: 0,
    amount: null,
    allocated: null,
  });
});
it("records 600 as 500 allocated to fees plus exactly 100 student credit once the policy is approved", async () => {
  await approve("D10", '{"remainder_mode":"advance"}');
  const first = await collect(2, body({ credit_amount: "100.00", received_amount: "600.00" }));
  expect(await totals()).toEqual({
    collections: 1,
    amount: "600.00",
    allocated: "500",
  });
  expect(
    (await collect(2, body({ credit_amount: "100.00", received_amount: "600.00" }))).rows[0]?.id,
  ).toBe(first.rows[0]?.id);
  expect(await totals()).toEqual({
    collections: 1,
    amount: "600.00",
    allocated: "500",
  });
  await expect(
    collect(2, body({ credit_amount: "200.00", received_amount: "700.00" })),
  ).rejects.toThrow("مفتاح إعادة المحاولة");
});
it("requires the received amount to equal allocations plus credit and never allocates above the due", async () => {
  await approve("D10", '{"remainder_mode":"advance"}');
  await expect(
    collect(3, body({ credit_amount: "100.00", received_amount: "650.00" })),
  ).rejects.toThrow("لا يطابق");
  await expect(
    collect(
      4,
      JSON.stringify({
        method: "cash",
        paid_at: "2026-12-21",
        allocations: [{ obligation_id: due, amount: 600 }],
      }),
    ),
  ).rejects.toThrow("أكبر من المتبقي");
  await expect(collect(5, body({ credit_amount: "-1", received_amount: "499" }))).rejects.toThrow(
    "لا يطابق",
  );
  expect((await totals())?.collections).toBe(0);
});
it("an unallocated policy needs its own approved credit-note decision", async () => {
  await approve("D10", '{"remainder_mode":"unallocated"}');
  await expect(
    collect(6, body({ credit_amount: "100.00", received_amount: "600.00" })),
  ).rejects.toThrow("غير معتمدة");
  await approve("D22", '{"unallocated_mode":"credit_note"}');
  await collect(6, body({ credit_amount: "100.00", received_amount: "600.00" }));
  expect((await totals())?.amount).toBe("600.00");
});
it("an ordinary exact payment is unchanged and a bank review carries the full received amount", async () => {
  await collect(7, body());
  expect(await totals()).toEqual({
    collections: 1,
    amount: "500",
    allocated: "500",
  });
  await db.exec(`truncate sf_collections,sf_allocations`);
  await approve("D10", '{"remainder_mode":"advance"}');
  await db.query("select sf_transfer_submit($1,$2,$3::jsonb)", [
    student,
    key(8),
    body({
      method: "bank",
      credit_amount: "100.00",
      received_amount: "600.00",
    }),
  ]);
  expect(
    (await db.query<{ amount: string }>("select amount::text from sf_pending_transfers")).rows[0]
      ?.amount,
  ).toBe("600.00");
});
it("freezes the credit amount in the receipt snapshot definition", async () => {
  expect(
    (
      await db.query<{ d: string }>(
        "select pg_get_functiondef('_sf_receipt_issue(uuid,boolean)'::regprocedure) d",
      )
    ).rows[0]?.d,
  ).toContain("'credit_amount'");
});
