import "./lib/user-pool.ts";
// Isolated data (pc4r-) for the custody role-split browser journey (accountant / procurement officer / approver).
// Run: NODE_PATH=node_modules bun scripts/pc4-roles-fixture.ts setup|teardown  (test DB only; always teardown after)
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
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
const FX = "/tmp/browser/pc4/fixture.json";
const must = (r: unknown) => {
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
if (process.argv[2] === "teardown") {
  if (!existsSync(FX)) {
    console.log("no fixture");
    process.exit(0);
  }
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  const tr = new TestRun(admin, "pc4r");
  for (const u of fx.userIds) tr.addUser(u);
  for (const s of fx.schools) tr.addSchool(s);
  await tr.deleteNotifications().catch(() => {});
  await admin.from("perm_log").delete().eq("org_id", fx.org);
  await admin.from("perm_assignments").delete().eq("org_id", fx.org);
  await tr.purgeOrg(fx.org);
  for (const u of fx.userIds) await admin.auth.admin.deleteUser(u);
  console.log("teardown done");
  process.exit(0);
}
const run = Date.now(),
  pw = "Pc4r-" + crypto.randomUUID();
const users: Record<string, { email: string; id: string; c: unknown }> = {};
const NAMES: Record<string, string> = {
  owner: "مدير النظام التجريبي",
  officer: "سعد المشتريات",
  accountant: "منى المحاسبة",
  approver: "نورة المعتمدة",
};
for (const tag of Object.keys(NAMES)) {
  const email = `pc4r-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: NAMES[tag] },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  users[tag] = { email, id: s.data.user!.id, c };
  await admin.from("profiles").update({ full_name: NAMES[tag] }).eq("id", s.data.user!.id);
}
const o = users.owner!.c;
const org = must(
  await o.rpc("create_organization", {
    _org_name: "مؤسسة عهد تجريبية",
    _school_name: "الفرع الرئيسي",
  }),
);
const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
mkdirSync("/tmp/browser/pc4", { recursive: true });
writeFileSync(
  FX,
  JSON.stringify({
    org,
    school: A,
    schools: [A],
    userIds: Object.values(users).map((u) => u.id),
  }),
);
await admin.from("memberships").insert(
  ["officer", "accountant", "approver"].map((t) => ({
    user_id: users[t]!.id,
    org_id: org,
    school_id: A,
    role: "teacher" as const,
  })),
);
const accRole = must(
  await o.rpc("perm_role_save", {
    _org: org,
    _id: null,
    _name: "محاسب العهد",
    _description: "صرف وتعزيز ومراجعة تسوية",
    _reason: "تجربة",
    _grants: ["view", "disburse", "review", "export"].map((a) => ({
      section: "procurement",
      action: a,
      scope: "org",
    })),
  }),
);
const roles = must(await o.rpc("perm_roles_list", { _org: org })) as unknown[];
const R = (n: string) => roles.find((r) => r.name === n).id;
const asg = async (u: string, r: string, s: string[] | null) =>
  must(
    await o.rpc("perm_assign", {
      _org: org,
      _user: users[u]!.id,
      _role: r,
      _assign: true,
      _school_ids: s,
      _limit: null,
      _reason: "تجربة",
    }),
  );
await asg("officer", R("مسؤول مشتريات"), null);
await asg("accountant", typeof accRole === "string" ? accRole : R("محاسب العهد"), null);
await asg("approver", R("معتمد مالي"), [A]);
const off = users.officer!.c,
  apr = users.approver!.c,
  acc = users.accountant!.c;
const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
  today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const rev = async (cl: unknown, id: string) =>
  must(await cl.rpc("pc_custody_get", { _id: id })).rev;
async function custody(purpose: string, amount: number) {
  const id = must(
    await acc.rpc("pc_custody_save", {
      _org: org,
      _id: null,
      _school: A,
      _school_ids: null,
      _holder: users.officer!.id,
      _purpose: purpose,
      _amount: amount,
      _due: due,
      _rev: 0,
      _key: crypto.randomUUID(),
    }),
  );
  must(
    await acc.rpc("pc_custody_action", {
      _id: id,
      _action: "submit",
      _rev: await rev(acc, id),
      _reason: null,
      _exception: null,
    }),
  );
  must(
    await apr.rpc("pc_custody_action", {
      _id: id,
      _action: "approve",
      _rev: await rev(apr, id),
      _reason: null,
      _exception: null,
    }),
  );
  return id;
}
// main journey custody: approved, waiting for the accountant to disburse 1,000 in the browser
const main = await custody("عهدة مشتريات الفصل الأول", 1000);
// carry-over case: disbursed 500, 200 approved spend → 300 left, carried by the approver into a second open custody
const c2 = await custody("عهدة صيانة خفيفة", 500),
  c3 = await custody("عهدة الفصل الثاني", 400);
for (const id of [c2, c3]) {
  const mv = must(
    await acc.rpc("pc_disburse", {
      _id: id,
      _rev: await rev(acc, id),
      _method: "cash",
      _external_ref: null,
      _file: null,
      _doc_date: today,
      _note: null,
      _key: crypto.randomUUID(),
    }),
  );
  must(await off.rpc("pc_ack", { _move: mv }));
}
const ex = must(
  await off.rpc("pc_expense_save", {
    _org: org,
    _id: null,
    _d: {
      custody_id: c2,
      purchase_date: today,
      description: "أدوات صيانة",
      supplier: "محل الأدوات",
      invoice_no: "INV-C2-1",
      invoice_date: today,
      tax_invoice: false,
      vat_inclusive: false,
      lines: [{ description: "أدوات", amount: 200, taxable: false }],
    },
    _rev: 0,
    _key: crypto.randomUUID(),
  }),
);
const exId = typeof ex === "string" ? ex : ex.id;
const erev = async (cl: unknown) =>
  (await admin.from("pc_expenses").select("rev").eq("id", exId).single()).data!.rev;
must(
  await off.rpc("pc_expense_action", {
    _id: exId,
    _action: "submit",
    _rev: await erev(off),
    _reason: null,
  }),
);
must(
  await apr.rpc("pc_expense_action", {
    _id: exId,
    _action: "approve",
    _rev: await erev(apr),
    _reason: null,
  }),
);
writeFileSync(
  FX,
  JSON.stringify(
    {
      org,
      school: A,
      custody: main,
      carryFrom: c2,
      carryTo: c3,
      schools: [A],
      userIds: Object.values(users).map((u) => u.id),
      pw,
      emails: Object.fromEntries(Object.entries(users).map(([k, u]) => [k, u.email])),
      names: NAMES,
    },
    null,
    1,
  ),
);
console.log("fixture ready", FX);
process.exit(0);
