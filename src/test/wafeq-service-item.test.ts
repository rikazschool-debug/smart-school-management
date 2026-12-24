import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { decideServiceItem } from "@/lib/wafeq-service-item.server";
const school = "s1",
  year = "y1",
  conn = { organization: "org_1", revision: 1 };
const source = { kind: "tuition", school_id: school, year_id: year };
const link = {
  school_id: school,
  year_id: year,
  kind: "tuition",
  stage_id: "st1",
  grade_id: "g2",
  approved: true,
  sku: "DHG-TUI-EARLY-02",
  wafeq_item_id: "itm_grade2",
  wafeq_organization_id: "org_1",
  connection_revision: 1,
};
const items = [
  {
    external_id: "itm_grade2",
    removed_at: null,
    payload: { sku: "DHG-TUI-EARLY-02", is_active: true },
  },
  {
    external_id: "itm_old",
    removed_at: "2026-12-15T12:32:04Z",
    payload: { sku: "" },
  },
];
describe("service item on a worker-sent invoice", () => {
  it("uses the approved item of the student grade instead of the general mapping item", () => {
    expect(
      decideServiceItem(
        source,
        "itm_old",
        { stage_id: "st1", grade_id: "g2" },
        [link],
        conn,
        items,
      ),
    ).toMatchObject({ itemId: "itm_grade2", blockers: [] });
  });
  it("holds the invoice when the grade has no approved link, the link is a draft, or the item left Wafeq", () => {
    expect(
      decideServiceItem(source, "itm_old", { stage_id: "st1", grade_id: "g9" }, [link], conn, items)
        .blockers,
    ).toEqual(["service_item_binding_required"]);
    expect(
      decideServiceItem(
        source,
        "itm_old",
        { stage_id: "st1", grade_id: "g2" },
        [{ ...link, approved: false }],
        conn,
        items,
      ).blockers,
    ).toEqual(["service_item_binding_required"]);
    expect(
      decideServiceItem(source, "itm_old", { stage_id: "st1", grade_id: "g2" }, [link], conn, [
        { ...items[0]!, removed_at: "2026-12-17" },
      ]).blockers,
    ).toEqual(["service_item_binding_required"]);
    expect(decideServiceItem(source, "itm_old", null, [link], conn, items).blockers).toEqual([
      "service_item_binding_required",
    ]);
  });
  it("binds transport by the recorded transport type and holds it when that type has no approved item", () => {
    const bus = {
      ...link,
      kind: "transport",
      stage_id: null,
      grade_id: null,
      source_transport_type: "two_way",
      sku: "DHG-TRN-RT-BASE",
      wafeq_item_id: "itm_bus",
    };
    const busItems = [
      ...items,
      {
        external_id: "itm_bus",
        removed_at: null,
        payload: { sku: "DHG-TRN-RT-BASE" },
      },
    ];
    expect(
      decideServiceItem(
        { ...source, kind: "transport", transport: { type: "two_way" } },
        "itm_old",
        null,
        [bus],
        conn,
        busItems,
      ),
    ).toMatchObject({ itemId: "itm_bus", blockers: [] });
    expect(
      decideServiceItem(
        { ...source, kind: "transport", transport: { type: "one_way" } },
        "itm_old",
        null,
        [bus],
        conn,
        busItems,
      ).blockers,
    ).toEqual(["service_item_binding_required"]);
  });
  it("holds an invoice whose mapping item was removed from Wafeq when no grade link exists", () => {
    expect(decideServiceItem(source, "itm_old", null, [], conn, items).blockers).toEqual([
      "service_item_removed",
    ]);
  });
  it("leaves a mapping item untouched when Wafeq still has it or it was never read", () => {
    expect(
      decideServiceItem({ ...source, kind: "transport" }, "itm_grade2", null, [link], conn, items),
    ).toEqual({ blockers: [] });
    expect(decideServiceItem(source, "itm_unknown", null, [], conn, items)).toEqual({
      blockers: [],
    });
  });
});
