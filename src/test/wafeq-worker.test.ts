import { describe, expect, it } from "vitest";
import {
  dispatchFinancial,
  recoverFinancial,
  inspectAccountingEvent,
  type DispatchRequest,
  type FinancialProvider,
} from "../lib/wafeq/worker";
import { createIsolatedProvider } from "../lib/wafeq/isolated-provider";
const request = (): DispatchRequest => ({
  kind: "contact",
  method: "POST",
  organization: "org_a",
  payload: { name: "Synthetic only", external_id: "fact-one" },
  idempotencyKey: crypto.randomUUID(),
});
describe("isolated financial worker", () => {
  it("dispatches the existing contact contract and keeps official acceptance false", async () =>
    expect(await dispatchFinancial(createIsolatedProvider(), request())).toMatchObject({
      outcome: "succeeded",
      result: {
        synthetic: true,
        providerAcceptance: false,
        noExternalRequest: true,
      },
    }));
  it("missing policy prevents any provider request", async () => {
    let calls = 0;
    const p = createIsolatedProvider();
    p.request = async () => {
      calls++;
      throw Error();
    };
    expect((await dispatchFinancial(p, request(), ["D02"])).outcome).toBe("needs_review");
    expect(calls).toBe(0);
  });
  it.each(["__wf_dependency__", "[[wafeq:invoice]]", { $wf_dependency: "operation" }])(
    "unresolved reference %j never reaches the provider",
    async (value) => {
      const p = createIsolatedProvider();
      let calls = 0;
      p.request = async () => {
        calls++;
        throw new Error("must not run");
      };
      expect(
        (
          await dispatchFinancial(p, {
            ...request(),
            payload: { name: "Contact", reference: value },
          })
        ).result["code"],
      ).toBe("dependency_official_id_missing");
      expect(calls).toBe(0);
    },
  );
  it("external transport is rejected even when passed by an untrusted caller", async () =>
    expect(
      dispatchFinancial({ mode: "live" } as unknown as FinancialProvider, request()),
    ).rejects.toThrow("external_posting_disabled"));
  it.each([500, 502, 503])("ambiguous %s write cannot be retried blindly", async (status) => {
    const p = createIsolatedProvider();
    p.request = async () => ({ status });
    expect((await dispatchFinancial(p, request())).outcome).toBe("unknown");
  });
  it("response loss goes to unknown", async () => {
    const p = createIsolatedProvider();
    p.request = async () => {
      throw Error("timeout");
    };
    expect((await dispatchFinancial(p, request())).outcome).toBe("unknown");
  });
  it("429 respects the provider delay", async () => {
    const p = createIsolatedProvider();
    p.request = async () => ({ status: 429, retryAfterSeconds: 90 });
    expect(await dispatchFinancial(p, request())).toMatchObject({
      outcome: "retry",
      retrySeconds: 90,
    });
  });
  it("429 stops after the fifth attempt", async () => {
    const p = createIsolatedProvider();
    p.request = async () => ({ status: 429 });
    expect((await dispatchFinancial(p, request(), [], 5)).outcome).toBe("dead_letter");
  });
  it("permanent fact identity survives a new provider idempotency key", async () => {
    const p = createIsolatedProvider(),
      r = request();
    const a = await dispatchFinancial(p, r);
    const b = await dispatchFinancial(p, {
      ...r,
      idempotencyKey: crypto.randomUUID(),
    });
    expect(a.result["documentId"]).toBe(b.result["documentId"]);
  });
  it("changed payload under the same fact requires review", async () => {
    const p = createIsolatedProvider(),
      r = request();
    await dispatchFinancial(p, r);
    expect(
      (
        await dispatchFinancial(p, {
          ...r,
          payload: { ...r.payload, name: "changed" },
        })
      ).outcome,
    ).toBe("needs_review");
  });
  it("update requires an official original document ID", async () =>
    expect(
      (
        await dispatchFinancial(createIsolatedProvider(), {
          ...request(),
          method: "PATCH",
        })
      ).outcome,
    ).toBe("needs_review"));
  it("recovery proves the whole request, not external ID alone", async () => {
    const p = createIsolatedProvider(),
      r = request();
    await dispatchFinancial(p, r);
    expect((await recoverFinancial(p, r)).outcome).toBe("succeeded");
    expect(
      (
        await recoverFinancial(p, {
          ...r,
          payload: { ...r.payload, name: "wrong" },
        })
      ).outcome,
    ).toBe("needs_review");
  });
  it("incomplete search never proves uniqueness", async () => {
    const p = createIsolatedProvider();
    p.search = async () => ({ complete: false, documents: [] });
    expect((await recoverFinancial(p, request())).outcome).toBe("needs_review");
  });
  it("duplicate candidates require review", async () => {
    const r = request(),
      p = createIsolatedProvider([
        {
          ...r.payload,
          id: "one",
          _kind: "contact",
          organization_id: r.organization,
        },
        {
          ...r.payload,
          id: "two",
          _kind: "contact",
          organization_id: r.organization,
        },
      ]);
    expect((await recoverFinancial(p, r)).outcome).toBe("needs_review");
  });
  it("one exact document and one conflicting duplicate of the same external identity cannot prove recovery", async () => {
    const r = request(),
      p = createIsolatedProvider([
        {
          ...r.payload,
          id: "one",
          _kind: "contact",
          organization_id: r.organization,
        },
        {
          ...r.payload,
          name: "conflict",
          id: "two",
          _kind: "contact",
          organization_id: r.organization,
        },
      ]);
    expect((await recoverFinancial(p, r)).outcome).toBe("needs_review");
  });
  it("webhook.test with null organization is not a business event", async () =>
    expect(
      await inspectAccountingEvent(createIsolatedProvider(), {
        id: "e",
        eventType: "webhook.test",
        organization: null,
        payload: {},
      }),
    ).toMatchObject({ state: "ignored", result: { noBalanceChanges: true } }));
  it("webhook uses payload ID and current document rather than an old event body", async () => {
    const p = createIsolatedProvider(),
      r = request(),
      out = await dispatchFinancial(p, r);
    expect(
      (
        await inspectAccountingEvent(
          p,
          {
            id: "envelope",
            eventType: "contact.updated",
            organization: r.organization,
            payload: { id: out.result["documentId"], name: "stale" },
          },
          r,
        )
      ).state,
    ).toBe("processed");
  });
  it("other organization cannot update local accounting state", async () =>
    expect(
      (
        await inspectAccountingEvent(
          createIsolatedProvider(),
          {
            id: "e",
            eventType: "contact.updated",
            organization: "other",
            payload: { id: "d" },
          },
          request(),
        )
      ).state,
    ).toBe("needs_review"));
});
it("advance credit-note payload strips response-only fields", async () => {
  const p = createIsolatedProvider(),
    r: DispatchRequest = {
      ...request(),
      kind: "payment",
      payload: {
        amount: "10",
        currency: "SAR",
        date: "2026-12-13",
        paid_through_account: "a",
        credit_notes: [{ id: "forged", credit_note_number: "forged", amount: "10" }],
      },
    };
  const out = await dispatchFinancial(p, r);
  expect(out.outcome).toBe("succeeded");
  const stored = await p.retrieve("payment", String(out.result["documentId"]), r.organization);
  expect(stored?.["credit_notes"]).toEqual([{ amount: "10" }]);
});
it("prepayment cannot use an invented invoice", async () =>
  expect(
    (
      await dispatchFinancial(createIsolatedProvider(), {
        ...request(),
        kind: "invoice",
        payload: {
          contact: "c",
          currency: "SAR",
          invoice_date: "2026-12-13",
          invoice_due_date: "2026-12-14",
          invoice_number: "1",
          line_items: [{ description: "x", quantity: 1, unit_amount: "10" }],
          prepayments: [{ amount: "10" }],
        },
      })
    ).outcome,
  ).toBe("needs_review"));
