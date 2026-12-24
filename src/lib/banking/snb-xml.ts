import { XMLParser, XMLValidator, XMLBuilder } from "fast-xml-parser";
import { BankAdapterError } from "./types";
import { MAX_NOTIFICATION_BYTES } from "./inbound";

/** Strict bounded XML tree. No numeric coercion, entity declarations, attributes or namespace rewriting. */
export function parseSnbXml(raw: string): Record<string, unknown> {
  if (
    new TextEncoder().encode(raw).length > MAX_NOTIFICATION_BYTES ||
    /<!DOCTYPE|<!ENTITY/i.test(raw)
  )
    throw new BankAdapterError("invalid_payload", false);
  if (XMLValidator.validate(raw) !== true) throw new BankAdapterError("invalid_payload", false);
  // Bound nesting before parser allocation, without interpreting CDATA or comments as tags.
  const tags =
    raw.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, "").match(/<\/?[A-Za-z_][^>]*>/g) ??
    [];
  let depth = 0;
  for (const tag of tags) {
    if (tag.startsWith("</")) depth--;
    else if (!tag.endsWith("/>")) depth++;
    if (depth > 32) throw new BankAdapterError("invalid_payload", false);
  }
  // DTD/ENTITY declarations were rejected above; decode only normal XML escapes in text.
  const tree: unknown = new XMLParser({
    parseTagValue: false,
    parseAttributeValue: false,
    ignoreAttributes: false,
    trimValues: false,
    processEntities: true,
  }).parse(raw);
  if (!tree || typeof tree !== "object" || Array.isArray(tree))
    throw new BankAdapterError("invalid_payload", false);
  return tree as Record<string, unknown>;
}

/** ISD guide ACK shape only; official headers, status policy and transport still need bank confirmation. */
export function snbAckXml(
  sequence: string,
  header: Record<string, string>,
  statusCode: string,
  statusDetail: string,
) {
  if (
    !sequence ||
    sequence.length > 128 ||
    !/^\d{4}$/.test(statusCode) ||
    statusDetail.length > 200
  )
    throw new BankAdapterError("invalid_payload", false);
  return new XMLBuilder({ format: false }).build({
    Message: {
      Header: header,
      Body: {
        NotificationAckResponse: {
          Transaction: {
            SequenceNumber: sequence,
            StatusCode: statusCode,
            StatusDetail: statusDetail,
          },
        },
      },
    },
  }) as string;
}
