import { describe, expect, it, vi } from "vitest";
import { createWafeqHttpProvider } from "../lib/wafeq-transport.server";
import { dispatchFinancial, recoverFinancial } from "../lib/wafeq/worker";
import { validateContract, collectionEligibility } from "../lib/wafeq/financial";
describe("installed real transport with substitute HTTP only", () => {
  it("disabled financial posting stops before any HTTP request", async () => {
    const network = vi.fn();
    const p = createWafeqHttpProvider(
      { kind: "apiKey", value: "synthetic" },
      async () => false,
      network,
    );
    await expect(
      p.request({
        kind: "contact",
        method: "POST",
        payload: { name: "x" },
        organization: "org",
        idempotencyKey: crypto.randomUUID(),
        path: "",
      }),
    ).rejects.toThrow("external_posting_disabled");
    expect(network).not.toHaveBeenCalled();
  });
  it("2xx requires matching current-state readback", async () => {
    const network = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"id":"doc"}', { status: 201 }))
      .mockResolvedValueOnce(new Response('{"id":"doc","name":"x","external_id":"fact"}'));
    const p = createWafeqHttpProvider(
      { kind: "apiKey", value: "synthetic" },
      async () => true,
      network,
    );
    expect(
      await dispatchFinancial(p, {
        kind: "contact",
        method: "POST",
        payload: { name: "x", external_id: "fact" },
        organization: "org",
        idempotencyKey: crypto.randomUUID(),
      }),
    ).toMatchObject({
      outcome: "succeeded",
      result: { readbackVerified: true },
    });
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("mismatching readback stays unknown, not retryable", async () => {
    const network = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"id":"doc"}', { status: 201 }))
      .mockResolvedValueOnce(new Response('{"id":"doc","name":"changed"}'));
    const p = createWafeqHttpProvider(
      { kind: "apiKey", value: "synthetic" },
      async () => true,
      network,
    );
    expect(
      (
        await dispatchFinancial(p, {
          kind: "contact",
          method: "POST",
          payload: { name: "x" },
          organization: "org",
          idempotencyKey: crypto.randomUUID(),
        })
      ).outcome,
    ).toBe("unknown");
  });
  it("recovery enumerates beyond page twenty and proves complete uniqueness", async () => {
    let page = 0;
    const network = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            results: page === 24 ? [{ id: "doc", name: "x", external_id: "fact" }] : [],
            next: ++page < 25 ? `https://api.wafeq.com/v1/contacts/?page=${page}` : null,
          }),
        ),
    );
    const p = createWafeqHttpProvider(
      { kind: "apiKey", value: "synthetic" },
      async () => true,
      network,
    );
    expect(
      (
        await recoverFinancial(p, {
          kind: "contact",
          method: "POST",
          payload: { name: "x", external_id: "fact" },
          organization: "org",
          idempotencyKey: crypto.randomUUID(),
        })
      ).outcome,
    ).toBe("succeeded");
    expect(network).toHaveBeenCalledTimes(25);
  });
  it("resource schemas preserve approved contact tax fields and item prices", () => {
    expect(
      validateContract("contact", {
        name: "x",
        tax_registration_number: "approved",
        revenue_account: "wrong-resource",
      }),
    ).toEqual({ name: "x", tax_registration_number: "approved" });
    expect(
      validateContract("item", {
        name: "x",
        unit_price: "10.00",
        revenue_account: "a",
      }),
    ).toMatchObject({ unit_price: "10.00", revenue_account: "a" });
  });
  it("PATCH accepts only supplied writable fields without requiring create fields", () =>
    expect(validateContract("contact", { tax_registration_number: "approved" }, "PATCH")).toEqual({
      tax_registration_number: "approved",
    }));
  it("an unfinished non-bank collection is not a new completed payment", () =>
    expect(collectionEligibility({ method: "cash", status: "draft" })).toContain(
      "collection_not_completed",
    ));
});
it("retains rejected payment status and field names without leaking response prose or secrets", async () => {
  const observe = vi.fn().mockResolvedValue(undefined);
  const network = vi.fn().mockResolvedValue(
    Response.json(
      {
        code: "validation_error",
        paid_through_account: ["Private provider message"],
        detail: "Bearer private-token",
        contact: ["Private name"],
      },
      { status: 400 },
    ),
  );
  const p = createWafeqHttpProvider(
    { kind: "bearer", value: "private-token" },
    async () => true,
    network,
    observe,
  );
  const response = await p.request({
    kind: "payment",
    method: "POST",
    payload: { amount: 250 },
    organization: "org",
    idempotencyKey: crypto.randomUUID(),
    path: "",
  });
  expect(response.status).toBe(400);
  expect(observe).toHaveBeenCalledWith({
    method: "POST",
    resource: "payments",
    status: 400,
    code: "validation_error",
    fields: ["contact", "paid_through_account"],
  });
  expect(JSON.stringify(observe.mock.calls)).not.toContain("private-token");
  expect(JSON.stringify(observe.mock.calls)).not.toContain("Private name");
  expect(network).toHaveBeenCalledTimes(1);
});
it("retains a forbidden status even for a non-JSON response and never retries it", async () => {
  const observe = vi.fn().mockResolvedValue(undefined);
  const network = vi
    .fn()
    .mockResolvedValue(new Response("private provider response", { status: 403 }));
  const p = createWafeqHttpProvider(
    { kind: "bearer", value: "synthetic" },
    async () => true,
    network,
    observe,
  );
  await p.request({
    kind: "payment",
    method: "POST",
    payload: {},
    organization: "org",
    idempotencyKey: crypto.randomUUID(),
    path: "",
  });
  expect(observe).toHaveBeenCalledWith({
    method: "POST",
    resource: "payments",
    status: 403,
    code: null,
    fields: [],
  });
  expect(network).toHaveBeenCalledTimes(1);
});
it("available prepayments use the official GET-only plain-list endpoint", async () => {
  let url = "",
    method = "";
  const network = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    url = String(input);
    method = String(init?.method);
    return Response.json([{ id: "advance", buckets: [], ineligibility_reasons: [] }]);
  });
  const p = createWafeqHttpProvider(
    { kind: "apiKey", value: "synthetic" },
    async () => true,
    network,
  );
  const result = await p.availablePrepayments!({
    organization: "org",
    contact: "contact",
    branch: "branch",
  });
  expect(result).toMatchObject({
    complete: true,
    documents: [{ id: "advance" }],
  });
  expect(method).toBe("GET");
  expect(url).toBe(
    "https://api.wafeq.com/v1/invoices/available-prepayments/?contact=contact&branch=branch",
  );
});
