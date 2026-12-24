// Bank-neutral crypto helpers (WebCrypto only, so they run on the server worker and in tests).
import { AsnConvert } from "@peculiar/asn1-schema";
import { Certificate, type Name } from "@peculiar/asn1-x509";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}
export async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
}
/** Constant-time comparison of two strings of equal length. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** 32 random bytes as hex — used for Rikaz-generated notification keys (shown once). */
export function randomKey(bytes = 32): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export interface PemBlock {
  label: string;
  der: Uint8Array;
}
export function pemBlocks(text: string): PemBlock[] {
  const out: PemBlock[] = [];
  const re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const label = m[1] ?? "";
    const body = (m[2] ?? "").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new Error("pem_invalid");
    const bin = atob(body);
    const der = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
    out.push({ label, der });
  }
  return out;
}

const OIDS: Record<string, string> = {
  "2.5.4.3": "CN",
  "2.5.4.6": "C",
  "2.5.4.7": "L",
  "2.5.4.8": "ST",
  "2.5.4.10": "O",
  "2.5.4.11": "OU",
  "1.2.840.113549.1.9.1": "E",
};
function nameText(n: Name): string {
  return n
    .map((rdn) => rdn.map((a) => `${OIDS[a.type] ?? a.type}=${a.value.toString()}`).join("+"))
    .join(", ");
}
export interface CertificateInfo {
  subject: string;
  issuer: string;
  serial: string;
  fingerprint: string;
  notBefore: string;
  notAfter: string;
}

/** Parses the first certificate of a PEM bundle; refuses non-certificates and expired or not-yet-valid certificates. */
export async function parseCertificatePem(pem: string, now = new Date()): Promise<CertificateInfo> {
  const blocks = pemBlocks(pem).filter((b) => b.label === "CERTIFICATE");
  const first = blocks[0];
  if (!first) throw new Error("certificate_missing");
  let cert: Certificate;
  try {
    cert = AsnConvert.parse(first.der, Certificate);
  } catch {
    throw new Error("certificate_invalid");
  }
  const tbs = cert.tbsCertificate;
  const notBefore = tbs.validity.notBefore.getTime();
  const notAfter = tbs.validity.notAfter.getTime();
  if (notAfter.getTime() <= now.getTime()) throw new Error("certificate_expired");
  if (notBefore.getTime() > now.getTime()) throw new Error("certificate_not_yet_valid");
  const fp = (await sha256Hex(first.der)).toUpperCase().match(/../g)?.join(":") ?? "";
  return {
    subject: nameText(tbs.subject),
    issuer: nameText(tbs.issuer),
    serial: hex(new Uint8Array(tbs.serialNumber)).toUpperCase(),
    fingerprint: fp,
    notBefore: notBefore.toISOString(),
    notAfter: notAfter.toISOString(),
  };
}

/** Accepts only a single PEM private key block (PKCS#8, PKCS#1 RSA or SEC1 EC); never an encrypted key or a certificate. */
export function privateKeyKind(pem: string): "pkcs8" | "rsa" | "ec" {
  const blocks = pemBlocks(pem);
  if (blocks.length !== 1) throw new Error("private_key_invalid");
  const label = blocks[0]?.label;
  if (label === "PRIVATE KEY") return "pkcs8";
  if (label === "RSA PRIVATE KEY") return "rsa";
  if (label === "EC PRIVATE KEY") return "ec";
  if (label === "ENCRYPTED PRIVATE KEY") throw new Error("private_key_encrypted");
  throw new Error("private_key_invalid");
}

const RSA_OID = "1.2.840.113549.1.1.1",
  EC_OID = "1.2.840.10045.2.1";
const CURVES: Record<string, "P-256" | "P-384" | "P-521"> = {
  "06082a8648ce3d030107": "P-256",
  "06052b81040022": "P-384",
  "06052b81040023": "P-521",
};
function derLen(n: number): number[] {
  if (n < 128) return [n];
  const b: number[] = [];
  while (n) {
    b.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | b.length, ...b];
}
const tlv = (tag: number, body: Uint8Array) =>
  new Uint8Array([tag, ...derLen(body.length), ...body]);
/** Wraps a PKCS#1 RSA key into PKCS#8 so WebCrypto can import it. */
function rsaToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algo = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  return tlv(0x30, new Uint8Array([0x02, 0x01, 0x00, ...algo, ...tlv(0x04, pkcs1)]));
}
/**
 * Proves the private key belongs to the certificate: signs a random challenge with the key and verifies it with the certificate's public key.
 * Supports RSA and EC (P-256/384/521) keys in PKCS#8 or PKCS#1 RSA. Returns "match", "mismatch" or "unsupported" (SEC1 EC keys must be converted to PKCS#8).
 */
export async function certificateMatchesKey(
  certPem: string,
  keyPem: string,
): Promise<"match" | "mismatch" | "unsupported"> {
  const certBlock = pemBlocks(certPem).find((b) => b.label === "CERTIFICATE");
  const keyBlock = pemBlocks(keyPem)[0];
  if (!certBlock || !keyBlock) return "unsupported";
  const cert = AsnConvert.parse(certBlock.der, Certificate);
  const spkiInfo = cert.tbsCertificate.subjectPublicKeyInfo;
  const oid = spkiInfo.algorithm.algorithm;
  const spki = new Uint8Array(AsnConvert.serialize(spkiInfo));
  let pkcs8: Uint8Array;
  if (keyBlock.label === "PRIVATE KEY") pkcs8 = keyBlock.der;
  else if (keyBlock.label === "RSA PRIVATE KEY") pkcs8 = rsaToPkcs8(keyBlock.der);
  else return "unsupported";
  let sign: AlgorithmIdentifier | EcdsaParams | RsaPssParams;
  let imp: RsaHashedImportParams | EcKeyImportParams;
  if (oid === RSA_OID) {
    imp = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    sign = { name: "RSASSA-PKCS1-v1_5" };
  } else if (oid === EC_OID) {
    const params = spkiInfo.algorithm.parameters;
    if (!params) return "unsupported";
    const curve = CURVES[hex(new Uint8Array(params))];
    if (!curve) return "unsupported";
    imp = { name: "ECDSA", namedCurve: curve };
    sign = { name: "ECDSA", hash: "SHA-256" };
  } else return "unsupported";
  let priv: CryptoKey, pub: CryptoKey;
  try {
    priv = await crypto.subtle.importKey("pkcs8", pkcs8 as BufferSource, imp, false, ["sign"]);
  } catch {
    return "mismatch";
  }
  try {
    pub = await crypto.subtle.importKey("spki", spki as BufferSource, imp, false, ["verify"]);
  } catch {
    return "unsupported";
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  try {
    const sig = await crypto.subtle.sign(sign, priv, challenge);
    return (await crypto.subtle.verify(sign, pub, sig, challenge)) ? "match" : "mismatch";
  } catch {
    return "mismatch";
  }
}
