import {
  createFixture,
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
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
let f: Fixture | undefined;
try {
  f = await createFixture("internal-need");
  const roles = (await must(f.owner.client.rpc("perm_roles_list", { _org: f.org }))) as unknown[];
  await must(
    f.owner.client.rpc("perm_assign", {
      _org: f.org,
      _user: f.holder.id,
      _role: roles.find((r) => r.name === "مسؤول مشتريات").id,
      _assign: true,
      _school_ids: [f.school],
      _limit: null,
      _reason: "اختبار مصدر احتياج داخلي",
    }),
  );
  const need = (await must(
    f.owner.client.rpc("pc_need_save", {
      _org: f.org,
      _id: null,
      _d: {
        school_id: f.school,
        purpose: "احتياج داخلي للاختبار",
        lines: [{ description: "مواد", qty: 1, unit_price: 20 }],
      },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  const getNeed = async () => await must(f!.owner.client.rpc("pc_need_get", { _id: need }));
  let n = await getNeed();
  await must(
    f.owner.client.rpc("pc_need_action", {
      _id: need,
      _action: "approve",
      _rev: n.rev,
      _reason: null,
      _user: null,
    }),
  );
  n = await getNeed();
  await must(
    f.owner.client.rpc("pc_need_action", {
      _id: need,
      _action: "assign",
      _rev: n.rev,
      _reason: "إسناد اختبار لمسؤول المشتريات",
      _user: f.holder.id,
    }),
  );
  n = await getNeed();
  const expense = (await must(
    f.holder.client.rpc("pc_expense_save", {
      _org: f.org,
      _id: null,
      _d: {
        own_funds: true,
        school_id: f.school,
        purchase_date: new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10),
        description: "فاتورة مرتبطة باحتياج",
        supplier: "مورد اختبار",
        purchase_request_id: need,
        lines: [
          {
            description: "مواد",
            amount: 20,
            qty: 1,
            need_line_id: n.lines[0].id,
          },
        ],
      },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  const draft = await stageWafeqSourceJourney(
    f.owner.id,
    f.org,
    f.connection,
    "pc_expenses",
    expense,
  );
  check(
    "principal need approval never replaces invoice approval",
    draft.blockers.includes("expense_not_approved"),
  );
  check(
    "no draft supplier or financial document is executed",
    (await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100)).processed === 0,
  );
  await file(f, "expense", expense, f.holder);
  let e = await must(f.holder.client.rpc("pc_expense_get", { _id: expense }));
  await must(
    f.holder.client.rpc("pc_expense_action", {
      _id: expense,
      _action: "submit",
      _rev: e.rev,
      _reason: null,
    }),
  );
  e = await must(f.owner.client.rpc("pc_expense_get", { _id: expense }));
  await must(
    f.owner.client.rpc("pc_expense_action", {
      _id: expense,
      _action: "approve",
      _rev: e.rev,
      _reason: null,
    }),
  );
  const staged = await stageWafeqSourceJourney(
    f.owner.id,
    f.org,
    f.connection,
    "pc_expenses",
    expense,
  );
  check(
    "independently approved invoice can be staged after a draft preview",
    staged.blockers.length === 0,
  );
  for (let i = 0; i < 6; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  const docs = await must(
    admin
      .from("wf_alt_documents")
      .select("resource,document_id,document")
      .eq("connection_id", f.connection),
  );
  check(
    "internal need creates a supplier bill, never a fictional purchase order",
    docs.filter((d) => d.resource === "bills").length === 1 &&
      !docs.some((d) => d.resource === "purchase-orders"),
  );
  check(
    "own-funds need invoice remains unpaid with the real supplier ID",
    !docs.some((d) => d.resource === "payments") &&
      docs.find((d) => d.resource === "bills")!.document.contact ===
        docs.find((d) => d.resource === "contacts")!.document_id,
  );
  writeFileSync(
    dir + "/needs.json",
    JSON.stringify({ checks, passed: checks.length, org: f.org }, null, 2),
  );
  console.log("NEED_SOURCE " + checks.length + "/" + checks.length);
} finally {
  if (f) await cleanup(f);
}
