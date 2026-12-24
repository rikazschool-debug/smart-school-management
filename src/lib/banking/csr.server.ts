import { hasC0Control } from "@/lib/text-controls";
// Server-only PKCS#10. The generated private key is saved to Vault, never returned to the browser.
import { generateKeyPairSync, sign, X509Certificate, createPrivateKey } from "node:crypto";
import { z } from "zod";

export const csrSubjectSchema = z
  .object({
    commonName: z.string().min(1).max(64),
    organization: z.string().min(1).max(64),
    organizationalUnit: z.string().max(64),
    country: z.string().regex(/^[A-Z]{2}$/),
    city: z.string().min(1).max(64),
    state: z.string().max(64),
  })
  .strict();
const length = (n: number): number[] => {
  if (n < 128) return [n];
  const a: number[] = [];
  for (; n; n >>= 8) a.unshift(n & 255);
  return [128 | a.length, ...a];
};
const der = (tag: number, ...parts: Buffer[]) => {
  const b = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag, ...length(b.length)]), b]);
};
const oid = (last: number) => Buffer.from([6, 3, 0x55, 4, last]);
export function generateCsr(subject: z.infer<typeof csrSubjectSchema>, bits: 2048 | 3072 | 4096) {
  const s = csrSubjectSchema.parse(subject);
  if (![2048, 3072, 4096].includes(bits) || Object.values(s).some((v) => hasC0Control(v)))
    throw new Error("csr_subject_refused");
  const pair = generateKeyPairSync("rsa", {
    modulusLength: bits,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const fields: [number, string][] = [
    [6, s.country],
    [8, s.state],
    [7, s.city],
    [10, s.organization],
    [11, s.organizationalUnit],
    [3, s.commonName],
  ];
  const name = der(
    0x30,
    ...fields
      .filter(([, v]) => !!v)
      .map(([id, value]) =>
        der(0x31, der(0x30, oid(id), der(id === 6 ? 0x13 : 0x0c, Buffer.from(value, "utf8")))),
      ),
  );
  const request = der(0x30, Buffer.from([2, 1, 0]), name, pair.publicKey, Buffer.from([0xa0, 0]));
  const signature = sign("RSA-SHA256", request, pair.privateKey);
  const signed = der(
    0x30,
    request,
    Buffer.from("300d06092a864886f70d01010b0500", "hex"),
    der(3, Buffer.from([0]), signature),
  );
  const csr = `-----BEGIN CERTIFICATE REQUEST-----\n${signed
    .toString("base64")
    .match(/.{1,64}/g)!
    .join("\n")}\n-----END CERTIFICATE REQUEST-----\n`;
  return { csr, privateKey: pair.privateKey };
}
export function verifyCertificatePair(
  certificate: string,
  key: string,
  purpose: "mtls" | "signing",
  now = Date.now(),
) {
  const cert = new X509Certificate(certificate),
    priv = createPrivateKey(key);
  if (Date.parse(cert.validFrom) > now || Date.parse(cert.validTo) <= now)
    throw new Error("certificate_validity_refused");
  if (
    cert.publicKey.asymmetricKeyType !== "rsa" ||
    (cert.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
    !cert.checkPrivateKey(priv)
  )
    throw new Error("certificate_pair_refused");
  if (purpose === "mtls" && cert.keyUsage && !cert.keyUsage.includes("1.3.6.1.5.5.7.3.2"))
    throw new Error("certificate_client_usage_refused");
  return {
    subject: cert.subject,
    issuer: cert.issuer,
    serial: cert.serialNumber,
    fingerprint: cert.fingerprint256,
    not_before: new Date(cert.validFrom).toISOString(),
    not_after: new Date(cert.validTo).toISOString(),
  };
}
