import { expect, it } from "vitest";
import { branchVerification, ORIGINAL_BRANCH_MAP, usableBranchLink } from "@/lib/wafeq-phase1";

const org = "org_jCBmR86vFM3esU";
const branches = [
  { external_id: "br_EzCPeqNu7EVPLympkWD7WH" },
  { external_id: "br_PXkHQUgRqcUirChVrviAuL" },
  { external_id: "br_FfTzYcDxGLzNWWFKPraxUT" },
  { external_id: "br_Sk6MtzZAjvE8SAgjGBejj2" },
];
const connection = {
  id: "c",
  status: "connected",
  last_test_ok: true,
  wafeq_organization_id: org,
};
const link = {
  connection_id: "c",
  branch_id: branches[0]!.external_id,
  approved: true,
  effective_from: "2026-12-14",
};
it("verifies all four real organization-specific IDs instead of reusing the original map", () => {
  const proof = branchVerification(org, branches);
  expect(proof.every((b) => b.verified)).toBe(true);
  expect(proof.map((b) => b.id)).toEqual(branches.map((b) => b.external_id));
  expect(proof.every((b) => !ORIGINAL_BRANCH_MAP.some((o) => o.id === String(b.id)))).toBe(true);
});
it("does not transfer verified IDs or guess a missing branch in another organization", () => {
  expect(branchVerification("another-org", branches).every((b) => !b.verified)).toBe(true);
  expect(
    branchVerification(org, branches.slice(0, 3)).find((b) => b.code === "QAN")?.verified,
  ).toBe(false);
});
it("uses only current verified active links and leaves historical links unchanged", () => {
  expect(usableBranchLink(link, connection, branches, "2026-12-15")).toBe(true);
  const original = structuredClone(link);
  for (const changed of [
    { cancelled_at: "2026-12-15" },
    { approved: false },
    { connection_id: "other" },
    { branch_id: "missing" },
    { effective_to: "2026-12-14" },
    { effective_from: "2026-12-16" },
  ]) {
    expect(usableBranchLink({ ...link, ...changed }, connection, branches, "2026-12-15")).toBe(
      false,
    );
  }
  expect(link).toEqual(original);
});
it("does not use links while organization identity or connection verification is absent", () => {
  expect(
    usableBranchLink(link, { ...connection, wafeq_organization_id: null }, branches, "2026-12-15"),
  ).toBe(false);
  expect(
    usableBranchLink(link, { ...connection, last_test_ok: false }, branches, "2026-12-15"),
  ).toBe(false);
  expect(
    usableBranchLink(link, connection, [{ ...branches[0], is_active: false }], "2026-12-15"),
  ).toBe(false);
});
