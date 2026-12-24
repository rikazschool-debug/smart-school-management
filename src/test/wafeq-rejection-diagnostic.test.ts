import { describe, expect, it } from "vitest";
import { rejectionDiagnostic } from "@/lib/wafeq-transport.server";
const sent = {
  contact: "co_1",
  notes: "x",
  custom_fields: { "اسم ولي الأمر": "أ" },
  line_items: [
    {
      tax_rate: "tax_1",
      tax_exemption_reason: "VATEX-SA-EDU",
      unit_amount: 1000,
    },
  ],
  _tax_snapshot: {},
};
describe("Wafeq rejection diagnostic", () => {
  it("names the rejected invoice fields, including line fields, without provider prose", () => {
    const d = rejectionDiagnostic(
      JSON.stringify({
        code: "validation_error",
        line_items: [
          {
            tax_exemption_reason: ["This code is not offered by the rate secret-text"],
          },
        ],
        custom_fields: { "اسم ولي الأمر": ["bad"] },
      }),
      sent,
    );
    expect(d).toEqual({
      code: "validation_error",
      fields: ["custom_fields", "line_items", "line_items.tax_exemption_reason"],
    });
    expect(JSON.stringify(d)).not.toContain("secret-text");
  });
  it("reads field errors nested under errors and ignores fields the request never sent", () => {
    expect(
      rejectionDiagnostic(
        JSON.stringify({
          errors: { contact: ["x"], password: ["y"], _tax_snapshot: ["z"] },
        }),
        sent,
      ).fields,
    ).toEqual(["contact"]);
  });
  it("keeps payment field names working and drops unknown codes", () => {
    expect(
      rejectionDiagnostic(JSON.stringify({ code: "some long prose code", amount: ["x"] }), {
        amount: 500,
        currency: "SAR",
      }),
    ).toEqual({ code: null, fields: ["amount"] });
  });
});
