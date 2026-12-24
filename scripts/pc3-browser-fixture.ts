import "./lib/user-pool.ts";
// Isolated data (pc3b-) for the suppliers / custody top-up / payment-request browser journey.
// Run: NODE_PATH=node_modules bun scripts/pc3-browser-fixture.ts setup|teardown  (test DB only; always teardown after)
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
const FX = "/tmp/browser/pc3/fixture.json";
if (process.argv[2] === "teardown") {
  if (!existsSync(FX)) {
    console.log("no fixture");
    process.exit(0);
  }
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  const tr = new TestRun(admin, "pc3b");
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
  pw = "Pc3b-" + crypto.randomUUID();
const users: Record<string, { email: string; id: string; c: unknown }> = {};
const NAMES: Record<string, string> = {
  owner: "مدير النظام التجريبي",
  officer: "سعد المشتريات",
  approver: "نورة المعتمدة",
  disburser: "خالد الصرف",
  accountant: "منى المحاسبة",
  employee: "ريم الموظفة",
};
for (const tag of Object.keys(NAMES)) {
  const email = `pc3b-${tag}-${run}@rikaz.test`;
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
const { data: org, error } = await o.rpc("create_organization", {
  _org_name: "مؤسسة موردين تجريبية",
  _school_name: "الفرع الرئيسي",
});
if (error) throw error;
const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
mkdirSync("/tmp/browser/pc3", { recursive: true });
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
  ["officer", "approver", "disburser", "accountant", "employee"].map((t) => ({
    user_id: users[t]!.id,
    org_id: org,
    school_id: A,
    role: "teacher" as const,
  })),
);
const roles = (await o.rpc("perm_roles_list", { _org: org })).data as unknown[];
const R = (n: string) => roles.find((r) => r.name === n).id;
const asg = (u: string, r: string, s: string[] | null) =>
  o.rpc("perm_assign", {
    _org: org,
    _user: users[u]!.id,
    _role: R(r),
    _assign: true,
    _school_ids: s,
    _limit: null,
    _reason: "تجربة",
  });
await asg("officer", "مسؤول مشتريات", null);
await asg("approver", "معتمد مالي", [A]);
await asg("disburser", "منفذ صرف", [A]);
await asg("accountant", "محاسب", null);
const sup = (
  await o.rpc("pc_supplier_save", {
    _org: org,
    _id: null,
    _d: {
      name: "مؤسسة النور للقرطاسية",
      vat_no: "300123456700003",
      activity: "قرطاسية",
      phone1: "0551234567",
    },
    _rev: 0,
  })
).data;
const off = users.officer!.c,
  apr = users.approver!.c,
  dis = users.disburser!.c;
const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
  today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const cid = (
  await dis.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: users.officer!.id,
    _purpose: "عهدة قرطاسية تجريبية",
    _amount: 1000,
    _due: due,
    _rev: 0,
    _key: crypto.randomUUID(),
  })
).data;
const hist = async (cl: unknown) => (await cl.rpc("pc_custody_history", { _id: cid })).data;
await dis.rpc("pc_custody_update", {
  _id: cid,
  _d: { custody_type: "sustainable", supplier_id: sup.id },
  _rev: (await hist(off)).rev,
});
const rev = async (cl: unknown) => (await cl.rpc("pc_custody_get", { _id: cid })).data.rev;
await dis.rpc("pc_custody_action", {
  _id: cid,
  _action: "submit",
  _rev: await rev(dis),
  _reason: null,
  _exception: null,
});
await apr.rpc("pc_custody_action", {
  _id: cid,
  _action: "approve",
  _rev: await rev(apr),
  _reason: null,
  _exception: null,
});
const f = (
  await dis.rpc("create_pc_file", {
    _entity: "custody",
    _id: cid,
    _name: "سند-صرف.pdf",
    _mime: "application/pdf",
    _size: 100,
  })
).data[0].id;
const mv = (
  await dis.rpc("pc_disburse", {
    _id: cid,
    _rev: await rev(dis),
    _method: "transfer",
    _external_ref: "TRX-100",
    _file: f,
    _doc_date: today,
    _note: null,
    _key: crypto.randomUUID(),
  })
).data;
await off.rpc("pc_ack", { _move: mv });
// one saved purchase with the registry supplier (must appear once in «الفواتير المسجلة»)
const ex = await off.rpc("pc_expense_save", {
  _org: org,
  _id: null,
  _d: {
    custody_id: cid,
    purchase_date: today,
    description: "قرطاسية الفصل",
    supplier_id: sup.id,
    supplier: "مؤسسة النور للقرطاسية",
    invoice_no: "INV-P3B-1",
    invoice_date: today,
    tax_invoice: true,
    vat_inclusive: false,
    lines: [{ description: "أقلام", amount: 100, taxable: true }],
  },
  _rev: 0,
  _key: crypto.randomUUID(),
});
if (ex.error) throw ex.error;
// second request (owner target) for the system-manager-alone approval
const d2 = await users.employee!.c.rpc("pc_disb_save", {
  _org: org,
  _d: {
    kind: "gov",
    target: "owner",
    lines: [
      {
        payee: "البلدية",
        ref_no: "SADAD-77",
        amount: 75,
        description: "رسوم رخصة",
      },
    ],
  },
  _key: crypto.randomUUID(),
});
if (d2.error) throw d2.error;
mkdirSync("/tmp/browser/pc3", { recursive: true });
writeFileSync(
  FX,
  JSON.stringify(
    {
      org,
      school: A,
      custody: cid,
      supplier: sup.id,
      disb2: d2.data,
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
