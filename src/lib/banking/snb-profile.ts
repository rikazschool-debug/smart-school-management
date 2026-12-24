import { hasC0Control } from "@/lib/text-controls";
import { z } from "zod";

export const SNB_ISD_SHA256 = "404514b42801f4668508301384a73c523b9eb23ee82e50247feed3a4fac4053d";
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !hasC0Control(value), "Control characters are not allowed");
/** Public configuration only. Unknown fields (including credentials) are rejected, never persisted as JSON. */
export const snbProfileSchema = z
  .object({
    profile: z.literal("snb-isd-7269"),
    transport: z.enum(["simulator", "bank-uat", "bank-production"]),
    corporateId: text(14),
    service: z.enum(["MT940", "MT942"]),
    identifier: z.string().max(20),
    schema: z.enum(["isd-table", "isd-mt942-sample"]),
    signingPart: z.enum(["root-value", "root-member"]),
    padding: z.enum(["RSASSA-PKCS1-v1_5", "RSA-PSS"]),
    pssSaltLength: z.number().int().min(0).max(64),
    maxDays: z.number().int().min(1).max(93),
    probeFrom: z.string().date(),
    probeTo: z.string().date(),
    sender: text(128),
    receiver: text(128),
    ackSender: text(128),
    ackReceiver: text(128),
    notificationIdentity: z.enum([
      "TransactionReference",
      "UTIReferenceNo",
      "CorpRefNumber",
      "UniqueRefNo",
    ]),
    statementIdentity: z.enum(["bankReference", "customerReference"]),
    statementReversalOriginal: z.enum(["bankReference", "customerReference"]),
    // A bank-confirmed exact original-reference field is mandatory for reversals; no amount/date inference.
    reversalField: z.enum([
      "TransactionReference",
      "UTIReferenceNo",
      "CorpRefNumber",
      "UniqueRefNo",
    ]),
    specificationConfirmed: z.boolean(),
    signingVectorConfirmed: z.boolean(),
    identityConfirmed: z.boolean(),
    notificationMtlsConfirmed: z.boolean(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.schema === "isd-mt942-sample" && p.service !== "MT942")
      ctx.addIssue({
        code: "custom",
        path: ["schema"],
        message: "هذا المخطط خاص بـ MT942",
      });
    if (p.statementIdentity === p.statementReversalOriginal)
      ctx.addIssue({
        code: "custom",
        path: ["statementReversalOriginal"],
        message: "مرجع الحركة الأصلية يجب أن يكون مختلفًا عن هوية حركة العكس",
      });
    const days = (Date.parse(p.probeTo) - Date.parse(p.probeFrom)) / 86400000 + 1;
    if (days < 1 || days > p.maxDays)
      ctx.addIssue({
        code: "custom",
        path: ["probeTo"],
        message: "فترة اختبار القراءة خارج الحد المعتمد",
      });
  });
export type SnbProfile = z.infer<typeof snbProfileSchema>;
/** Empty values deliberately remain incomplete until supplied/confirmed by the bank. No endpoint is invented. */
export function snbProfileDraft(environment: "test" | "production" = "test"): SnbProfile {
  const day = new Date().toISOString().slice(0, 10);
  return {
    profile: "snb-isd-7269",
    transport: environment === "production" ? "bank-production" : "bank-uat",
    corporateId: "",
    service: "MT940",
    identifier: "",
    schema: "isd-table",
    signingPart: "root-value",
    padding: "RSASSA-PKCS1-v1_5",
    pssSaltLength: 32,
    maxDays: 1,
    probeFrom: day,
    probeTo: day,
    sender: "",
    receiver: "",
    ackSender: "",
    ackReceiver: "",
    notificationIdentity: "TransactionReference",
    statementIdentity: "bankReference",
    statementReversalOriginal: "customerReference",
    reversalField: "UTIReferenceNo",
    specificationConfirmed: false,
    signingVectorConfirmed: false,
    identityConfirmed: false,
    notificationMtlsConfirmed: false,
  };
}
export function snbEvidenceMissing(p: SnbProfile): string[] {
  const missing: string[] = (
    [
      "specificationConfirmed",
      "signingVectorConfirmed",
      "identityConfirmed",
      "notificationMtlsConfirmed",
    ] as const
  ).filter((k) => !p[k]);
  for (const k of ["corporateId", "sender", "receiver", "ackSender", "ackReceiver"] as const)
    if (!p[k].trim()) missing.push(k);
  if (p.service === "MT940" && !p.identifier.trim()) missing.push("identifier");
  return missing;
}
export function bankPreset(code: string) {
  return code === "SNB"
    ? {
        kind: "api",
        auth_method: "snb_rsa_mtls",
        mtls_required: true,
        mtls_status: "awaiting_bank",
        token_url: "",
        scopes: "",
      }
    : null;
}
/** Upgrade an old SNB API editor draft only; nothing is persisted until the owner's explicit save. */
export function existingSnbDraft(c: {
  bank_code?: string;
  kind?: string;
  protocol_config?: unknown;
  environment?: "test" | "production";
}) {
  return c.bank_code === "SNB" &&
    c.kind === "api" &&
    (!c.protocol_config ||
      (typeof c.protocol_config === "object" && Object.keys(c.protocol_config).length === 0))
    ? { ...bankPreset("SNB")!, protocol_config: snbProfileDraft(c.environment) }
    : {};
}
/** Runtime origin is server-owned; the client cannot turn the callback into an arbitrary address. */
export function snbNotificationUrl(base: string, token: string) {
  const url = new URL(base);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(token)
  )
    throw new Error("snb_callback_refused");
  return `${url.origin}/api/public/bank/notify/${token}`;
}
