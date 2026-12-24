// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { buildSourcePreview, type JsonRow } from "../lib/wafeq/financial";
import { createIsolatedProvider } from "../lib/wafeq/isolated-provider";
import { preflightStudentPayment, provePaymentSource } from "../lib/wafeq/payment-proof";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "../lib/wafeq/worker";
import { statementLines } from "../lib/student-finance/statement";

it("prepares one synthetic cash fallback with a fully linked invoice and recovers a lost response without another send", async () => {
  const network = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("external_network_forbidden"));
  const db = new PGlite();
  const organization = "synthetic-final-organization";
  const source: JsonRow = {
    id: "synthetic-final-collection",
    source_type: "sf_collections",
    school_id: "synthetic-school",
    student_id: "synthetic-student",
    date: "2026-12-16",
    amount: 100,
    method: "cash",
    status: "pending_accounting",
    outlet_id: "synthetic-cash-outlet",
    allocations: [
      {
        obligation_id: "synthetic-obligation",
        school_id: "synthetic-school",
        wafeq_id: "synthetic-invoice",
        amount: 100,
      },
    ],
  };
  const snapshot: JsonRow = {
    school_link: { approved: true },
    collection_outlet: {
      id: "synthetic-cash-outlet",
      school_id: "synthetic-school",
      active: true,
      account_valid: true,
      account_id: "synthetic-cash-account",
    },
    linked_student_customer: {
      status: "linked",
      student_id: "synthetic-student",
      contact_id: "synthetic-contact",
    },
    mappings: [
      {
        category: "policy",
        key: "D04",
        approved: true,
        value: { currency: "SAR" },
      },
      {
        category: "policy",
        key: "D18",
        approved: true,
        effective_from: "2026-12-16",
        effective_to: "2026-12-16",
        value: { period_open: true },
      },
    ],
  };
  const invoice: JsonRow = {
    id: "synthetic-invoice",
    _kind: "invoice",
    organization_id: organization,
    contact: "synthetic-contact",
    status: "SENT",
    journal: "synthetic-journal",
    currency: "SAR",
    amount: 1000,
    balance: 1000,
  };
  let restored: PGlite | undefined;
  try {
    const preview = buildSourcePreview(source, snapshot);
    expect(preview.blockers).toEqual([]);
    const proof = provePaymentSource(preview.payload, source, snapshot, []);
    expect(proof.contact).toBe("synthetic-contact");
    const provider = createIsolatedProvider([invoice]);
    await preflightStudentPayment(provider, preview.payload, organization, proof.contact);
    const request: DispatchRequest = {
      kind: "payment",
      method: "POST",
      payload: preview.payload,
      organization,
      idempotencyKey: "00000000-0000-4000-8000-000000000401",
    };
    let writes = 0;
    const interrupted = {
      ...provider,
      request: async (r: Parameters<typeof provider.request>[0]) => {
        writes++;
        await provider.request(r);
        throw new Error("lost_after_commit");
      },
    };
    expect((await dispatchFinancial(interrupted, request)).outcome).toBe("unknown");
    const found = await provider.search(
      "payment",
      String(preview.payload["external_id"]),
      organization,
    );
    expect(found.documents).toHaveLength(1);
    await db.exec(
      "create table scenario(id text primary key, request jsonb not null, documents jsonb not null, receipt_id text);",
    );
    await db.query("insert into scenario values ($1,$2,$3,null)", [
      source["id"],
      request,
      [invoice, ...found.documents],
    ]);
    restored = new PGlite({ loadDataDir: await db.dumpDataDir() });
    const saved = (
      await restored.query<{ request: DispatchRequest; documents: JsonRow[] }>(
        "select request,documents from scenario",
      )
    ).rows[0];
    if (!saved) throw new Error("scenario_not_saved");
    const reopened = createIsolatedProvider(saved.documents);
    for (let attempt = 0; attempt < 2; attempt++) {
      const recovery = await recoverFinancial(reopened, saved.request);
      expect(recovery.outcome).toBe("succeeded");
      expect(recovery.result["providerAcceptance"]).toBe(false);
      await restored.query("update scenario set receipt_id=$1 where id=$2 and receipt_id is null", [
        recovery.result["documentId"],
        source["id"],
      ]);
    }
    expect(writes).toBe(1);
    expect(network).not.toHaveBeenCalled();
    const receiptId = (
      await restored.query<{ receipt_id: string }>("select receipt_id from scenario")
    ).rows[0]?.receipt_id;
    expect(receiptId).toBe(found.documents[0]?.["id"]);
    const finance: JsonRow = {
      student: { name: "Synthetic Final Student" },
      obligations: [
        {
          id: "synthetic-obligation",
          kind: "tuition",
          term: 1,
          original: 1000,
          status: "pending",
          created_at: "2026-12-16",
          balance: { gross: 1000 },
        },
      ],
      collections: [
        {
          ...source,
          paid_at: source["date"],
          created_at: source["date"],
          wafeq_id: receiptId,
        },
      ],
    };
    const statement = statementLines([finance]);
    expect(statement.lines.map((line) => [line.debit, line.credit])).toEqual([
      [1000, 0],
      [0, 100],
    ]);
    expect(statement.closing).toBe(900);
    const receipt: JsonRow = {
      id: "synthetic-receipt",
      number: "SYNTHETIC-ONLY",
      student_id: "synthetic-student",
      wafeq_id: receiptId,
      snapshot: {
        student: { name: "Synthetic Final Student" },
        school: "Synthetic School — isolated only",
        year: "Synthetic Year",
        paid_at: "2026-12-16",
        amount: 100,
        method: "cash",
        allocations: [{ kind: "tuition", term: 1, amount: 100 }],
        after: { net: 1000, recorded: 100, remaining: 900 },
      },
    };
    const scenarioDirectory = join(tmpdir(), "wafeq-1655");
    mkdirSync(scenarioDirectory, { recursive: true });
    writeFileSync(
      join(scenarioDirectory, "scenario.json"),
      JSON.stringify({
        source,
        snapshot,
        request,
        receipt,
        finance,
        statement,
        syntheticOnly: true,
        providerAcceptance: false,
        externalRequests: 0,
        isolatedWrites: writes,
      }),
    );
  } finally {
    await restored?.close();
    await db.close();
    network.mockRestore();
  }
}, 30000);
