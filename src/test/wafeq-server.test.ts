import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
import { beginOAuth, revokeConnection, syncReferences, testConnection } from "../lib/wafeq.server";
const actor = "11111111-1111-1111-1111-111111111111", connection = "22222222-2222-2222-2222-222222222222";
const secret = { org_id: "org", environment: "demo", auth_method: "api_key", revision: 1, status: "pending", api_key: "key", wafeq_organization_id: null, scopes: [] };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function okRpc(value: unknown) { return { data: value, error: null }; }
beforeEach(() => { rpc.mockReset(); rpc.mockImplementation((fn) => Promise.resolve(okRpc(fn === "_wf_secret" ? secret : fn === "_wf_reference_sync" ? 1 : null))); });
describe("organization verification", () => {
  it("connects only after official organization identity matches", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({ results: [{ id: "w1", name: { en: "One" } }], next: null })).mockResolvedValueOnce(json({ id: "w1", name: { en: "One" } }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({ ok: true, organization: { id: "w1", name: "One" } });
    expect(rpc).toHaveBeenCalledWith("_wf_record_test", expect.objectContaining({ _ok: true, _state: "connected" }));
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit).method === "GET" && (init as RequestInit).redirect === "manual")).toBe(true);
  });
  it("requires explicit selection for multiple organizations", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ results: [{ id: "w1" }, { id: "w2" }], next: null }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({ ok: false, requiresOrganization: true, organizations: [{ id: "w1" }, { id: "w2" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("rejects a selected organization outside the credential", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ results: [{ id: "w1" }], next: null }));
    const result = await testConnection(actor, connection, "other", fetchMock);
    expect(result).toMatchObject({ ok: false, status: "pending" });
    expect(rpc).toHaveBeenCalledWith("_wf_record_test", expect.objectContaining({ _ok: false }));
  });
  it("maps invalid credentials without exposing response secrets", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("Api-Key should-not-leak", { status: 401 }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({ ok: false, status: "invalid" });
    expect(JSON.stringify(result)).not.toContain("should-not-leak");
  });
});
describe("read-only synchronization", () => {
  it("refuses sync before a verified connection", async () => { await expect(syncReferences(actor, connection, ["accounts"])).rejects.toThrow("اختبار الاتصال"); });
  it("imports only reference IDs with GET and records checkpoints", async () => {
    rpc.mockImplementation((fn) => Promise.resolve(okRpc(fn === "_wf_secret" ? { ...secret, status: "connected", wafeq_organization_id: "w1" } : fn === "_wf_reference_sync" ? 2 : null)));
    const fetchMock = vi.fn().mockResolvedValue(json({ results: [{ id: "a1" }, { id: "a2" }], next: null }));
    const result = await syncReferences(actor, connection, ["accounts"], fetchMock);
    expect(result).toEqual({ ok: true, results: { accounts: 2 } });
    expect(rpc).toHaveBeenCalledWith("_wf_reference_sync", expect.objectContaining({ _resource: "accounts", _rows: [{ id: "a1" }, { id: "a2" }] }));
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit).method === "GET")).toBe(true);
  });
});
describe("OAuth lifecycle", () => {
  it("stores only a state hash and generates PKCE", async () => {
    rpc.mockImplementation((fn) => Promise.resolve(okRpc(fn === "_wf_secret" ? { ...secret, auth_method: "oauth", oauth_client_id: "client" } : null)));
    const url = await beginOAuth(actor, connection, "https://rikaz.test");
    expect(new URL(url.url).searchParams.get("code_challenge_method")).toBe("S256");
    const args = rpc.mock.calls.find(([fn]) => fn === "_wf_oauth_begin")?.[1] as Record<string, unknown>;
    expect(String(args["_state_hash"])).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(args)).not.toContain(new URL(url.url).searchParams.get("state") ?? "missing");
  });
  it("clears local credentials even when provider revocation is unavailable", async () => {
    rpc.mockImplementation((fn) => Promise.resolve(okRpc(fn === "_wf_secret" ? { ...secret, auth_method: "oauth", access_token: "access", refresh_token: "refresh", oauth_client_id: "id", client_secret: "secret" } : null)));
    const result = await revokeConnection(actor, connection, vi.fn().mockRejectedValue(new Error("offline")));
    expect(result).toEqual({ ok: true, providerRevoked: false });
    expect(rpc).toHaveBeenCalledWith("_wf_clear_credentials", { _actor: actor, _connection: connection });
  });
});

describe('incremental checkpoint durability',()=>{
 it('persists pages without advancing a failed multi-page window',async()=>{
  const connected={...secret,status:'connected',wafeq_organization_id:'org1'};
  rpc.mockImplementation(fn=>Promise.resolve(okRpc(fn==='_wf_secret'?connected:fn==='_wf_sync_window'?{invoices:'2026-12-12T00:00:00Z'}:fn==='_wf_reference_sync'?1:null)));
  const f=vi.fn().mockResolvedValueOnce(json({results:[{id:'invoice1'}],next:'https://evil.test/v1/invoices/'}));
  const r=await syncReferences(actor,connection,['invoices'],f);expect(r.ok).toBe(false);
  const calls=rpc.mock.calls.filter(([fn])=>fn==='_wf_reference_sync');expect(calls).toHaveLength(1);expect(calls[0]![1]._checkpoint).toBe('2026-12-12T00:00:00Z');
 });
});
