import { describe, expect, it } from "vitest";
import { extraFeeMapping, mappedExtraItemProof } from "@/lib/wafeq-phase2-services";

describe("phase-two extra-fee invoice sources", () => {
  it("reuses the approved per-type mapping for the actual uniform fee instead of requiring a workbook course link", () => {
    expect(extraFeeMapping("DHG", "الزي المدرسي")).toEqual({
      mode: "approved-mapping",
      sku: null,
    });
    expect(
      mappedExtraItemProof(
        { id: "itm_oQfWDYwGEPUPBDPfpRBnPa", is_active: true },
        "itm_oQfWDYwGEPUPBDPfpRBnPa",
      ),
    ).toEqual({ itemId: "itm_oQfWDYwGEPUPBDPfpRBnPa" });
  });

  it("keeps the two approved courses on their exact workbook bindings", () => {
    expect(extraFeeMapping("DHB", "دورة التحصيلي")).toEqual({
      mode: "workbook",
      sku: "DHB-COURSE-ACH",
    });
    expect(extraFeeMapping("DHB", "دورة القدرات")).toEqual({
      mode: "workbook",
      sku: "DHB-COURSE-APT",
    });
  });

  it("refuses missing, inactive or different provider items without guessing another item", () => {
    expect(mappedExtraItemProof(undefined, "itm_oQfWDYwGEPUPBDPfpRBnPa").blocker).toBeTruthy();
    expect(
      mappedExtraItemProof(
        { id: "itm_oQfWDYwGEPUPBDPfpRBnPa", is_active: false },
        "itm_oQfWDYwGEPUPBDPfpRBnPa",
      ).blocker,
    ).toBeTruthy();
    expect(
      mappedExtraItemProof({ id: "itm_other", is_active: true }, "itm_oQfWDYwGEPUPBDPfpRBnPa")
        .blocker,
    ).toBeTruthy();
    expect(
      mappedExtraItemProof({ id: "itm_oQfWDYwGEPUPBDPfpRBnPa", is_active: true }, "").blocker,
    ).toBeTruthy();
  });
});
