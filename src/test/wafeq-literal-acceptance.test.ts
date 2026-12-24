// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { money, moneyText, type JsonRow } from "@/lib/wafeq/financial";
import { createIsolatedProvider } from "@/lib/wafeq/isolated-provider";
import { preflightStudentPayment } from "@/lib/wafeq/payment-proof";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "@/lib/wafeq/worker";
import { phase2Term } from "@/lib/wafeq-phase2";
import { WAFEQ_ORIGINAL_TERM } from "@/lib/wafeq-phase2-map";

const organization = "synthetic-literal-acceptance";
const key = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;

it("acceptance 08 places one synthetic student then keeps one source-priced DRAFT with its branch and term", async () => {
  const db = new PGlite();
  try {
    const owner = key("801"),
      school = key("802"),
      student = key("803"),
      section = key("804"),
      year = key("805");
    const migration = readFileSync(
      new URL(
        "../../supabase/migrations/20261111105332_33f57a07-b899-4e9a-be43-da408cc4e17f.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const start = migration.indexOf("create function public.student_place");
    const end = migration.indexOf("revoke all on function public.student_place", start);
    if (start < 0 || end < 0) throw new Error("student_place_source_missing");
    const studentPlace = migration.slice(start, end);
    await db.exec(`
      create schema auth;
      create function auth.uid() returns uuid language sql as $$select '${owner}'::uuid$$;
      create table public.schools(id uuid primary key,org_id uuid,is_active boolean);
      create table public.students(id uuid primary key,school_id uuid,user_id uuid);
      create table public.sections(id uuid primary key,school_id uuid,year_id uuid);
      create table public.enrollments(id uuid primary key default gen_random_uuid(),school_id uuid,student_id uuid,section_id uuid,year_id uuid,status text default 'active',start_date date,end_date date);
      create function public.school_org(uuid) returns uuid language sql as $$select '${school}'::uuid$$;
      create function public.school_today() returns date language sql as $$select date '2027-08-01'$$;
      create function public.can_place_students(uuid) returns boolean language sql as $$select auth.uid()='${owner}'::uuid$$;
      create function public._access_audit(uuid,uuid,text,uuid,uuid,uuid,jsonb,jsonb,text) returns void language plpgsql as $$begin null;end$$;
      insert into public.schools values('${school}','${school}',true);
      insert into public.students values('${student}','${school}',null);
      insert into public.sections values('${section}','${school}','${year}');
      ${studentPlace}
    `);
    const placed = await db.query<{ student_place: string }>("select public.student_place($1,$2)", [
      student,
      section,
    ]);
    const enrollment = placed.rows[0]?.student_place;
    expect(enrollment).toBeTruthy();
    expect(
      (
        await db.query<{ student_place: string }>("select public.student_place($1,$2)", [
          student,
          section,
        ])
      ).rows[0]?.student_place,
    ).toBe(enrollment);
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::integer count from public.enrollments where student_id=$1 and status='active'",
          [student],
        )
      ).rows[0]?.count,
    ).toBe(1);

    const termField = {
      id: WAFEQ_ORIGINAL_TERM.wafeq_custom_field_id,
      apply_to: ["SALES"],
      config: {
        field_type: "SELECT",
        metadata: { choices: WAFEQ_ORIGINAL_TERM.choices },
      },
    };
    const provider = createIsolatedProvider();
    const request: DispatchRequest = {
      kind: "invoice",
      method: "POST",
      organization,
      idempotencyKey: key("806"),
      payload: {
        status: "DRAFT",
        contact: "contact-000158",
        branch: "branch-DHB",
        currency: "SAR",
        invoice_date: "2027-08-01",
        invoice_due_date: "2027-08-01",
        invoice_number: "SYN-PLACE-000158",
        external_id: `synthetic:placement:${enrollment}`,
        tax_amount_type: "TAX_EXCLUSIVE",
        custom_fields: phase2Term(termField, 2, [1, 2, 3]),
        line_items: [
          {
            description: "رسوم ركاز الاصطناعية",
            quantity: 1,
            unit_amount: "1000.00",
            account: "revenue-account",
          },
        ],
      },
    };
    const first = await dispatchFinancial(provider, request);
    const replay = await dispatchFinancial(provider, request);
    expect(first.outcome).toBe("succeeded");
    expect(replay.result["documentId"]).toBe(first.result["documentId"]);
    expect(
      await provider.retrieve("invoice", String(first.result["documentId"]), organization),
    ).toMatchObject({
      status: "DRAFT",
      branch: "branch-DHB",
      external_id: `synthetic:placement:${enrollment}`,
      custom_fields: phase2Term(termField, 2, [1, 2, 3]),
      line_items: [expect.objectContaining({ unit_amount: "1000.00" })],
    });
  } finally {
    await db.close();
  }
}, 30000);

