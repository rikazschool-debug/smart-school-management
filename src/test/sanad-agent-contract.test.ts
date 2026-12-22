import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Sanad execution contract", () => {
  it("keeps model access behind caller-scoped tools and exposes no direct execution tool", () => {
    const agent = read("src/lib/sanad-agent.server.ts");
    expect(agent).toContain('model: "google/gemini-3-flash-preview"');
    expect(agent).toContain('name: "prepare_collection"');
    expect(agent).not.toContain('name: "execute_collection"');
    expect(agent).not.toContain("service_role");
    expect(agent).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(agent).not.toContain("AbortSignal.timeout");
  });

  it("requires a durable preview and rechecks synthetic isolation and Wafeq absence at execution", () => {
    const tools = read("src/lib/sanad-tools.server.ts");
    expect(tools).toContain('rpc(db, "sanad_collection_prepare"');
    expect(tools).not.toContain('rpc(db, "sf_collect"');
    expect(tools).toContain("row.is_synthetic");
    expect(tools).toContain("collection_confirmed: true");
  });

  it("uses the existing allocation and channel rules", () => {
    const tools = read("src/lib/sanad-tools.server.ts");
    expect(tools).toMatch(/distributeCollection\(\s*String\(amount\)/);
    expect(tools).toMatch(/channelSelection\(\s*channels/);
    expect(tools).toContain("collectionNeedsEvidence");
    expect(tools).toContain("sf_payers_for");
    expect(tools).toContain("sf_my_channels");
  });

  it("keeps automation Sanad separate from the agent", () => {
    const automation = read("src/lib/sanad-automation.server.ts");
    expect(automation).toContain("buildAutomationDraft");
    expect(automation).toContain("gemini(");
    expect(automation).not.toContain("@lovable.dev/ai-gateway");
    expect(read("src/lib/sanad.functions.ts")).not.toContain("GEMINI_API_KEY");
  });
});
