import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, from },
}));
import {
  resolveSimulationDependencies,
  stagePlannedWafeqJourney,
} from "../lib/wafeq-journey.server";
import { journeyPlaceholder as mark, type JourneyRequest } from "../lib/wafeq/journeys";
const scope = {
  organization: "org",
  connection: "connection",
  school: "school",
};
const root = {
  source: {
    source_type: "guardians",
    id: "guardian",
    org_id: "org",
    school_id: "school",
    name: "Guardian",
  },
  source_hash: "guardian-hash",
  mapping_snapshot: {},
};
function query(data: unknown) {
  const q = {
    select: () => q,
    eq: () => q,
    in: async () => ({ data, error: null }),
    single: async () => ({
      data: { fence: 0, simulation_state: "ready" },
      error: null,
    }),
  };
  return q;
}
beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
  from.mockImplementation(() => query([]));
});
describe("persisted journey source and ordering", () => {
  it("stages each projected source under its own identity rather than the root person", async () => {
    const snapshot = {
      school_link: { approved: true },
      mappings: ["D02", "D04", "D18"].map((key) => ({
        category: "policy",
        key,
        approved: true,
        value:
          key === "D02"
            ? { customer_type: "guardian" }
            : key === "D04"
              ? { currency: "SAR" }
              : { period_open: true },
      })),
    };
    const source = { ...root.source, id: "other-guardian" };
    const request: JourneyRequest = {
      scope,
      policies: {},
      bindings: { scope, references: {} },
      flows: [],
      documents: [
        {
          key: "other",
          scope,
          kind: "contact",
          input: { source, mappingSnapshot: snapshot },
        },
      ],
    };
    rpc.mockImplementation((fn, args) =>
      Promise.resolve({
        error: null,
        data:
          fn === "_wf_source_projection"
            ? { source, source_hash: "other-hash", mapping_snapshot: snapshot }
            : fn === "_wf_stage_journey"
              ? { other: "operation-other" }
              : null,
      }),
    );
    await stagePlannedWafeqJourney("actor", "org", "connection", request, root);
    expect(rpc).toHaveBeenCalledWith(
      "_wf_stage_journey",
      expect.objectContaining({
        _nodes: expect.arrayContaining([
          expect.objectContaining({
            source_id: "other-guardian",
            source_hash: "other-hash",
          }),
        ]),
      }),
    );
  });
  it("retains ordering-only dependencies after the binding RPC writes direct ID links", async () => {
    const request: JourneyRequest = {
      scope,
      policies: {},
      flows: [],
      bindings: {
        scope,
        references: { parent: { scope, kind: "contact", nodeKey: "parent" } },
      },
      documents: [
        {
          key: "parent",
          scope,
          kind: "contact",
          input: { payload: { name: "Parent" } },
        },
        {
          key: "ordered",
          scope,
          kind: "contact",
          input: { payload: { name: "Ordering barrier" } },
        },
        {
          key: "invoice",
          scope,
          kind: "invoice",
          dependsOn: ["ordered"],
          input: {
            payload: {
              contact: mark("parent"),
              currency: "SAR",
              invoice_date: "2026-12-13",
              invoice_due_date: "2026-12-13",
              invoice_number: "INV",
              line_items: [{ description: "Fee", quantity: "1", unit_amount: "10" }],
            },
          },
        },
      ],
    };
    rpc.mockImplementation((fn) =>
      Promise.resolve({
        error: null,
        data: fn === "_wf_stage_journey" ? { parent: "p", ordered: "o", invoice: "i" } : null,
      }),
    );
    await stagePlannedWafeqJourney("actor", "org", "connection", request, root);
    const nodes = rpc.mock.calls.find(([fn]) => fn === "_wf_stage_journey")?.[1]._nodes;
    expect(nodes.find((node: { key: string }) => node.key === "invoice")).toMatchObject({
      dependencies: expect.arrayContaining(["ordered", "parent"]),
      bindings: [{ path: "contact", dependency: "parent" }],
    });
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_stage_preview")).toBe(false);
  });
  it("rejects a substituted organization before staging", async () => {
    await expect(
      stagePlannedWafeqJourney("actor", "other", "connection", { scope } as JourneyRequest, root),
    ).rejects.toThrow("journey_scope_changed");
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_stage_preview")).toBe(false);
  });
  it("accepts long semantic keys while retaining existing short operation identities", async () => {
    const key = "org/connection/school/guardians/ولي-الأمر/" + "x".repeat(200);
    const request: JourneyRequest = {
      scope,
      policies: {},
      bindings: { scope, references: {} },
      flows: [],
      documents: [
        {
          key,
          scope,
          kind: "contact",
          input: { payload: { name: "Guardian" } },
        },
      ],
    };
    rpc.mockImplementation((fn) =>
      Promise.resolve({
        error: null,
        data: fn === "_wf_stage_journey" ? { [key]: "operation" } : null,
      }),
    );
    await stagePlannedWafeqJourney("actor", "org", "connection", request, root);
    expect(
      rpc.mock.calls.find(([fn]) => fn === "_wf_stage_journey")?.[1]._nodes[0].operation,
    ).toMatch(/^journey\.[a-f0-9]{64}\.create$/);
  });
});
describe("persisted simulation dependency identities", () => {
  it("reuses one successful dependency referenced from two fields", async () => {
    from.mockImplementation(() =>
      query([
        {
          id: "parent",
          simulation_state: "succeeded",
          simulation_result: { result: { documentId: "synthetic-parent" } },
        },
      ]),
    );
    const raw = {
      _dependency_bindings: [{ dependency: "parent" }, { dependency: "parent" }],
      contact: { $wf_dependency: "parent" },
      invoice: { $wf_dependency: "parent" },
    };
    expect(await resolveSimulationDependencies(raw)).toMatchObject({
      contact: "synthetic-parent",
      invoice: "synthetic-parent",
    });
  });
  it("reads the recovery result identity without confusing it with an operation ID", async () => {
    from.mockImplementation(() =>
      query([
        {
          id: "parent",
          simulation_state: "succeeded",
          simulation_result: { document_id: "synthetic-recovered" },
        },
      ]),
    );
    expect(
      await resolveSimulationDependencies({
        _dependency_bindings: [{ dependency: "parent" }],
        invoice: { $wf_dependency: "parent" },
      }),
    ).toMatchObject({ invoice: "synthetic-recovered" });
  });
  it("refuses unfinished dependency results", async () => {
    from.mockImplementation(() =>
      query([
        {
          id: "parent",
          simulation_state: "unknown",
          simulation_result: { documentId: "synthetic-uncertain" },
        },
      ]),
    );
    await expect(
      resolveSimulationDependencies({
        _dependency_bindings: [{ dependency: "parent" }],
      }),
    ).rejects.toThrow("dependencies_incomplete");
  });
});