it("acceptance 11 completes an isolated partial payment and reads zero remaining without duplicate receipts", async () => {
  const invoice: JsonRow = {
    id: "invoice-250",
    _kind: "invoice",
    organization_id: organization,
    contact: "student-contact",
    status: "SENT",
    journal: "invoice-journal",
    currency: "SAR",
    amount: "250.00",
    balance: "250.00",
  };
  const provider = createIsolatedProvider([invoice]);
  const request = provider.request.bind(provider);
  let writes = 0;
  provider.request = async (input) => {
    writes++;
    const response = await request(input);
    if (input.kind === "payment" && response.status >= 200 && response.status < 300) {
      for (const allocation of input.payload["invoice_payments"] as JsonRow[]) {
        if (allocation["invoice"] === invoice["id"])
          invoice["balance"] = moneyText(money(invoice["balance"]) - money(allocation["amount"]));
      }
    }
    return response;
  };
  const payment = (amount: string, suffix: string): DispatchRequest => ({
    kind: "payment",
    method: "POST",
    organization,
    idempotencyKey: key(suffix),
    payload: {
      amount,
      currency: "SAR",
      date: "2027-08-02",
      paid_through_account: "cash",
      contact: "student-contact",
      external_id: `synthetic:partial-completion:${amount}`,
      invoice_payments: [{ invoice: "invoice-250", amount, amount_to_pcy: amount }],
    },
  });
  const partial = payment("100.00", "811"),
    completion = payment("150.00", "812");
  await preflightStudentPayment(provider, partial.payload, organization, "student-contact");
  const first = await dispatchFinancial(provider, partial);
  expect(first.outcome).toBe("succeeded");
  expect(invoice["balance"]).toBe("150.00");
  await preflightStudentPayment(provider, completion.payload, organization, "student-contact");
  const second = await dispatchFinancial(provider, completion);
  expect(second.outcome).toBe("succeeded");
  expect(second.result["documentId"]).not.toBe(first.result["documentId"]);
  expect(invoice["balance"]).toBe("0.00");
  expect((await recoverFinancial(provider, partial)).result["documentId"]).toBe(
    first.result["documentId"],
  );
  expect((await recoverFinancial(provider, completion)).result["documentId"]).toBe(
    second.result["documentId"],
  );
  expect(writes).toBe(2);
});

it("the acceptance 12 fix does not let an ordinary invoice become FINALIZED through the generic worker", async () => {
  const provider = createIsolatedProvider();
  let requests = 0;
  provider.request = async () => {
    requests++;
    throw new Error("provider_must_not_be_called");
  };
  const result = await dispatchFinancial(provider, {
    kind: "invoice",
    method: "POST",
    organization,
    idempotencyKey: key("821"),
    payload: {
      contact: "student-contact",
      currency: "SAR",
      invoice_date: "2027-01-10",
      invoice_due_date: "2027-01-10",
      invoice_number: "SYN-ORDINARY",
      status: "FINALIZED",
      tax_amount_type: "TAX_EXCLUSIVE",
      type: "CREDIT_INVOICE",
      line_items: [
        {
          description: "فاتورة عادية اصطناعية",
          quantity: 1,
          unit_amount: "100.00",
          tax_rate: "tax15",
        },
      ],
    },
  });
  expect(result).toMatchObject({
    outcome: "needs_review",
    result: { code: "invalid_contract", noExternalRequest: true },
  });
  expect(requests).toBe(0);
});
