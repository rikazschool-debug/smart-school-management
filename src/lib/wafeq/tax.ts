import type { JsonRow } from "./financial";

export const PRIVATE_EDUCATION_CITIZEN_REASON = "VATEX-SA-EDU";
export const PRIVATE_EDUCATION_CITIZEN_RATE = "Zero-Rated Domestic Sales";
export const TAX_SCHEMA_VERSION = 2;

export type TaxDecision = {
  treatment: "private_education_citizen" | "general_service";
  taxRateId: string;
  exemptionReason?: string;
  mappingId: string;
  mappingRevision: number;
  citizenship: "saudi" | "non_saudi" | "unverified";
  identityVerifiedAt: string;
  legalBasis: "ZATCA_PRIVATE_EDUCATION_2026_2" | "APPROVED_SERVICE_MAPPING";
};

/** Resolves one line from verified source facts and an explicitly approved school/service mapping. */
export function resolveSourceTax(
  source: JsonRow,
  service: JsonRow,
  customerType: unknown,
): { decision?: TaxDecision | undefined; blockers: string[] } {
  const blockers: string[] = [];
  if (service["tax_schema_version"] !== TAX_SCHEMA_VERSION)
    return { blockers: ["tax_mapping_v2_required"] };
  if (source["kind"] === "transport" || String(source["kind"] ?? "").startsWith("extra:")) {
    const taxRateId = String(service["tax_rate_id"] ?? "");
    if (!taxRateId) return { blockers: ["general_tax_mapping_required"] };
    return {
      blockers: [],
      decision: {
        treatment: "general_service",
        taxRateId,
        ...(service["general_exemption_reason"]
          ? { exemptionReason: String(service["general_exemption_reason"]) }
          : {}),
        mappingId: String(service["_mapping_id"] ?? ""),
        mappingRevision: Number(service["_mapping_revision"] ?? 0),
        citizenship: "unverified",
        identityVerifiedAt: "",
        legalBasis: "APPROVED_SERVICE_MAPPING",
      },
    };
  }
  const citizenship = String(source["tax_citizenship"] ?? "");
  const verifiedAt = String(source["tax_identity_verified_at"] ?? "");
  if (
    !["saudi", "non_saudi"].includes(citizenship) ||
    source["tax_identity_verified"] !== true ||
    !verifiedAt
  ) {
    return { blockers: ["tax_identity_verification_required"] };
  }
  const generalRate = String(service["tax_rate_id"] ?? "");
  if (!generalRate) blockers.push("general_tax_mapping_required");
  const citizenEducation =
    source["kind"] === "tuition" && citizenship === "saudi" && customerType !== "sponsor";
  let decision: TaxDecision | undefined;
  if (citizenEducation) {
    const taxRateId = String(service["citizen_tax_rate_id"] ?? "");
    if (!taxRateId) blockers.push("citizen_education_tax_mapping_required");
    if (service["citizen_exemption_reason"] !== PRIVATE_EDUCATION_CITIZEN_REASON)
      blockers.push("citizen_education_reason_required");
    if (taxRateId && service["citizen_exemption_reason"] === PRIVATE_EDUCATION_CITIZEN_REASON)
      decision = {
        treatment: "private_education_citizen",
        taxRateId,
        exemptionReason: PRIVATE_EDUCATION_CITIZEN_REASON,
        mappingId: String(service["_mapping_id"] ?? ""),
        mappingRevision: Number(service["_mapping_revision"] ?? 0),
        citizenship: "saudi",
        identityVerifiedAt: verifiedAt,
        legalBasis: "ZATCA_PRIVATE_EDUCATION_2026_2",
      };
  } else if (generalRate)
    decision = {
      treatment: "general_service",
      taxRateId: generalRate,
      ...(service["general_exemption_reason"]
        ? { exemptionReason: String(service["general_exemption_reason"]) }
        : {}),
      mappingId: String(service["_mapping_id"] ?? ""),
      mappingRevision: Number(service["_mapping_revision"] ?? 0),
      citizenship: citizenship as "saudi" | "non_saudi",
      identityVerifiedAt: verifiedAt,
      legalBasis: "APPROVED_SERVICE_MAPPING",
    };
  return { decision, blockers };
}

/** The internal snapshot is persisted with the operation and removed before any provider request. */
export function taxSnapshot(decision: TaxDecision): JsonRow {
  return {
    ...decision,
    capturedBy: "rikaz_tax_resolver_v2",
    providerWrite: false,
  };
}

export function isPrivateEducationRate(reference: JsonRow): boolean {
  const payload =
    reference["payload"] && typeof reference["payload"] === "object"
      ? (reference["payload"] as JsonRow)
      : reference;
  return (
    payload["name"] === PRIVATE_EDUCATION_CITIZEN_RATE &&
    payload["tax_type"] === "SALES" &&
    Number(payload["rate"]) === 0
  );
}
