import { describe, expect, it } from "vitest";
import { sanadIdentity } from "@/lib/sanad-identity";

describe("Sanad server-owned identity", () => {
  it("derives the displayed role from actual active membership rows", () => {
    expect(sanadIdentity([{ role: "teacher" }])).toEqual({
      roles: ["teacher"],
      staff: true,
      roleLabel: "المعلم",
    });
    expect(sanadIdentity([{ role: "guardian" }])).toEqual({
      roles: ["guardian"],
      staff: false,
      roleLabel: "ولي الأمر",
    });
  });
  it("has no request-label input and keeps family mode for guardian/student memberships", () => {
    const result = sanadIdentity([{ role: "student" }, { role: "guardian" }, { role: "guardian" }]);
    expect(result.staff).toBe(false);
    expect(result.roleLabel).toBe("الطالب، ولي الأمر");
    expect(result).not.toHaveProperty("requestedRole");
  });
});
