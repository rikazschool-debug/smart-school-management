import { describe, expect, it } from "vitest";
import { sanadRequestError } from "../lib/sanad-request-error";

describe("Sanad transport refusal", () => {
  it.each([{ status: 401 }, { statusCode: 401 }, new Error("Unauthorized")])(
    "distinguishes missing/expired session",
    (error) => {
      expect(sanadRequestError(error)).toContain("جلسة الدخول");
    },
  );
  it("distinguishes HTTP access refusal", () => {
    expect(sanadRequestError({ status: 403 })).toContain("رُفض الوصول");
  });
  it("does not expose arbitrary server error text", () => {
    const message = sanadRequestError(new Error("secret private response"));
    expect(message).toContain("تعذر الوصول");
    expect(message).not.toContain("secret");
  });
});
