import { describe, expect, it } from "vitest";
import { replyPayload, responseState, transportPrice } from "@/lib/continuation";
describe("child continuation preferences", () => {
  it("keeps a nonresponding child distinct from declining", () => {
    expect(responseState(null)).toBe("unanswered");
    expect(responseState({ choice: "leave" })).toBe("leave");
  });
  it("declining continuation removes all transport and destination choices", () => {
    expect(replyPayload("leave", "round_trip", "school-b", "", "A", "B")).toMatchObject({
      transport_type: "none",
      destination_school_id: null,
      outbound_point: null,
      return_point: null,
      reason: null,
    });
  });
  it("outbound-only does not persist a return point", () => {
    expect(replyPayload("stay", "outbound", "", "", " A ", "B")).toMatchObject({
      outbound_point: "A",
      return_point: null,
    });
  });
  it("return-only does not persist an outbound point", () => {
    expect(replyPayload("stay", "return", "", "", "A", " B ")).toMatchObject({
      outbound_point: null,
      return_point: "B",
    });
  });
  it("round trip retains independent points", () => {
    expect(replyPayload("transfer", "round_trip", "school-b", "", "A", "B")).toMatchObject({
      destination_school_id: "school-b",
      outbound_point: "A",
      return_point: "B",
    });
  });
  it("no subscription persists neither direction", () => {
    expect(replyPayload("stay", "none", "", "", "A", "B")).toMatchObject({
      outbound_point: null,
      return_point: null,
    });
  });
  it("missing transport price is not a configured zero price", () => {
    expect(transportPrice([], "outbound")).toBeNull();
    expect(
      transportPrice([{ transport_type: "outbound", term1: 0, term2: 0 }], "outbound"),
    ).toMatchObject({ term1: 0, term2: 0 });
  });
});
