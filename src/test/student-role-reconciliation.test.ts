import { expect, it } from "vitest";
import { attTabsWith, canApproveAttendanceWith } from "@/lib/roles";

it("no role-based approval before effective permissions have loaded", () => {
  for (const role of ["vice_principal", "student_affairs", "counselor", "principal"] as const) {
    expect(canApproveAttendanceWith(role)).toBe(false);
  }
  expect(canApproveAttendanceWith("org_owner")).toBe(true);
});
it("vice attendance opens only with independent effective grants", () => {
  expect(attTabsWith("vice_principal", {})).toEqual([]);
  expect(attTabsWith("vice_principal", { "attendance.view": true })).toEqual(["today", "records"]);
  expect(canApproveAttendanceWith("vice_principal", { "attendance.view": true })).toBe(false);
  expect(canApproveAttendanceWith("vice_principal", { "attendance.approve": true })).toBe(true);
});
it("denied attendance does not retain student-affairs read or approval controls", () => {
  const tabs = attTabsWith("student_affairs", {});
  for (const tab of ["today", "records", "followup", "cards", "pickups", "gate", "calls"] as const)
    expect(tabs).not.toContain(tab);
  expect(canApproveAttendanceWith("student_affairs", {})).toBe(false);
});
it("counselor follow-up does not imply approval or access to pickup decisions", () => {
  expect(attTabsWith("counselor", { "attendance.follow": true })).toEqual([
    "today",
    "records",
    "followup",
  ]);
  expect(canApproveAttendanceWith("counselor", { "attendance.follow": true })).toBe(false);
});
it("effective multi-role grant is honored without switching the displayed role", () => {
  expect(attTabsWith("vice_principal", { "attendance.approve": true })).toContain("pickups");
  expect(canApproveAttendanceWith("vice_principal", { "attendance.approve": false })).toBe(false);
});
