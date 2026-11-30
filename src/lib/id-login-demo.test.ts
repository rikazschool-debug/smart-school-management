// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), send: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: m.rpc, from: m.from, auth: { admin: {} } },
}));
vi.mock("@/lib/wati-otp", () => ({ sendWatiOtp: m.send }));
import { demoLogin, requestIdCode } from "./id-login.server";

const uid = "00000000-0000-4000-8000-000000000001";
const challenge = "00000000-0000-4000-8000-000000000002";
const DEMO_NID = "1100000000";
const FAKE_CODE = "123456"; // synthetic test value, not the real demo code

describe("store-review demo login guard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("WATI_API_BASE_URL", "https://provider.example.invalid");
    vi.stubEnv("WATI_API_TOKEN", "synthetic-only");
    m.send.mockResolvedValue({ ok: true, detail: "accepted" });
    m.rpc.mockImplementation(async (name: string) => {
      if (name === "_idl_issue") return { data: { challenge, phone: "966500000001", user_id: uid }, error: null };
      if (name === "_idl_portal_ok") return { data: true, error: null };
      return { data: null, error: null };
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is inactive unless both variables are set and valid", () => {
    expect(demoLogin(DEMO_NID)).toBeNull();
    vi.stubEnv("DEMO_LOGIN_NID", DEMO_NID);
    expect(demoLogin(DEMO_NID)).toBeNull();
    vi.stubEnv("DEMO_LOGIN_CODE", "12345");
    expect(demoLogin(DEMO_NID)).toBeNull();
    vi.stubEnv("DEMO_LOGIN_CODE", FAKE_CODE);
    expect(demoLogin(DEMO_NID)).toBe(FAKE_CODE);
    expect(demoLogin("1012345678")).toBeNull();
  });

  it("uses the fixed code and sends nothing for the demo ID only", async () => {
    vi.stubEnv("DEMO_LOGIN_NID", DEMO_NID);
    vi.stubEnv("DEMO_LOGIN_CODE", FAKE_CODE);
    const r = await requestIdCode({ nid: DEMO_NID, portal: "guardian" });
    expect(r).toEqual({ challenge, masked: expect.any(String) });
    expect(m.rpc).toHaveBeenCalledWith("_idl_issue", { _nid: DEMO_NID, _code: FAKE_CODE });
    expect(m.rpc).toHaveBeenCalledWith("_idl_portal_ok", { _uid: uid, _portal: "guardian" });
    expect(m.rpc).toHaveBeenCalledWith("_idl_mark_sent", { _challenge: challenge, _status: "accepted", _channel: "demo" });
    expect(m.send).not.toHaveBeenCalled();
  });

  it("other IDs still get a random code over WhatsApp even with the guard on", async () => {
    vi.stubEnv("DEMO_LOGIN_NID", DEMO_NID);
    vi.stubEnv("DEMO_LOGIN_CODE", FAKE_CODE);
    m.rpc.mockImplementation(async (name: string) => {
      if (name === "_idl_issue") return { data: { challenge, phone: "966500000001", user_id: uid }, error: null };
      if (name === "_idl_portal_ok") return { data: true, error: null };
      if (name === "_rk_delivery_identity") return { data: { instance: "a".repeat(32) }, error: null };
      return { data: null, error: null };
    });
    m.from.mockReturnValue({ update: () => ({ eq: () => ({ eq: () => ({}) }) }) });
    await requestIdCode({ nid: "1012345678", portal: "guardian" });
    const issue = m.rpc.mock.calls.find((c) => c[0] === "_idl_issue")!;
    expect((issue[1] as { _code: string })._code).not.toBe(FAKE_CODE);
    expect(m.send).toHaveBeenCalledTimes(1);
  });
});
