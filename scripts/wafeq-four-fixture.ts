import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
export const dir = "/tmp/wafeq-four";
mkdirSync(dir, { recursive: true });
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
export const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
export async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
}
export type Actor = { id: string; client: SupabaseClient };
export type Fixture = {
  org: string;
  school: string;
  connection: string;
  owner: Actor;
  holder: Actor;
  approver: Actor;
  accountant: Actor;
  run: TestRun;
  actors: Actor[];
};
export async function user(run: TestRun): Promise<Actor> {
  const pw = "Wf-" + crypto.randomUUID(),
    u = await must(
      admin.auth.admin.createUser({
        email: "wf-four-" + crypto.randomUUID() + "@rikaz.test",
        password: pw,
        email_confirm: true,
      }),
    );
  if (!u.user) throw new Error("user");
  run.addUser(u.user.id);
  const client = createClient(url!, process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { persistSession: false },
  });
  await must(client.auth.signInWithPassword({ email: u.user.email!, password: pw }));
  return { id: u.user.id, client };
}
export async function createFixture(label: string): Promise<Fixture> {
  const run = new TestRun(admin, label),
    owner = await user(run),
    holder = await user(run),
    approver = await user(run),
    accountant = await user(run);
  const org = (await must(
    owner.client.rpc("create_organization", {
      _org_name: "اختبار بوابات وافق الأربعة " + label,
      _school_name: "مدرسة اختبار وافق",
    }),
  )) as string;
  const school = (await must(admin.from("schools").select("id").eq("org_id", org).single())).id;
  run.addSchool(school);
  await must(
    admin.from("memberships").insert(
      [holder, approver, accountant].map((u) => ({
        org_id: org,
        school_id: school,
        user_id: u.id,
        role: "teacher",
      })),
    ),
  );
  const roles = (await must(owner.client.rpc("perm_roles_list", { _org: org }))) as unknown[];
  for (const [u, name] of [
    [holder, "مسؤول مشتريات"],
    [approver, "معتمد مالي"],
    [accountant, "منفذ صرف"],
    [accountant, "محاسب"],
  ] as const) {
    const role = roles.find((r) => r.name === name);
    if (!role) throw new Error("role:" + name);
    await must(
      owner.client.rpc("perm_assign", {
        _org: org,
        _user: u.id,
        _role: role.id,
        _assign: true,
        _school_ids: [school],
        _limit: null,
        _reason: "اختبار معزول",
      }),
    );
  }
  const connection = (await must(
    admin.rpc("_wf_connection_save", {
      _actor: owner.id,
      _org: org,
      _id: null,
      _p: {
        name: "مزود مستديم اصطناعي",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic_four",
    }),
  )) as string;
  await must(
    admin.rpc("_wf_record_test", {
      _actor: owner.id,
      _connection: connection,
      _revision: 1,
      _ok: true,
      _state: "connected",
      _error: null,
      _organization: { id: "synthetic-" + org, name: "Synthetic four" },
    }),
  );
  await must(
    admin.from("wf_school_links").insert({
      school_id: school,
      connection_id: connection,
      approved: true,
      created_by: owner.id,
      effective_from: "2026-01-01",
    }),
  );
  const approval = await must(
    admin.rpc("_wf_read_approve", {
      _actor: owner.id,
      _org: org,
      _connection: connection,
      _revision: 1,
      _organization: "synthetic-" + org,
      _resources: ["accounts", "taxRates"],
      _expires_at: new Date(Date.now() + 3600000).toISOString(),
      _origin: "https://rikaz.test",
    }),
  );
  await must(
    admin.rpc("_wf_reference_page", {
      _actor: owner.id,
      _connection: connection,
      _revision: 1,
      _organization: "synthetic-" + org,
      _approval_id: approval.id,
      _approval_resource: "accounts",
      _resource: "accounts",
      _rows: [1, 2].map((n) => ({
        id: "synthetic-accounts-" + n,
        name: "Synthetic account " + n,
        classification: n === 1 ? "EXPENSE" : "ASSET",
        organization_id: "synthetic-" + org,
        is_payment_enabled: true,
      })),
      _checkpoint: new Date().toISOString(),
    }),
  );
  await must(
    admin.rpc("_wf_reference_page", {
      _actor: owner.id,
      _connection: connection,
      _revision: 1,
      _organization: "synthetic-" + org,
      _approval_id: approval.id,
      _approval_resource: "taxRates",
      _resource: "tax_rates",
      _rows: [
        {
          id: "synthetic-tax-rates-1",
          name: "Synthetic purchases VAT",
          rate: 15,
          tax_type: "PURCHASES",
          organization_id: "synthetic-" + org,
        },
      ],
      _checkpoint: new Date().toISOString(),
    }),
  );
  const policies = {
    D01: { organization_model: "multiple" },
    D02: { customer_type: "student" },
    D04: { currency: "SAR", intercompany_approved: true },
    D05: { tax_amount_type: "TAX_EXCLUSIVE" },
    D11: { correction_mode: "debit_note" },
    D12: {
      custody_mode: "employee_advance",
      debit_account: "synthetic-accounts-1",
      credit_account: "synthetic-accounts-2",
      settlement_debit_account: "synthetic-accounts-2",
      settlement_credit_account: "synthetic-accounts-1",
    },
    D13: { document_type: "bill" },
    D16: { approval_rule: "approved_source_only" },
    D17: {
      bill_prefix: "FOUR-BILL",
      debit_note_prefix: "FOUR-DEBIT",
      purchase_order_prefix: "FOUR-ORDER",
    },
    D18: { period_open: true },
    D21: { recognition_mode: "approved_obligation" },
    D23: { reimbursement_policy: "liability_pending_payment" },
  };
  try {
    await must(
      admin.from("wf_mappings").insert([
        ...Object.entries(policies).map(([key, value]) => ({
          category: "policy",
          key,
          value,
          approved: true,
          connection_id: connection,
          created_by: owner.id,
          effective_from: "2026-01-01",
        })),
        ...["default", "expense"].map((key) => ({
          category: "expense",
          key,
          value: {
            account_id: "synthetic-accounts-1",
            tax_rate_id: "synthetic-tax-rates-1",
          },
          approved: true,
          connection_id: connection,
          created_by: owner.id,
          effective_from: "2026-01-01",
        })),
        {
          category: "payment",
          key: "expense",
          value: { account_id: "synthetic-accounts-2" },
          approved: true,
          connection_id: connection,
          created_by: owner.id,
          effective_from: "2026-01-01",
        },
      ]),
    );
    return {
      run,
      org,
      school,
      connection,
      owner,
      holder,
      approver,
      accountant,
      actors: [owner, holder, approver, accountant],
    };
  } catch (error) {
    await cleanup({
      run,
      org,
      school,
      connection,
      owner,
      holder,
      approver,
      accountant,
      actors: [owner, holder, approver, accountant],
    });
    throw error;
  }
}
export const today = "2026-12-13";
export const later = "2027-01-13";
export const key = () => crypto.randomUUID();
export async function get(
  f: Fixture,
  entity: "custody" | "expense" | "request" | "disb",
  id: string,
  actor: Actor = f.owner,
): Promise<unknown> {
  return must(actor.client.rpc(("pc_" + entity + "_get") as never, { _id: id } as never));
}
export async function action(
  f: Fixture,
  entity: "custody" | "expense" | "request",
  id: string,
  name: string,
  actor: Actor,
) {
  const r = await get(f, entity, id, actor);
  return must(
    actor.client.rpc(
      ("pc_" + entity + "_action") as never,
      { _id: id, _action: name, _rev: r.rev, _reason: null } as never,
    ),
  );
}
export async function file(f: Fixture, entity: string, id: string, actor: Actor) {
  const rows = (await must(
    actor.client.rpc("create_pc_file", {
      _entity: entity,
      _id: id,
      _name: "دليل-اختبار.pdf",
      _mime: "application/pdf",
      _size: 10,
    }),
  )) as unknown[];
  return rows[0].id as string;
}
export async function custody(f: Fixture, amount: number) {
  const id = (await must(
    f.accountant.client.rpc("pc_custody_save", {
      _org: f.org,
      _id: null,
      _school: f.school,
      _school_ids: null,
      _holder: f.holder.id,
      _purpose: "عهدة اختبار فعلية",
      _amount: amount,
      _due: later,
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  await action(f, "custody", id, "submit", f.accountant);
  await action(f, "custody", id, "approve", f.approver);
  const g = await get(f, "custody", id, f.accountant),
    proof = await file(f, "custody", id, f.accountant);
  const move = (await must(
    f.accountant.client.rpc("pc_disburse", {
      _id: id,
      _rev: g.rev,
      _method: "cash",
      _external_ref: null,
      _file: proof,
      _doc_date: today,
      _note: null,
      _key: key(),
    }),
  )) as string;
  await must(f.holder.client.rpc("pc_ack", { _move: move }));
  return { id, move };
}
export async function purchase(f: Fixture, custodyId: string, amount: number) {
  const id = (await must(
    f.holder.client.rpc("pc_request_save", {
      _org: f.org,
      _id: null,
      _d: {
        kind: "purchase",
        custody_id: custodyId,
        school_id: f.school,
        amount,
        purpose: "شراء فعلي للاختبار",
        supplier: "مورد اختبار وافق",
      },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  await action(f, "request", id, "submit", f.holder);
  await action(f, "request", id, "approve", f.approver);
  return id;
}
export async function expense(
  f: Fixture,
  custodyId: string | null,
  amount: number,
  extra: unknown = {},
) {
  const id = (await must(
    f.holder.client.rpc("pc_expense_save", {
      _org: f.org,
      _id: null,
      _d: {
        custody_id: custodyId,
        school_id: f.school,
        benefit_school_id: f.school,
        own_funds: !custodyId,
        purchase_date: today,
        description: "شراء اختباري فعلي",
        supplier: "مورد اختبار وافق",
        tax_invoice: false,
        lines: [{ description: "مواد", amount, taxable: false }],
        ...extra,
      },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  await action(f, "expense", id, "submit", f.holder);
  await action(f, "expense", id, "approve", f.approver);
  return id;
}
export async function cleanup(f: Fixture) {
  for (const c of await must(admin.from("wf_connections").select("id").eq("org_id", f.org)))
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: f.owner.id,
        _connection: c.id,
      }),
    );
  await f.run.deleteNotifications();
  await f.run.purgeOrg(f.org);
  for (const actor of f.actors) {
    const r = await admin.auth.admin.deleteUser(actor.id);
    if (r.error) await must(admin.auth.admin.updateUserById(actor.id, { ban_duration: "87600h" }));
  }
}
export function saveFixture(f: Fixture, extra: unknown = {}) {
  writeFileSync(
    dir + "/fixture.json",
    JSON.stringify({
      org: f.org,
      school: f.school,
      connection: f.connection,
      owner: f.owner.id,
      users: f.actors.map((a) => a.id),
      ...extra,
    }),
  );
}
export function readFixture() {
  return JSON.parse(readFileSync(dir + "/fixture.json", "utf8"));
}
