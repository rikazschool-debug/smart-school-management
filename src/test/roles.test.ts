import { describe, expect, it } from "vitest";
import {
  NAV_BY_ROLE,
  attTabs,
  canCreateGroup,
  canCreateTask,
  canEditSchedule,
  canManageAcademic,
  canManageUsers,
  canOrganizeMeeting,
  canScanAttendance,
  commTabs,
  invitableRoles,
  type Role,
  scheduleTabs,
  scheduleLabel,
  seesStaffDirectory,
  teachersLabel,
} from "@/lib/roles";
import { usesSchoolAppearance } from "@/lib/workspace-appearance";
const ALL = Object.keys(NAV_BY_ROLE) as Role[];
it("keeps the existing appearance for the organization and platform owners only", () => {
  expect(ALL.filter((role) => !usesSchoolAppearance(role)).sort()).toEqual([
    "org_owner",
    "platform_admin",
  ]);
});
it("homework authoring includes the verified owner override but not observer roles", async () => {
  const { canAuthorHomework } = await import("@/lib/roles");
  expect(ALL.filter(canAuthorHomework).sort()).toEqual(["org_owner", "platform_admin", "teacher"]);
});
it("both owners can open collaboration inside school administration", async () => {
  const { ownerSection, ownerSectionNav } = await import("@/lib/roles");
  expect(NAV_BY_ROLE.platform_admin).toContain("collaboration");
  expect(NAV_BY_ROLE.org_owner).toContain("collaboration");
  expect(ownerSection("/app/collaboration")).toBe("school_admin");
  expect(ownerSectionNav("school_admin", NAV_BY_ROLE.org_owner)).toContain("collaboration");
  expect(NAV_BY_ROLE.guardian).not.toContain("collaboration");
  expect(NAV_BY_ROLE.student).not.toContain("collaboration");
});

describe("attendance roles", () => {
  it("only the owner and principal see attendance settings", () => {
    expect(ALL.filter((r) => attTabs(r).includes("settings")).sort()).toEqual([
      "org_owner",
      "principal",
    ]);
  });
  it("security runs the gate but never settings or cards; counselor only reads", () => {
    expect(attTabs("security")).toContain("gate");
    expect(attTabs("security")).not.toContain("settings");
    expect(attTabs("security")).not.toContain("cards");
    expect(attTabs("counselor")).toEqual(["today", "records", "followup"]);
  });
  it("teachers only see preparation requests; families use the exit page, never the gate", () => {
    expect(attTabs("teacher")).toEqual(["lessons", "pickups"]);
    expect(NAV_BY_ROLE.guardian).toContain("pickup");
    expect(NAV_BY_ROLE.guardian).not.toContain("attendance");
    expect(NAV_BY_ROLE.student).not.toContain("attendance");
  });
});

