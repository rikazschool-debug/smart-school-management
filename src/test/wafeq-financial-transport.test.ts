import { describe, it, expect } from "vitest";
import { createIsolatedHttpProvider } from "./support/wafeq-financial-transport";
import { dispatchFinancial } from "../lib/wafeq/worker";
import { FINANCIAL_CONTRACTS, type DocumentKind } from "../lib/wafeq/financial";
describe("financial HTTP contract with injected fake fetch only", () => {
  it("native fetch is not permitted", () =>
    expect(() => createIsolatedHttpProvider(fetch, { kind: "apiKey", value: "synthetic" })).toThrow(
      "external_posting_disabled",
    ));
  for (const kind of Object.keys(FINANCIAL_CONTRACTS) as DocumentKind[])
    it(`${kind} uses its documented collection endpoint`, async () => {
      let path = "",
        method = "";
      const p = createIsolatedHttpProvider(
        (async (input, init) => {
          path = String(input);
          method = String(init?.method);
          expect(new Headers(init?.headers).get("Authorization")).toBe("Api-Key synthetic");
          expect(new Headers(init?.headers).get("X-Wafeq-Idempotency-Key")).toMatch(
            /^[0-9a-f-]{36}$/,
          );
          return new Response(JSON.stringify({ id: "synthetic-doc" }), {
            status: 201,
          });
        }) as typeof fetch,
        { kind: "apiKey", value: "synthetic" },
      );
      await p.request({
        kind,
        method: "POST",
        organization: "org_a",
        payload: {},
        idempotencyKey: crypto.randomUUID(),
        path: FINANCIAL_CONTRACTS[kind].path,
      });
      expect(path).toBe(`https://api.wafeq.com/v1${FINANCIAL_CONTRACTS[kind].path}`);
      expect(method).toBe("POST");
    });
  it("updates the explicitly named original document", async () => {
    let path = "";
    const p = createIsolatedHttpProvider(
      (async (input) => {
        path = String(input);
        return new Response('{"id":"original"}', { status: 200 });
      }) as typeof fetch,
      { kind: "bearer", value: "synthetic" },
    );
    await p.request({
      kind: "contact",
      method: "PATCH",
      documentId: "original",
      organization: "org",
      payload: { name: "Corrected" },
      idempotencyKey: crypto.randomUUID(),
      path: "",
    });
    expect(path).toBe("https://api.wafeq.com/v1/contacts/original/");
  });
  it("refuses path injection before attaching credentials", async () => {
    let calls = 0;
    const p = createIsolatedHttpProvider(
      (async () => {
        calls++;
        return new Response("{}");
      }) as typeof fetch,
      { kind: "apiKey", value: "synthetic" },
    );
    await expect(p.retrieve("invoice", "../other", "org")).rejects.toThrow("invalid_document_id");
    expect(calls).toBe(0);
  });
  it("redirected financial write is not successful", async () => {
    const p = createIsolatedHttpProvider(
      (async () => new Response(null, { status: 302 })) as typeof fetch,
      { kind: "apiKey", value: "synthetic" },
    );
    expect(
      (
        await dispatchFinancial(p, {
          kind: "contact",
          method: "POST",
          organization: "org",
          payload: { name: "x" },
          idempotencyKey: crypto.randomUUID(),
        })
      ).outcome,
    ).toBe("dead_letter");
  });
  it("search requires complete pagination and refuses foreign next links", async () => {
    const p = createIsolatedHttpProvider(
      (async () =>
        new Response(
          JSON.stringify({ results: [], next: "https://other.example/" }),
        )) as typeof fetch,
      { kind: "apiKey", value: "synthetic" },
    );
    expect(await p.search("invoice", "source", "org")).toEqual({
      complete: false,
      documents: [],
    });
  });
});
