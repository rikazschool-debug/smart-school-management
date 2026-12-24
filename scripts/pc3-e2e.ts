import "./lib/user-pool.ts";
// Suppliers, custody type/supplier/edit/top-up, purchase supplier snapshot, multi-line payment requests (طلبات الصرف).
// Run: NODE_PATH=node_modules bun scripts/pc3-e2e.ts   (test DB only)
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
const tr = new TestRun(admin, "pc3-e2e");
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
  const email = `pc3-${tag}-${run}@rikaz.test`;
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
const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const later = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
const k = () => crypto.randomUUID();
try {
  const owner = await user("owner"),
    off = await user("officer"),
    apr = await user("approver"),
    dis = await user("disburser"),
    acc = await user("accountant"),
    emp = await user("employee");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة موردين",
    _school_name: "فرع أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  await admin.from("memberships").insert(
    [off, apr, dis, acc, emp].map((u) => ({
      user_id: u.id,
      org_id: org,
      school_id: A,
      role: "teacher",
    })),
  );
  const nm = async (id: string) =>
    (await admin.rpc("_pc_name", { _uid: id })).data ??
    (await admin.from("profiles").select("full_name").eq("id", id).single()).data?.full_name;
  const NAME = {
    dis: await nm(dis.id),
    owner: await nm(owner.id),
    acc: await nm(acc.id),
  };
  console.log("names", JSON.stringify(NAME));
  const roles = (await owner.c.rpc("perm_roles_list", { _org: org })).data as unknown[];
  const R = (n: string) => roles.find((r) => r.name === n).id;
  const asg = (u: string, r: string, schools: string[] | null) =>
    owner.c.rpc("perm_assign", {
      _org: org,
      _user: u,
      _role: r,
      _assign: true,
      _school_ids: schools,
      _limit: null,
      _reason: "اختبار",
    });
  await asg(off.id, R("مسؤول مشتريات"), null);
  await asg(apr.id, R("معتمد مالي"), [A]);
  await asg(dis.id, R("منفذ صرف"), [A]);
  await asg(acc.id, R("محاسب"), null);

  // suppliers
  const s1 = await owner.c.rpc("pc_supplier_save", {
    _org: org,
    _id: null,
    _d: {
      name: "مؤسسة النور",
      vat_no: "300123456700003",
      activity: "قرطاسية",
      phone1: "0551234567",
      phone2: "0112223333",
    },
    _rev: 0,
  });
  const sOff = await off.c.rpc("pc_supplier_save", {
    _org: org,
    _id: null,
    _d: { name: "غير مصرح" },
    _rev: 0,
  });
  const sDup = await owner.c.rpc("pc_supplier_save", {
    _org: org,
    _id: null,
    _d: { name: "مؤسسة النور" },
    _rev: 0,
  });
  const S1 = s1.data?.id;
  check(
    "S1 owner adds supplier (code auto, phone keeps leading zero); officer refused; duplicate name refused",
    !s1.error &&
      s1.data.phone1 === "0551234567" &&
      /^SP-/.test(s1.data.code) &&
      !!sOff.error &&
      !!sDup.error,
    [s1.error, s1.data, sOff.error, sDup.error],
  );
  const rows = [
    {
      code: "007",
      name: "مورد مستورد",
      vat_no: "300000000000003",
      phone1: "0501112222",
    },
    { name: "مؤسسة النور" },
    { name: "مورد ب", phone1: "abc" },
  ];
  const dry = await owner.c.rpc("pc_supplier_import", {
    _org: org,
    _rows: rows,
    _dry: true,
  });
  const bad1 = await owner.c.rpc("pc_supplier_import", {
    _org: org,
    _rows: rows,
    _dry: false,
  });
  const good = await owner.c.rpc("pc_supplier_import", {
    _org: org,
    _rows: [rows[0]],
    _dry: false,
  });
  const list = (await off.c.rpc("pc_supplier_list", { _org: org, _q: null, _all: true }))
    .data as unknown[];
  const imp = list?.find((x) => x.code === "007");
  check(
    "S2 import preview flags duplicate + invalid rows; apply refused until fixed; valid row imported with code 007 and phone 0501112222",
    dry.data?.valid === 1 &&
      dry.data.rows[1].error &&
      dry.data.rows[2].error &&
      !!bad1.error &&
      !good.error &&
      imp?.phone1 === "0501112222",
    [dry.data, bad1.error, good.error, imp],
  );

  // custody 1000 + type + supplier
  const cOff = await off.c.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: off.id,
    _purpose: "محاولة غير مصرح بها",
    _amount: 1000,
    _due: later,
    _rev: 0,
    _key: k(),
  });
  const cAcc = await acc.c.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: off.id,
    _purpose: "عهدة يضيفها المحاسب",
    _amount: 50,
    _due: later,
    _rev: 0,
    _key: k(),
  });
  check(
    "C0 procurement officer cannot add a custody; accountant and disbursing officer can",
    !!cOff.error && !cAcc.error,
    [cOff.error, cAcc.error],
  );
  const c1 = await dis.c.rpc("pc_custody_save", {
    _org: org,
    _id: null,
    _school: A,
    _school_ids: null,
    _holder: off.id,
    _purpose: "عهدة قرطاسية",
    _amount: 1000,
    _due: later,
    _rev: 0,
    _key: k(),
  });
  const C1 = c1.data as string;
  const h0 = await off.c.rpc("pc_custody_history", { _id: C1 });
  if (h0.error) console.log("HIST", JSON.stringify(h0.error));
  let h = h0.data;
  const u1 = await dis.c.rpc("pc_custody_update", {
    _id: C1,
    _d: { custody_type: "sustainable", supplier_id: S1 },
    _rev: h.rev,
  });
  const badType = await off.c.rpc("pc_custody_update", {
    _id: C1,
    _d: { custody_type: "x" },
    _rev: h.rev + 1,
  });
  h = (await off.c.rpc("pc_custody_history", { _id: C1 })).data;
  check(
    "C1 custody type «مستدامة» + supplier set; VAT auto-filled from supplier; invalid type refused",
    !u1.error &&
      h.custody_type === "sustainable" &&
      h.supplier_vat === "300123456700003" &&
      !!badType.error,
    [u1.error, h, badType.error],
  );
  let g = (await off.c.rpc("pc_custody_get", { _id: C1 })).data;
  await dis.c.rpc("pc_custody_action", {
    _id: C1,
    _action: "submit",
    _rev: g.rev,
    _reason: null,
    _exception: null,
  });
  g = (await apr.c.rpc("pc_custody_get", { _id: C1 })).data;
  const ap = await apr.c.rpc("pc_custody_action", {
    _id: C1,
    _action: "approve",
    _rev: g.rev,
    _reason: null,
    _exception: null,
  });
  const f = await dis.c.rpc("create_pc_file", {
    _entity: "custody",
    _id: C1,
    _name: "إيصال.pdf",
    _mime: "application/pdf",
    _size: 1000,
  });
  g = (await dis.c.rpc("pc_custody_get", { _id: C1 })).data;
  const ds = await dis.c.rpc("pc_disburse", {
    _id: C1,
    _rev: g.rev,
    _method: "cash",
    _external_ref: null,
    _file: (f.data as unknown[])?.[0]?.id,
    _doc_date: today,
    _note: null,
    _key: k(),
  });
  const tk = k();
  const t1 = await dis.c.rpc("pc_custody_topup", {
    _id: C1,
    _amount: 500,
    _note: "تعزيز تجريبي",
    _key: tk,
  });
  const t2 = await dis.c.rpc("pc_custody_topup", {
    _id: C1,
    _amount: 500,
    _note: "تعزيز تجريبي",
    _key: tk,
  });
  const tHolder = await off.c.rpc("pc_custody_topup", {
    _id: C1,
    _amount: 50,
    _note: null,
    _key: k(),
  });
  const tEmp = await emp.c.rpc("pc_custody_topup", {
    _id: C1,
    _amount: 50,
    _note: null,
    _key: k(),
  });
  h = (await off.c.rpc("pc_custody_history", { _id: C1 })).data;
  const tops = h.moves.filter((m) => m.kind === "topup");
  check(
    "C2 1000 disbursed + 500 top-up = 1500; double submit is one movement; holder/employee refused",
    !ap.error &&
      !ds.error &&
      !t1.error &&
      t2.data?.repeat === true &&
      Number(h.balance) === 1500 &&
      tops.length === 1 &&
      Number(tops[0].before) === 1000 &&
      Number(tops[0].after) === 1500 &&
      tops[0].actor === NAME.dis &&
      !!tHolder.error &&
      !!tEmp.error,
    [ap.error, ds.error, t1.error, t2.data, h.balance, tops, tHolder.error, tEmp.error],
  );
  const e1 = await owner.c.rpc("pc_custody_update", {
    _id: C1,
    _d: { purpose: "عهدة قرطاسية معدّلة", custody_type: "exceptional" },
    _rev: h.rev,
  });
  h = (await off.c.rpc("pc_custody_history", { _id: C1 })).data;
  const ed = h.edits.filter((x) => x.action === "edit").at(-1);
  check(
    "C3 owner edits open custody; history keeps field before/after with actor",
    !e1.error &&
      ed?.before?.purpose === "عهدة قرطاسية" &&
      ed?.after?.purpose === "عهدة قرطاسية معدّلة" &&
      ed?.before?.custody_type === "sustainable" &&
      ed?.actor === NAME.owner,
    [e1.error, ed],
  );

  // purchase with supplier
  const ek = k();
  const exd = {
    custody_id: C1,
    description: "أوراق",
    supplier: "مؤسسة النور",
    supplier_id: S1,
    tax_invoice: true,
    invoice_no: "INV-77",
    purchase_date: today,
    lines: [{ description: "ورق", amount: 115 }],
  };
  const x1 = await off.c.rpc("pc_expense_save", {
    _org: org,
    _id: null,
    _d: exd,
    _rev: 0,
    _key: ek,
  });
  const x2 = await off.c.rpc("pc_expense_save", {
    _org: org,
    _id: null,
    _d: exd,
    _rev: 0,
    _key: ek,
  });
  const rowsE =
    (
      await admin
        .from("pc_expenses")
        .select("id,supplier,supplier_vat,supplier_code")
        .eq("org_id", org)
    ).data ?? [];
  const lst = (
    await owner.c.rpc("pc_expense_list", {
      _org: org,
      _status: null,
      _q: null,
      _school: null,
      _custody: null,
      _category: null,
      _from: null,
      _to: null,
      _limit: 50,
      _offset: 0,
    })
  ).data;
  const lstRows: unknown[] = Array.isArray(lst) ? lst : (lst?.rows ?? []);
  check(
    "P1 purchase saved once (retry same key) with supplier VAT snapshot; appears once in the invoice list",
    !x1.error &&
      x1.data === x2.data &&
      rowsE.length === 1 &&
      rowsE[0].supplier_vat === "300123456700003" &&
      lstRows.filter((r) => r.invoice_no === "INV-77" || r.id === x1.data).length === 1,
    [x1.error, rowsE, lstRows.length],
  );
  const del = await owner.c.rpc("pc_supplier_delete", { _id: S1 });
  const off1 = await owner.c.rpc("pc_supplier_set_active", {
    _id: S1,
    _active: false,
  });
  const actList = (await off.c.rpc("pc_supplier_list", { _org: org, _q: null, _all: false }))
    .data as unknown[];
  check(
    "S3 linked supplier cannot be deleted, can be stopped; stopped supplier leaves the pick list; links kept",
    !!del.error &&
      !off1.error &&
      !actList.some((x) => x.id === S1) &&
      (
        await admin
          .from("pc_expenses")
          .select("supplier_id")
          .eq("id", x1.data as string)
          .single()
      ).data?.supplier_id === S1,
    [del.error, off1.error],
  );

  // payment request: accountant alone
  const dk = k();
  const dd = {
    kind: "invoice",
    target: "branch",
    school_id: A,
    lines: [
      {
        payee: "300123456700003",
        ref_no: "F-1",
        amount: 100,
        description: "بند أول",
        due_date: later,
      },
      {
        payee: "SA0380000000608010167519",
        ref_no: "SA4420000001234567891234",
        amount: 200,
        description: "بند ثانٍ",
      },
      {
        kind: "quote",
        payee: "مورد",
        ref_no: "F-3",
        amount: 300,
        description: "بند ثالث",
      },
    ],
  };
  const r1 = await emp.c.rpc("pc_disb_save", { _org: org, _d: dd, _key: dk });
  const r1b = await emp.c.rpc("pc_disb_save", { _org: org, _d: dd, _key: dk });
  const D1 = r1.data as string;
  const accList = (
    await acc.c.rpc("pc_disb_list", {
      _org: org,
      _mine: false,
      _status: "running",
    })
  ).data as unknown[];
  const ownList = (
    await owner.c.rpc("pc_disb_list", {
      _org: org,
      _mine: false,
      _status: "running",
    })
  ).data as unknown[];
  const empList = (await emp.c.rpc("pc_disb_list", { _org: org, _mine: false, _status: null }))
    .data as unknown[];
  let d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  check(
    "D1 employee submits 3 lines (600, «جارية»), retry is one request; same ref visible to accountant and owner; employee cannot review",
    !r1.error &&
      r1b.data === D1 &&
      d.status === "running" &&
      Number(d.requested_total) === 600 &&
      accList.some((x) => x.ref === d.ref) &&
      ownList.some((x) => x.ref === d.ref) &&
      !empList.length &&
      d.lines[1].ref_no === "SA4420000001234567891234",
    [r1.error, d, accList?.length, ownList?.length],
  );
  const empApprove = await emp.c.rpc("pc_disb_line_action", {
    _line: d.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: d.rev,
  });
  await acc.c.rpc("pc_disb_line_action", {
    _line: d.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: d.rev,
  });
  d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  await acc.c.rpc("pc_disb_line_action", {
    _line: d.lines[1].id,
    _action: "approve",
    _d: {},
    _rev: d.rev,
  });
  d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  const edt = await acc.c.rpc("pc_disb_line_action", {
    _line: d.lines[1].id,
    _action: "edit",
    _d: { amount: 250 },
    _rev: d.rev,
  });
  d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  const backToReview = d.lines[1].status === "pending";
  await acc.c.rpc("pc_disb_line_action", {
    _line: d.lines[1].id,
    _action: "approve",
    _d: {},
    _rev: d.rev,
  });
  d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  await acc.c.rpc("pc_disb_line_action", {
    _line: d.lines[2].id,
    _action: "delete",
    _d: { reason: "مكرر" },
    _rev: d.rev,
  });
  d = (await acc.c.rpc("pc_disb_get", { _id: D1 })).data;
  const PAY = "2026-12-20";
  const accFin = await acc.c.rpc("pc_disb_finalize", {
    _id: D1,
    _rev: d.rev,
    _pay_date: PAY,
  });
  const noDate = await owner.c.rpc("pc_disb_finalize", {
    _id: D1,
    _rev: d.rev,
    _pay_date: null as unknown as string,
  });
  const fin = await owner.c.rpc("pc_disb_finalize", {
    _id: D1,
    _rev: d.rev,
    _pay_date: PAY,
  });
  const fin2 = await owner.c.rpc("pc_disb_finalize", {
    _id: D1,
    _rev: d.rev + 1,
    _pay_date: PAY,
  });
  const seen = (await emp.c.rpc("pc_disb_get", { _id: D1 })).data;
  const acts = seen.log.map((x) => x.action);
  const delLog = seen.log.find((x) => x.action === "line_delete");
  check(
    "D2 edited approved line returns to review; accountant cannot approve, system manager approves only with a payment date (350); second approval refused",
    !empApprove.error === false &&
      !edt.error &&
      backToReview &&
      !!accFin.error &&
      !!noDate.error &&
      /تاريخ الصرف/.test(noDate.error!.message) &&
      !fin.error &&
      Number(fin.data.total) === 350 &&
      !!fin2.error &&
      /مسبقًا/.test(fin2.error!.message),
    [empApprove.error, edt.error, fin.error, fin2.error],
  );
  check(
    "D3 employee sees «معتمد», approved 350 and approver name; every action logged incl. deleted line details; payment not recorded by approval",
    seen.status === "approved" &&
      Number(seen.approved_total) === 350 &&
      seen.approved_by === NAME.owner &&
      seen.pay_date === PAY &&
      seen.paid_at === null &&
      ["submit", "line_approve", "line_edit", "line_delete", "approve"].every((a) =>
        acts.includes(a),
      ) &&
      Number(delLog?.before?.amount) === 300 &&
      delLog?.before?.kind === "quote" &&
      delLog?.actor === NAME.acc,
    [seen.status, seen.approved_total, acts, delLog],
  );
  // per-line type (user decision Dec 5 2026): each line has its own type; a line without one is refused
  check(
    "D2b each line keeps its own type; kinds listed on the request",
    seen.lines.map((l) => l.kind).join(",") === "invoice,invoice,quote" &&
      seen.kinds.includes("invoice"),
    seen.lines.map((l) => l.kind),
  );
  const noKind = await emp.c.rpc("pc_disb_save", {
    _org: org,
    _d: {
      target: "owner",
      lines: [{ payee: "x", ref_no: "y", amount: 5, description: "بلا نوع" }],
    },
    _key: k(),
  });
  check(
    "D2c a line without a type is refused",
    !!noKind.error && /نوع البند/.test(noKind.error!.message),
    noKind.error,
  );
  // stage 2: the accountant commissions (prints the summary); the approver and the employee cannot
  const ownCom = await owner.c.rpc("pc_disb_commission", {
    _id: D1,
    _rev: seen.rev,
  });
  const empCom = await emp.c.rpc("pc_disb_commission", {
    _id: D1,
    _rev: seen.rev,
  });
  const com = await acc.c.rpc("pc_disb_commission", {
    _id: D1,
    _rev: seen.rev,
  });
  const com2 = await acc.c.rpc("pc_disb_commission", {
    _id: D1,
    _rev: seen.rev + 1,
  });
  const cd = (await emp.c.rpc("pc_disb_get", { _id: D1 })).data;
  check(
    "D2d accountant commissions once after approval; approver and employee refused; logged with the payment date",
    !!ownCom.error &&
      !!empCom.error &&
      !com.error &&
      !!com2.error &&
      cd.commissioned_by === NAME.acc &&
      cd.log.some((x) => x.action === "commission" && x.after?.pay_date === PAY),
    [ownCom.error, empCom.error, com.error, com2.error, cd.commissioned_by],
  );
  // line marks (user decision Dec 2 2026): approved / not approved per line; unreviewed or not-approved lines never block the final approval
  const m1 = await emp.c.rpc("pc_disb_save", {
    _org: org,
    _d: {
      ...dd,
      lines: dd.lines.map((l) => ({ ...l, ref_no: l.ref_no + "-M" })),
    },
    _key: k(),
  });
  const mg = async () => (await acc.c.rpc("pc_disb_get", { _id: m1.data })).data;
  let m = await mg();
  const none = await owner.c.rpc("pc_disb_finalize", {
    _id: m1.data,
    _rev: m.rev,
    _pay_date: PAY,
  });
  await acc.c.rpc("pc_disb_line_action", {
    _line: m.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: m.rev,
  });
  m = await mg();
  const rj = await acc.c.rpc("pc_disb_line_action", {
    _line: m.lines[1].id,
    _action: "reject",
    _d: {},
    _rev: m.rev,
  });
  m = await mg();
  const rj2 = await acc.c.rpc("pc_disb_line_action", {
    _line: m.lines[1].id,
    _action: "reject",
    _d: {},
    _rev: m.rev,
  });
  const marks = m.lines.map((l) => l.status).join(",");
  const tog = await acc.c.rpc("pc_disb_line_action", {
    _line: m.lines[1].id,
    _action: "approve",
    _d: {},
    _rev: m.rev,
  });
  m = await mg();
  const tog2 = await acc.c.rpc("pc_disb_line_action", {
    _line: m.lines[1].id,
    _action: "reject",
    _d: {},
    _rev: m.rev,
  });
  m = await mg();
  const mfin = await owner.c.rpc("pc_disb_finalize", {
    _id: m1.data,
    _rev: m.rev,
    _pay_date: PAY,
  });
  m = await mg();
  check(
    "D3b line marks: approved / not approved / unreviewed (toggle both ways); final approval is not blocked and totals approved lines only (100); no approved line = refused",
    !m1.error &&
      !!none.error &&
      !rj.error &&
      !!rj2.error &&
      marks === "approved,rejected,pending" &&
      !tog.error &&
      !tog2.error &&
      !mfin.error &&
      Number(mfin.data?.total) === 100 &&
      m.status === "approved" &&
      Number(m.approved_total) === 100 &&
      !!m.approved_at &&
      m.lines.map((l) => l.status).join(",") === "approved,rejected,pending" &&
      m.log.some((x) => x.action === "line_reject"),
    [
      m1.error,
      none.error,
      rj.error,
      rj2.error,
      marks,
      tog.error,
      tog2.error,
      mfin.error,
      m.status,
      m.approved_total,
    ],
  );
  // second request: owner alone
  const r2 = await emp.c.rpc("pc_disb_save", {
    _org: org,
    _d: {
      kind: "gov",
      target: "owner",
      lines: [
        {
          payee: "البلدية",
          ref_no: "SADAD-1",
          amount: 75,
          description: "رسوم",
        },
      ],
    },
    _key: k(),
  });
  let d2 = (await owner.c.rpc("pc_disb_get", { _id: r2.data })).data;
  await owner.c.rpc("pc_disb_line_action", {
    _line: d2.lines[0].id,
    _action: "approve",
    _d: {},
    _rev: d2.rev,
  });
  d2 = (await owner.c.rpc("pc_disb_get", { _id: r2.data })).data;
  const fo = await owner.c.rpc("pc_disb_finalize", {
    _id: r2.data,
    _rev: d2.rev,
    _pay_date: PAY,
  });
  const aprOwnerTarget = (
    await apr.c.rpc("pc_disb_list", { _org: org, _mine: false, _status: null })
  ).data as unknown[];
  d2 = (await emp.c.rpc("pc_disb_get", { _id: r2.data })).data;
  check(
    "D4 system manager alone gives final approval on a separate request; branch approver does not see owner-target requests",
    !fo.error &&
      d2.status === "approved" &&
      d2.approved_by === NAME.owner &&
      !aprOwnerTarget.some((x) => x.id === r2.data),
    [fo.error, d2.status, d2.approved_by],
  );
  const pay = await dis.c.rpc("pc_disb_pay", { _id: D1, _note: "تحويل" });
  const pay2 = await dis.c.rpc("pc_disb_pay", { _id: D1, _note: "تحويل" });
  const ov = (await owner.c.rpc("pc_overview", { _org: org })).data;
  check(
    "D5 payment recorded separately once; overview from real records (balance 1500 before purchase approval, 1 top-up, 0 running)",
    !pay.error &&
      !!pay2.error &&
      Number(ov.custody_balance) === 1500 &&
      Number(ov.topups) === 500 &&
      Number(ov.disb_running) === 0,
    [pay.error, pay2.error, ov],
  );
} catch (e) {
  bad++;
  console.error(e);
} finally {
  console.log(`\n${ok} passed, ${bad} failed`);
  await tr.deleteNotifications().catch((e) => console.log("notif cleanup", e.message));
  for (const o of orgs) {
    await admin.from("perm_log").delete().eq("org_id", o);
    await admin.from("perm_assignments").delete().eq("org_id", o);
    await admin.from("org_section_log").delete().eq("org_id", o);
    await admin.from("org_sections").delete().eq("org_id", o);
    await tr.purgeOrg(o).catch((e) => console.log("purge", e.message));
  }
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  process.exit(bad ? 1 : 0);
}