describe("role rules", () => {
  it("nobody can invite an org owner", () => {
    for (const r of Object.keys(NAV_BY_ROLE) as (keyof typeof NAV_BY_ROLE)[])
      expect(invitableRoles(r)).not.toContain("org_owner");
  });
  it("only the organization owner can invite (principal, student affairs and platform admin cannot)", () => {
    for (const r of ALL) if (r !== "org_owner") expect(invitableRoles(r)).toEqual([]);
    expect(invitableRoles("org_owner")).toContain("principal");
  });
  it("users and roles page is for the organization owner only", () => {
    for (const r of ALL) expect(NAV_BY_ROLE[r].includes("members")).toBe(r === "org_owner");
    expect(ALL.filter(canManageUsers)).toEqual(["org_owner"]);
  });
  it("only the owner and the principal can create manual groups", () => {
    expect(ALL.filter(canCreateGroup).sort()).toEqual(["org_owner", "principal"]);
  });
  it("teachers cannot invite anyone", () => {
    expect(invitableRoles("teacher")).toEqual([]);
  });
  it("counselor gets guidance and gifted care without opening them to nurse or security", () => {
    expect(NAV_BY_ROLE.counselor).toEqual([
      "home",
      "attendance",
      "admin",
      "duties",
      "meetings",
      "events",
      "communication",
      "notifications",
      "family_visits",
      "collaboration",
      "student_guidance",
      "gifted_care",
    ]);
    expect(NAV_BY_ROLE.nurse).toEqual([
      "home",
      "health",
      "admin",
      "duties",
      "meetings",
      "events",
      "communication",
      "notifications",
      "family_visits",
      "collaboration",
    ]);
    expect(NAV_BY_ROLE.security).toEqual([
      "home",
      "attendance",
      "station",
      "admin",
      "duties",
      "meetings",
      "events",
      "communication",
      "notifications",
      "family_visits",
      "collaboration",
    ]);
  });
  it("students get their own chats only — no circulars, groups or management; class groups live in the classroom", () => {
    expect(commTabs("student")).toEqual(["inbox", "archive"]);
    expect(commTabs("student")).not.toContain("circulars");
    expect(commTabs("student")).not.toContain("manage");
    for (const r of ["teacher", "guardian", "principal", "org_owner"] as const)
      expect(commTabs(r)).not.toContain("classes");
  });
  it("only managers get the communication admin tab", () => {
    expect(commTabs("principal")).toContain("manage");
    for (const r of ["teacher", "guardian", "dept_head", "supervisor", "student_affairs"] as const)
      expect(commTabs(r)).not.toContain("manage");
  });
  it("duties, meetings and events (unified calendar): every staff role; duties/meetings never for students, families or platform admin", () => {
    for (const r of [
      "principal",
      "vice_principal",
      "dept_head",
      "supervisor",
      "student_affairs",
      "teacher",
      "counselor",
      "nurse",
      "security",
    ] as const)
      for (const k of ["duties", "meetings", "events"] as const)
        expect(NAV_BY_ROLE[r]).toContain(k);
    for (const r of ["student", "guardian", "platform_admin"] as const)
      for (const k of ["duties", "meetings"] as const) expect(NAV_BY_ROLE[r]).not.toContain(k);
    for (const r of Object.keys(NAV_BY_ROLE) as (keyof typeof NAV_BY_ROLE)[])
      expect(NAV_BY_ROLE[r] as string[]).not.toContain("calendar");
    expect(NAV_BY_ROLE.org_owner).toContain("admin");
  });
  it("owner sees every school section, duties included (prompt-385)", () => {
    for (const k of [
      "meetings",
      "events",
      "duties",
      "classrooms",
      "homework",
      "attendance",
      "pickup",
      "station",
      "health",
      "results",
    ] as const)
      expect(NAV_BY_ROLE.org_owner).toContain(k);
  });
  it("staff meetings tab in communication never shows for students or guardians", () => {
    expect(commTabs("student")).not.toContain("meetings");
    expect(commTabs("guardian")).not.toContain("meetings");
    for (const r of ["teacher", "principal", "org_owner", "nurse"] as const)
      expect(commTabs(r)).toContain("meetings");
  });
  it("one «الجدول المدرسي» link; only the principal level gets the build/substitutes/settings tabs, others see «جدولي»", () => {
    for (const r of [
      "teacher",
      "student",
      "guardian",
      "dept_head",
      "supervisor",
      "student_affairs",
    ] as const) {
      expect(scheduleTabs(r)).toEqual([]);
      expect(scheduleLabel(r)).toBe("جدولي");
      expect(NAV_BY_ROLE[r]).toContain("schedule");
    }
    for (const r of ["principal", "org_owner"] as const)
      expect(scheduleTabs(r)).toEqual(["timetable", "subs", "settings"]);
    for (const r of Object.keys(NAV_BY_ROLE) as (keyof typeof NAV_BY_ROLE)[])
      expect(
        NAV_BY_ROLE[r].filter(
          (k) => (k as string) === "schoolday" || (k as string) === "substitutions",
        ),
      ).toEqual([]);
  });
});

describe("staff scope rules (package next, item 1)", () => {
  it("vice has section setup without granting central academic or timetable management", () => {
    expect(ALL.filter(canManageAcademic).sort()).toEqual([
      "org_owner",
      "platform_admin",
      "principal",
    ]);
    expect(canEditSchedule("vice_principal")).toBe(false);
    expect(NAV_BY_ROLE.vice_principal).toContain("academic");
  });
  it("the vice views the published timetable and keeps daily substitutes, without settings", () => {
    expect(scheduleTabs("vice_principal")).toEqual(["timetable", "subs"]);
    expect(scheduleLabel("vice_principal")).toBe("الجدول المدرسي");
  });
  it("card scanning and the scanning station are for the gate account only", () => {
    expect(ALL.filter(canScanAttendance)).toEqual(["security"]);
    expect(ALL.filter((r) => NAV_BY_ROLE[r].includes("station")).sort()).toEqual([
      "org_owner",
      "security",
    ]); // owner sees every section (prompt-385)
  });
  it("tasks: principal, vice and supervisor create; meetings: principal and owner organize", () => {
    expect(ALL.filter(canCreateTask).sort()).toEqual(["principal", "supervisor", "vice_principal"]);
    expect(ALL.filter(canOrganizeMeeting).sort()).toEqual(["org_owner", "principal"]);
  });
});

describe("owner shared pages keep the current section", () => {
  it("profile opened from HR stays in HR", async () => {
    const { ownerSection } = await import("@/lib/roles");
    expect(ownerSection("/app/profile", "hr")).toBe("hr");
    expect(ownerSection("/app/notifications", "finance")).toBe("finance");
    expect(ownerSection("/app/profile", null)).toBeNull();
    expect(ownerSection("/app/hr", "school_admin")).toBe("hr");
    // support is its own section with its own sub-menu, whatever section the owner came from
    expect(ownerSection("/app/support", "hr")).toBe("support");
    expect(ownerSection("/app/support", null)).toBe("support");
  });
});

