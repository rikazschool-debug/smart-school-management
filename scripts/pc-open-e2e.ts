import "./lib/user-pool.ts";
// Custody holder needs no procurement permission; the platform owner has no approval limit and may act on his own requests.
// Run: NODE_PATH=node_modules bun scripts/pc-open-e2e.ts   (test DB only)
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!String(URL).includes("czoaudsfbinpkwqsmhrd")) {
  console.error("not the Rikaz test DB");
  process.exit(2);
}
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const tr = new TestRun(admin, "pc-open-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e));
};
async function user(tag: string) {
  const email = `pco-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr.addUser(s.data.user!.id);
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
const later = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
const k = () => crypto.randomUUID();
const disb = (school: string) => ({
  kind: "invoice",
  target: "branch",
  school_id: school,
  lines: [{ payee: "مورد", ref_no: "F-1", amount: 200, description: "بند" }],
});
try {
  const owner = await user("owner"),
    plain = await user("plain"),
    st = await user("student"),
    padm = await user("padm");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة صلاحيات مفتوحة",
    _school_name: "فرع أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  await admin.from("memberships").insert([
    { user_id: plain.id, org_id: org, school_id: A, role: "teacher" },
    { user_id: st.id, org_id: org, school_id: A, role: "student" },
  ]);
  await admin.from("platform_admins").insert({ user_id: padm.id });

  // 1 holder: ordinary staff with no procurement permission
  const scope = await admin.rpc("perm_scope", {
    _org: org,
    _user: plain.id,
    _section: "procurement",
    _action: "create",
  });
  const c1 = await owner.c.rpc("pc_custody_save_approve", {
    _org: org,
    _school: A,
    _school_ids: [],
    _holder: plain.id,
    _purpose: "عهدة لموظف عادي",
    _amount: 1000,
    _due: later,
    _key: k(),
  });
  const row = c1.data
    ? (
        await admin
          .from("pc_custodies")
          .select("holder_id,status,amount")
          .eq("id", c1.data as string)
          .single()
      ).data
    : null;
  check(
    "1 owner saves and approves a custody for a staff member with no procurement permission",
    scope.data == null &&
      !c1.error &&
      row?.holder_id === plain.id &&
      row?.status === "approved" &&
      Number(row?.amount) === 1000,
    [scope, c1.error, row],
  );
  const c2 = await owner.c.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: st.id,
    _purpose: "طالب",
    _amount: 50,
    _due: later,
    _rev: 0,
    _key: k(),
  });
  check("2 a student still cannot receive a custody", !!c2.error, c2.error);
  const pSee = await plain.c.rpc("pc_custody_get", { _id: c1.data });
  check("3 the holder without permission gains no procurement access", !!pSee.error, pSee.data);

  // 2 platform owner: no limit, acts on own request end to end
  const me = (await padm.c.rpc("pc_me", { _org: org })).data;
  check(
    "4 platform owner: every capability at group level and no approval limit",
    me?.limit === null && Object.values(me?.caps ?? {}).every((v) => v === "org"),
    me && { limit: me.limit, caps: me.caps },
  );
  const d1 = await padm.c.rpc("pc_disb_save", {
    _org: org,
    _d: disb(A),
    _key: k(),
  });
  let g = (await padm.c.rpc("pc_disb_get", { _id: d1.data })).data;
  check(
    "5 platform owner sees review on his own payment request",
    !d1.error && g?.can?.review === true,
    [d1.error, g?.can],
  );
  const la = await padm.c.rpc("pc_disb_line_action", {
    _line: g.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: g.rev,
  });
  g = (await padm.c.rpc("pc_disb_get", { _id: d1.data })).data;
  const fin = await padm.c.rpc("pc_disb_finalize", {
    _id: d1.data,
    _rev: g.rev,
    _pay_date: "2026-12-20",
  });
  g = (await padm.c.rpc("pc_disb_get", { _id: d1.data })).data;
  check(
    "6 platform owner approves the line and gives final approval (200)",
    !la.error &&
      !fin.error &&
      g.status === "approved" &&
      Number(g.approved_total) === 200 &&
      g.can.pay === true,
    [la.error, fin.error, g.status, g.can],
  );
  const pay = await padm.c.rpc("pc_disb_pay", {
    _id: d1.data,
    _note: "اختبار",
  });
  g = (await padm.c.rpc("pc_disb_get", { _id: d1.data })).data;
  check("7 platform owner records the payment", !pay.error && !!g.paid_at, [pay.error]);
  const log =
    (
      await admin
        .from("pc_log")
        .select("action,actor")
        .eq("entity", "disb")
        .eq("entity_id", d1.data as string)
    ).data ?? [];
  check(
    "8 every step is logged under the platform owner's own account",
    log.length >= 4 && log.every((x) => x.actor === padm.id),
    log,
  );

  // 3 everyone else keeps the separation rule
  const d2 = await owner.c.rpc("pc_disb_save", {
    _org: org,
    _d: disb(A),
    _key: k(),
  });
  const og = (await owner.c.rpc("pc_disb_get", { _id: d2.data })).data;
  const ola = await owner.c.rpc("pc_disb_line_action", {
    _line: og.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: og.rev,
  });
  check(
    "9 the group's system manager still cannot approve his own request",
    !d2.error && og.can.review === false && !!ola.error,
    [d2.error, og?.can, ola.error],
  );
  const cA = await padm.c.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: plain.id,
    _purpose: "عهدة يقدّمها مالك المنصة",
    _amount: 300,
    _due: later,
    _rev: 0,
    _key: k(),
  });
  let cg = (await padm.c.rpc("pc_custody_get", { _id: cA.data })).data;
  const sub = await padm.c.rpc("pc_custody_action", {
    _id: cA.data,
    _action: "submit",
    _rev: cg.rev,
    _reason: null,
    _exception: null,
  });
  cg = (await padm.c.rpc("pc_custody_get", { _id: cA.data })).data;
  const apv = await padm.c.rpc("pc_custody_action", {
    _id: cA.data,
    _action: "approve",
    _rev: cg.rev,
    _reason: null,
    _exception: null,
  });
  const cg2 = (await padm.c.rpc("pc_custody_get", { _id: cA.data })).data;
  check(
    "10 platform owner approves a custody he submitted himself",
    !cA.error && !sub.error && cg?.can?.decide === true && !apv.error && cg2?.status === "approved",
    [cA.error, sub.error, cg?.can, apv.error, cg2?.status],
  );
} catch (e) {
  bad++;
  console.error(e);
} finally {
  console.log(`\n${ok} passed, ${bad} failed`);
  await tr.deleteNotifications().catch((e) => console.log("notif cleanup", e.message));
  for (const u of tr.users) await admin.from("platform_admins").delete().eq("user_id", u);
  for (const o of orgs) {
    await admin.from("perm_log").delete().eq("org_id", o);
    await admin.from("perm_assignments").delete().eq("org_id", o);
    await tr.purgeOrg(o).catch((e) => console.log("purge", e.message));
  }
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  process.exit(bad ? 1 : 0);
}
