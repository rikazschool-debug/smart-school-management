// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  const migration = readFileSync(
    "supabase/migrations/20261218215449_752f7346-6c73-48e3-9b28-5ea638c0c0a3.sql",
    "utf8",
  );
  const helper = migration.split("REVOKE ALL ON FUNCTION public._bank_claim_payload_allowlist")[0];
  await db.exec(helper!);
});
afterAll(async () => {
  await db?.close();
});

describe("bank claim database payload allowlist", () => {
  it("removes extra draft fields even on a direct database call", async () => {
    const input = {
      account_id: "a",
      request_key: "k",
      amount: "10.00",
      transfer_date: "2026-12-18",
      remainder_kind: "unassigned",
      is_active: true,
      role: "platform_admin",
      allocations: [
        {
          student_id: "s1",
          kind: "tuition",
          amount: "10.00",
          verified: true,
          student_ids: ["other"],
        },
      ],
    };
    const result = await db.query<{ clean: Record<string, unknown> }>(
      "select public._bank_claim_payload_allowlist($1::jsonb) as clean",
      [JSON.stringify(input)],
    );
    const clean = result.rows[0]!.clean;
    expect(clean).not.toHaveProperty("is_active");
    expect(clean).not.toHaveProperty("role");
    expect(clean["allocations"]).toEqual([
      {
        student_id: "s1",
        obligation_id: null,
        year_id: null,
        kind: "tuition",
        amount: "10.00",
      },
    ]);
  });
  it("refuses a non-object payload or non-array allocations", async () => {
    await expect(
      db.query("select public._bank_claim_payload_allowlist('[]'::jsonb)"),
    ).rejects.toThrow("invalid claim payload");
    await expect(
      db.query("select public._bank_claim_payload_allowlist('{\"allocations\":{}}'::jsonb)"),
    ).rejects.toThrow("invalid claim payload");
  });
});
