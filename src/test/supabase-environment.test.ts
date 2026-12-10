// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn((..._args: unknown[]) => ({ auth: {} })));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/integrations/supabase/previewAuthStorage", () => ({ brokeredPreviewStorage: () => undefined }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.resetModules(); });

it.each(["https://production.invalid", "https://preview.invalid"])("uses the selected build backend %s", async (url) => {
  vi.stubEnv("VITE_SUPABASE_URL", url);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_QA_ONLY");
  const { supabase } = await import("@/integrations/supabase/client");
  void supabase.auth;
  expect(createClient.mock.calls[0]?.slice(0, 2)).toEqual([url, "sb_publishable_QA_ONLY"]);
});

it("preserves user authorization and rewrites SSR calls only for the same configured backend", async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://production.invalid");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_QA_ONLY");
  vi.stubEnv("SUPABASE_URL", "http://qa-internal.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_QA_ONLY");
  const fetchSpy = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", fetchSpy);
  const { supabase } = await import("@/integrations/supabase/client");
  void supabase.auth;
  const opts = (createClient.mock.calls[0] as unknown as [string, string, { global: { fetch: typeof fetch } }])[2];
  await opts.global.fetch("https://production.invalid/rest/v1/example", { headers: { Authorization: "Bearer user-session-QA" } });
  expect(fetchSpy.mock.calls[0]?.[0]).toBe("http://qa-internal.invalid/rest/v1/example");
  const headers = (fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Headers;
  expect(headers.get("Authorization")).toBe("Bearer user-session-QA");
  expect(headers.get("apikey")).toBe("sb_publishable_QA_ONLY");
  await opts.global.fetch("https://production.invalid/auth/v1/health", { headers: { Authorization: "Bearer sb_publishable_QA_ONLY" } });
  expect(((fetchSpy.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Headers).has("Authorization")).toBe(false);
});

it("starts in a browser without a Node process global", async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://preview.invalid");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_QA_ONLY");
  vi.stubGlobal("window", {});
  const { supabase } = await import("@/integrations/supabase/client");
  const originalProcess = globalThis.process;
  try { vi.stubGlobal("process", undefined); void supabase.auth; }
  finally { vi.stubGlobal("process", originalProcess); }
  expect(createClient.mock.calls[0]?.slice(0, 2)).toEqual(["https://preview.invalid", "sb_publishable_QA_ONLY"]);
});
