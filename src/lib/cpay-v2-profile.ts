import { z } from "zod";
const field = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}(?:\.[A-Za-z][A-Za-z0-9_]{0,63}){0,3}$/)
  .refine((s) => !s.split(".").some((k) => ["constructor", "prototype", "__proto__"].includes(k)));
const type = z.string().regex(/^[1-9][0-9]{0,4}$/);
export const cpayReplySchema = z
  .object({
    methodsMessage: type,
    orderMessage: type,
    methodsPath: field,
    methodIdPath: field,
    orderPath: field,
    linkPath: field,
  })
  .strict()
  .refine((p) => p.methodsMessage !== p.orderMessage && p.orderPath !== p.linkPath);
export const cpayOrderProfile = z
  .object({
    invoiceTypeId: z.number().int().positive().safe(),
    methodId: z.number().int().positive().safe(),
    replies: cpayReplySchema,
  })
  .strict();
export type CpayOrderProfile = z.infer<typeof cpayOrderProfile>;