describe("owner evaluation section", () => {
  it("evaluation and class visits open inside HR with HR's menu", async () => {
    const { ownerSection, ownerSectionNav, NAV_BY_ROLE } = await import("@/lib/roles");
    expect(ownerSection("/app/evaluation", "school_admin")).toBe("hr");
    expect(ownerSection("/app/visits", null)).toBe("hr");
    const nav = ownerSectionNav("hr", NAV_BY_ROLE.org_owner);
    expect(nav).toContain("hr_training");
    expect(nav).toContain("evaluation");
    expect(nav).not.toContain("academic");
    expect(nav).not.toContain("teachers");
    expect(ownerSectionNav("school_admin", NAV_BY_ROLE.org_owner)).not.toContain("evaluation");
  });
});

describe("hidden nav (batch 1)", () => {
  it("virtual classes and grades archive are hidden for every role", () => {
    for (const r of Object.keys(NAV_BY_ROLE) as Role[]) {
      expect(NAV_BY_ROLE[r]).not.toContain("virtual");
      expect(NAV_BY_ROLE[r]).not.toContain("grades");
    }
  });
});

describe("admissions under school administration", () => {
  it("admissions pages belong to the school administration section", async () => {
    const { ownerSection } = await import("@/lib/roles");
    expect(ownerSection("/app/admissions")).toBe("school_admin");
  });
});

describe("evaluation under HR for the owner", () => {
  it("evaluation and visits pages belong to the HR section", async () => {
    const { ownerSection, NAV_BY_ROLE: N } = await import("@/lib/roles");
    expect(ownerSection("/app/evaluation")).toBe("hr");
    expect(ownerSection("/app/visits")).toBe("hr");
    expect(N.principal).not.toContain("hr");
    expect(N.principal).toContain("evaluation");
  });
});

describe("guardian visits menu", () => {
  it("visits sit inside school administration for the owner and are open to staff and guardians, never students", async () => {
    const { ownerSection, ownerSectionNav, NAV_BY_ROLE: N } = await import("@/lib/roles");
    expect(ownerSection("/app/family-visits")).toBe("school_admin");
    expect(ownerSectionNav("school_admin", N.org_owner)).toContain("family_visits");
    for (const r of ["guardian", "principal", "vice_principal", "security", "teacher"] as const)
      expect(N[r]).toContain("family_visits");
    expect(N.student).not.toContain("family_visits");
  });
});

describe("events menu", () => {
  it("events sit inside school administration for the owner; principal, vice, guardian and student open it, the visits entry stays", async () => {
    const { ownerSection, ownerSectionNav, NAV_BY_ROLE: N } = await import("@/lib/roles");
    expect(ownerSection("/app/events")).toBe("school_admin");
    expect(ownerSectionNav("school_admin", N.org_owner)).toContain("events");
    expect(ownerSectionNav("school_admin", N.org_owner)).toContain("family_visits");
    for (const r of ["principal", "vice_principal", "guardian", "student"] as const)
      expect(N[r]).toContain("events");
    expect(N.teacher).toContain("events"); // personal calendar; event tabs still need evt_* perms
  });
});

describe("staff directory", () => {
  it("only the principal (and owner) get the unified teaching+administrative directory", () => {
    expect(ALL.filter((r) => seesStaffDirectory(r)).sort()).toEqual(["org_owner", "principal"]);
    expect(teachersLabel("principal")).toBe("الكادر التعليمي والإداري");
  });
  it("uses the unified menu label without granting the unified HR directory", () => {
    for (const role of ALL) {
      expect(teachersLabel(role)).toBe(
        role === "teacher" ? "الكادر التعليمي" : "الكادر التعليمي والإداري",
      );
    }
    expect(seesStaffDirectory("vice_principal")).toBe(false);
    expect(seesStaffDirectory("teacher")).toBe(false);
  });
});

describe("owner finance section «المالية والمحاسبة»", () => {
  it("student accounts first, then custody & procurement, in one side menu", async () => {
    const { ownerSection, ownerSectionNav, NAV_BY_ROLE: N } = await import("@/lib/roles");
    expect(ownerSection("/app/procurement")).toBe("finance");
    expect(ownerSection("/app/finance")).toBe("finance");
    const nav = ownerSectionNav("finance", N.org_owner);
    expect(nav.indexOf("finance")).toBeGreaterThanOrEqual(0);
    expect(nav.indexOf("finance")).toBeLessThan(nav.indexOf("procurement"));
  });
  it("transport and properties menus follow the requested order", async () => {
    const { ownerSectionNav, NAV_BY_ROLE: N } = await import("@/lib/roles");
    const ops = ownerSectionNav("operations", N.org_owner).filter((k) =>
      ["bus_fleet", "bus_maintenance", "transport"].includes(k),
    );
    expect(ops).toEqual(["bus_fleet", "bus_maintenance", "transport"]);
    const pr = ownerSectionNav("maintenance", N.org_owner).filter((k) =>
      ["properties", "maintenance"].includes(k),
    );
    expect(pr).toEqual(["properties", "maintenance"]);
  });
});

describe("finance landing", () => {
  it("has no side menu, like the owner home", async () => {
    const { ownerSection } = await import("@/lib/roles");
    expect(ownerSection("/app/accounting", "finance")).toBeNull();
  });
});
