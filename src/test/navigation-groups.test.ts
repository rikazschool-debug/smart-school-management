import { describe, expect, it } from "vitest";
import { navigationGroups } from "@/lib/navigation-groups";
import { NAV_BY_ROLE, type NavKey } from "@/lib/roles";

describe("navigation grouping preserves authorized entries", () => {
  for (const [role, allowed] of Object.entries(NAV_BY_ROLE)) {
    it(`keeps exactly the authorized keys for ${role}`, () => {
      const keys = navigationGroups(allowed).flatMap((group) => group.keys);
      expect(keys.slice().sort()).toEqual([...new Set(allowed)].sort());
      expect(new Set(keys).size).toBe(keys.length);
    });
  }
  it("does not infer admissions access from permission to read students", () => {
    const keys = navigationGroups(["students", "guardians"]).flatMap((group) => group.keys);
    expect(keys).toEqual(["students", "guardians"]);
    expect(keys).not.toContain("admissions");
  });
  it("keeps the requested main order without losing additional workspaces", () => {
    const allowed: NavKey[] = [
      "home",
      "students",
      "courses",
      "health",
      "events",
      "admin",
      "communication",
      "results",
      "tags",
      "hr",
      "profile",
      "support",
    ];
    expect(navigationGroups(allowed).map((group) => group.keys[0])).toEqual([
      "home",
      "admin",
      "students",
      "courses",
      "health",
      "events",
      "communication",
      "results",
      "tags",
      "hr",
      "profile",
      "support",
    ]);
  });
  it("keeps family tools separate from staff administration", () => {
    const groups = navigationGroups(NAV_BY_ROLE.guardian);
    expect(groups.flatMap((group) => group.keys)).toContain("family_requests");
    expect(groups.flatMap((group) => group.keys)).not.toContain("academic");
    expect(groups.flatMap((group) => group.keys)).not.toContain("students");
  });
  it("keeps all supplied shared and delegated pages exactly once", () => {
    const allowed: NavKey[] = [
      "home",
      "school_home",
      "finance",
      "operations",
      "hr",
      "hr_training",
      "my_hr",
      "permissions",
      "procurement",
      "maintenance",
      "bus_maintenance",
      "org_docs",
      "health",
      "tags",
      "chat_settings",
      "hub_meetings",
      "hub_notices",
      "hub_circulars",
      "family_requests",
      "calls",
      "profile",
      "support",
    ];
    expect(
      navigationGroups(allowed)
        .flatMap((group) => group.keys)
        .sort(),
    ).toEqual([...allowed].sort());
  });
  it("puts the central dashboard first, then the school dashboard and schools for the group owner", () => {
    const groups = navigationGroups(NAV_BY_ROLE.org_owner);
    expect(groups[0]?.label).toBe("الرئيسية");
    expect(groups[0]?.keys).toEqual(
      ["home", "school_home", "schools"].filter((k) => NAV_BY_ROLE.org_owner.includes(k as NavKey)),
    );
    expect(groups[0]?.keys[0]).toBe("home");
  });
});

describe("supervision and school map placement", () => {
  it("lists supervision under educational affairs and the school map first in school administration", () => {
    const g = navigationGroups(["supervision", "org_docs", "school_map", "courses"]);
    expect(g.find((x) => x.label === "الشؤون التعليمية")?.keys).toContain("supervision");
    const admin = g.find((x) => x.label === "إدارة المدرسة")?.keys ?? [];
    expect(admin).toEqual(["school_map", "org_docs"]);
  });
});

describe("finance workspaces are main entries", () => {
  it("puts student accounts and custody & purchases in their own groups, not under «الموارد والخدمات»", () => {
    const groups = navigationGroups(["finance", "procurement", "hr"]);
    expect(groups.find((g) => g.label === "حسابات الطلاب")?.keys).toEqual(["finance"]);
    expect(groups.find((g) => g.label === "العهد والمشتريات")?.keys).toEqual(["procurement"]);
    expect(
      navigationGroups(["finance", "procurement"]).some((g) => g.label === "الموارد والخدمات"),
    ).toBe(false);
  });
});

describe("school requests remain independent authorized workspaces", () => {
  it("places parent requests then transport under students and admissions without duplication", () => {
    const groups = navigationGroups(["admissions", "family_requests", "transport", "bus_fleet"]);
    expect(groups.find((g) => g.keys.includes("family_requests"))?.keys).toEqual([
      "admissions",
      "family_requests",
      "transport",
    ]);
    expect(groups.flatMap((g) => g.keys).sort()).toEqual([
      "admissions",
      "bus_fleet",
      "family_requests",
      "transport",
    ]);
  });
  it("never adds transport to an account authorized only for parent requests", () => {
    expect(navigationGroups(["family_requests"]).flatMap((g) => g.keys)).toEqual([
      "family_requests",
    ]);
  });
  it("places parent requests directly after admissions before the student directory", () => {
    expect(
      navigationGroups(["students", "guardians", "family_requests", "admissions", "transport"])[0]
        ?.keys,
    ).toEqual(["admissions", "family_requests", "transport", "students", "guardians"]);
  });
  it("keeps the requested school menu order regardless of the supplied role order", () => {
    expect(
      navigationGroups(["guardians", "transport", "students", "admissions", "family_requests"])[0]
        ?.keys,
    ).toEqual(["admissions", "family_requests", "transport", "students", "guardians"]);
  });
});
