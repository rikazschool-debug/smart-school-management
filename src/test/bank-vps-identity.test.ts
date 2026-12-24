import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { vi } from "vitest";
vi.mock("postgres", () => ({ default: vi.fn() }));
// VPS-only JavaScript is checked independently; tests assert security policy values, not markup or snapshots.
import { validateDatabaseTarget, databaseRpc } from "../../ops/banking-vps/database.mjs";
const target =
  "postgres://bank_login.czoaudsfbinpkwqsmhrd:synthetic@aws-0-eu-central-1.pooler.supabase.com/postgres";
describe("VPS limited service identity", () => {
  it("only accepts the approved test project and rejects ssl overrides and foreign pooler tenants", () => {
    expect(validateDatabaseTarget(target)).toBe(target);
    for (const u of [
      "postgres://user:synthetic@127.0.0.1/postgres",
      "postgres://bank_login.foreign:synthetic@aws-0-eu-central-1.pooler.supabase.com/postgres",
      target + "?sslmode=disable",
    ])
      expect(() => validateDatabaseTarget(u)).toThrow("database_target_refused");
  });
  it("refuses the financial function even with a valid target", async () => {
    vi.mocked(postgres).mockReturnValue({
      begin: vi.fn(),
    } as unknown as ReturnType<typeof postgres>);
    const rpc = databaseRpc(target);
    await expect(rpc("sf_collect", {})).rejects.toThrow("rpc_refused");
  });
  it("refuses a broad database identity before invoking any bank function", async () => {
    let setRole = false;
    const tx = Object.assign(
      async () => [
        {
          rolsuper: false,
          rolbypassrls: true,
          rolcreaterole: false,
          rolcreatedb: false,
        },
      ],
      {
        unsafe: async () => {
          setRole = true;
          return [];
        },
      },
    );
    vi.mocked(postgres).mockReturnValue({
      begin: async (fn: (x: unknown) => unknown) => fn(tx),
    } as unknown as ReturnType<typeof postgres>);
    const rpc = databaseRpc(target);
    await expect(rpc("_bank_sync_tick", { _environment: "test" })).rejects.toThrow(
      "database_operation_refused",
    );
    expect(setRole).toBe(false);
  });
  it("refuses a non-inheriting login with a reachable additional role before SET ROLE", async () => {
    const unsafe = vi.fn();
    const tx = Object.assign(
      async () => [
        {
          rolsuper: false,
          rolbypassrls: false,
          rolcreaterole: false,
          rolcreatedb: false,
          unexpected_membership: true,
        },
      ],
      { unsafe },
    );
    vi.mocked(postgres).mockReturnValue({
      begin: async (fn: (x: unknown) => unknown) => fn(tx),
    } as unknown as ReturnType<typeof postgres>);
    await expect(databaseRpc(target)("_bank_sync_tick", { _environment: "test" })).rejects.toThrow(
      "database_operation_refused",
    );
    expect(unsafe).not.toHaveBeenCalled();
  });
  it("fails closed when membership verification is absent", async () => {
    const unsafe = vi.fn();
    const tx = Object.assign(
      async () => [
        {
          rolsuper: false,
          rolbypassrls: false,
          rolcreaterole: false,
          rolcreatedb: false,
        },
      ],
      { unsafe },
    );
    vi.mocked(postgres).mockReturnValue({
      begin: async (fn: (x: unknown) => unknown) => fn(tx),
    } as unknown as ReturnType<typeof postgres>);
    await expect(databaseRpc(target)("_bank_sync_tick", { _environment: "test" })).rejects.toThrow(
      "database_operation_refused",
    );
    expect(unsafe).not.toHaveBeenCalled();
  });
  it("serializes payload as JSONB once and keeps null cursors intact", async () => {
    let payload: unknown;
    let captured: unknown[] = [];
    const tx = Object.assign(
      async () => [
        {
          rolsuper: false,
          rolbypassrls: false,
          rolcreaterole: false,
          rolcreatedb: false,
          unexpected_membership: false,
        },
      ],
      {
        json: (v: unknown) => {
          payload = v;
          return { kind: "json", value: v };
        },
        unsafe: async (q: string, v: unknown[] = []) => {
          if (q.startsWith("select public.")) {
            captured = v;
            return [{ result: { state: "completed" } }];
          }
          return [];
        },
      },
    );
    vi.mocked(postgres).mockReturnValue({
      begin: async (fn: (x: unknown) => unknown) => fn(tx),
    } as unknown as ReturnType<typeof postgres>);
    const rpc = databaseRpc(target);
    await rpc("_bank_sync_commit", {
      _job: "j",
      _lease: "l",
      _page: 0,
      _txns: [{ amount: "10.01" }],
      _next: null,
    });
    expect(payload).toEqual([{ amount: "10.01" }]);
    expect(captured[3]).toEqual({ kind: "json", value: [{ amount: "10.01" }] });
    expect(captured[4]).toBeNull();
  });
  it("worker is granted exactly eight definer functions in the recorded migration", () => {
    const sql = readFileSync(
      "supabase/migrations/20261210142533_e042f3a0-afc3-4009-bb53-357ccffa0318.sql",
      "utf8",
    );
    expect((sql.match(/grant execute on function/gi) ?? []).length).toBe(8);
    expect(sql).toContain("nobypassrls");
    expect(sql).not.toMatch(/grant\s+all\s+on\s+table/i);
  });
});
