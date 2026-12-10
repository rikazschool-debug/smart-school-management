// Bank-neutral crypto helpers (WebCrypto only, so they run on the server worker and in tests).
import { AsnConvert } from "@peculiar/asn1-schema";
import { Certificate, type Name } from "@peculiar/asn1-x509";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}
export async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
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

export interface PemBlock { label: string; der: Uint8Array }
export function pemBlocks(text: string): PemBlock[] {
  const out: PemBlock[] = [];
  const re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const label = m[1] ?? ""; const body = (m[2] ?? "").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new Error("pem_invalid");
    const bin = atob(body); const der = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
    out.push({ label, der });
  }
  return out;
}

const OIDS: Record<string, string> = { "2.5.4.3": "CN", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.10": "O", "2.5.4.11": "OU", "1.2.840.113549.1.9.1": "E" };
function nameText(n: Name): string {
  return n.map((rdn) => rdn.map((a) => `${OIDS[a.type] ?? a.type}=${a.value.toString()}`).join("+")).join(", ");
}
export interface CertificateInfo { subject: string; issuer: string; serial: string; fingerprint: string; notBefore: string; notAfter: string }

/** Parses the first certificate of a PEM bundle; refuses non-certificates and expired or not-yet-valid certificates. */
export async function parseCertificatePem(pem: string, now = new Date()): Promise<CertificateInfo> {
  const blocks = pemBlocks(pem).filter((b) => b.label === "CERTIFICATE");
  const first = blocks[0];
  if (!first) throw new Error("certificate_missing");
  let cert: Certificate;
  try { cert = AsnConvert.parse(first.der, Certificate); } catch { throw new Error("certificate_invalid"); }
  const tbs = cert.tbsCertificate;
  const notBefore = tbs.validity.notBefore.getTime(); const notAfter = tbs.validity.notAfter.getTime();
  if (notAfter.getTime() <= now.getTime()) throw new Error("certificate_expired");
  if (notBefore.getTime() > now.getTime()) throw new Error("certificate_not_yet_valid");
  const fp = (await sha256Hex(first.der)).toUpperCase().match(/../g)?.join(":") ?? "";
  return { subject: nameText(tbs.subject), issuer: nameText(tbs.issuer), serial: hex(new Uint8Array(tbs.serialNumber)).toUpperCase(), fingerprint: fp, notBefore: notBefore.toISOString(), notAfter: notAfter.toISOString() };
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
