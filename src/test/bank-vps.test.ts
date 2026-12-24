import { describe, it, expect } from "vitest";
import { receiveBankNotification } from "../lib/banking/notification-handler.server";
import type { SyncRpc } from "../lib/banking/sync.server";
import { createHmac } from "node:crypto";
const token = "00000000-0000-0000-0000-000000000088";
const key = "SYNTHETIC-NOT-A-REAL-SECRET";
function request(body: string, signature = true) {
  const ts = String(Math.floor(Date.now() / 1000));
  return new Request("http://localhost/notify", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Rikaz-Delivery": token,
      "X-Rikaz-Timestamp": ts,
      "X-Rikaz-Signature": signature
        ? "sha256=" + createHmac("sha256", key).update(`${ts}.${body}`).digest("hex")
        : "invalid",
    },
    body,
  });
}
function fixture(paused = false, fail = false) {
  const calls: string[] = [];
  const rpc: SyncRpc = async <T>(fn: string) => {
    calls.push(fn);
    if (fn === "_bank_notify_lookup")
      return {
        connection_id: token,
        bank_code: "MOCK",
        environment: "test",
        paused,
        inbound: ["127.0.0.1/32"],
        key,
      } as T;
    if (fn === "_bank_notify_ingest") {
      if (fail) throw new Error("db is gone " + key);
      return {
        status: "accepted",
        created: 0,
        duplicates: 0,
        review: 0,
        reversals: 0,
      } as T;
    }
    return null as T;
  };
  return { rpc, calls };
}
describe("shared VPS inbound boundary", () => {
  it("acknowledges only a successful atomic save", async () => {
    const f = fixture();
    const r = await receiveBankNotification(
      request('{"transactions":[]}'),
      token,
      "127.0.0.1",
      "test",
      f.rpc,
    );
    expect(r.status).toBe(200);
    expect(f.calls).toContain("_bank_notify_ingest");
  });
  it("does not acknowledge a lost database and never discloses its error", async () => {
    const f = fixture(false, true);
    const r = await receiveBankNotification(
      request('{"transactions":[]}'),
      token,
      "127.0.0.1",
      "test",
      f.rpc,
    );
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain(key);
  });
  it("ignores forged forwarded IP headers when trusted transport peer differs", async () => {
    const f = fixture();
    const q = request('{"transactions":[]}');
    q.headers.set("cf-connecting-ip", "127.0.0.1");
    const r = await receiveBankNotification(q, token, "192.0.2.1", "test", f.rpc);
    expect(r.status).toBe(403);
    expect(f.calls).not.toContain("_bank_notify_ingest");
  });
  it("rejects production/test mismatch before ingest", async () => {
    const f = fixture();
    expect(
      (await receiveBankNotification(request("{}"), token, "127.0.0.1", "production", f.rpc))
        .status,
    ).toBe(401);
    expect(f.calls).not.toContain("_bank_notify_ingest");
  });
  it("refuses paused deliveries with a retry instruction", async () => {
    const f = fixture(true);
    const r = await receiveBankNotification(
      request('{"transactions":[]}'),
      token,
      "127.0.0.1",
      "test",
      f.rpc,
    );
    expect(r.status).toBe(503);
    expect(r.headers.get("Retry-After")).toBe("300");
    expect(f.calls).not.toContain("_bank_notify_ingest");
  });
  it("bounds chunked request bodies independently of declared size", async () => {
    const f = fixture();
    const r = await receiveBankNotification(
      request("x".repeat(262145)),
      token,
      "127.0.0.1",
      "test",
      f.rpc,
    );
    expect(r.status).toBe(413);
    expect(f.calls).not.toContain("_bank_notify_ingest");
  });
});
