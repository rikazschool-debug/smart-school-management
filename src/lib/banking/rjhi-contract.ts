import { z } from "zod";
import { BankAdapterError, type NotificationInput, type SecretKind } from "./types";

/** Rikaz-only lab data, NOT Al Rajhi JSON/XML, API, authentication or Open Banking specifications. */
export const RJHI_FIXTURE_SCHEMA = "rikaz-rjhi-fixture-v1" as const;
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  });
const id = z.string().min(1).max(120);
export const rjhiFixtureTxnSchema = z
  .object({
    bankTxnId: id.optional(),
    bankRef: id.optional(),
    amount: z
      .string()
      .regex(/^\d{1,12}\.\d{2}$/)
      .refine((s) => /^\d{1,12}\.\d{2}$/.test(s) && BigInt(s.replace(".", "")) > 0n),
    direction: z.enum(["in", "out", "reversal", "return"]),
    currency: z.string().regex(/^[A-Z]{3}$/),
    account: z
      .object({
        iban: z.string().min(1).max(34),
        accountNumber: z.string().min(1).max(34),
      })
      .strict(),
    valueDate: date,
    description: z.string().max(1000).optional(),
    reversalOfBankTxnId: id.optional(),
  })
  .strict()
  .refine((t) => !["reversal", "return"].includes(t.direction) || Boolean(t.reversalOfBankTxnId));
export type RjhiFixtureTxn = z.infer<typeof rjhiFixtureTxnSchema>;
export const rjhiFixtureNotificationSchema = z
  .object({
    schema: z.literal(RJHI_FIXTURE_SCHEMA),
    deliveryId: z.string().min(1).max(128),
    transactions: z.array(rjhiFixtureTxnSchema).min(1).max(500),
  })
  .strict();
export const rjhiFixturePageSchema = z
  .object({
    schema: z.literal(RJHI_FIXTURE_SCHEMA),
    accountRef: z.string().min(1).max(34),
    transactions: z.array(rjhiFixtureTxnSchema).max(500),
    nextCursor: z.string().min(1).max(4096).optional(),
  })
  .strict();
export const rjhiFixtureDetailSchema = z
  .object({
    schema: z.literal(RJHI_FIXTURE_SCHEMA),
    transaction: rjhiFixtureTxnSchema.nullable(),
  })
  .strict();
export function parseRjhiFixture<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BankAdapterError("invalid_payload", false);
  return result.data;
}
export type RjhiLabRequest = {
  operation: "statements" | "transactions" | "details";
  accountRef: string;
  from?: string;
  to?: string;
  cursor?: string;
  transactionId?: string;
};
export interface RjhiIsolatedContract {
  mode: "isolated";
  schema: typeof RJHI_FIXTURE_SCHEMA;
  accounts: readonly {
    iban: string;
    accountNumber: string;
    currency: string;
  }[];
  maxWindowDays: number;
  /** Selected lab requirements only, never a guessed bank authentication method. */
  requiredSecrets: readonly SecretKind[];
  verify(input: NotificationInput): Promise<boolean>;
  read(request: RjhiLabRequest, signal?: AbortSignal): Promise<unknown>;
  probe: { accountRef: string; from: string; to: string };
}
