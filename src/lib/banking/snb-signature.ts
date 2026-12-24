/** Offline cryptographic primitive, NOT an SNB wire protocol. Padding must be explicitly selected
 * from an approved bank contract before integration; no canonicalization or message rewriting. */
export type SnbRsaPadding = { name: "RSASSA-PKCS1-v1_5" } | { name: "RSA-PSS"; saltLength: number };

function algorithm(key: CryptoKey, padding: SnbRsaPadding) {
  const rsa = key.algorithm as Partial<RsaHashedKeyAlgorithm>;
  if (rsa.name !== padding.name || rsa.hash?.name !== "SHA-256")
    throw new Error("snb_rsa_sha256_required");
  if (
    padding.name === "RSA-PSS" &&
    (!Number.isSafeInteger(padding.saltLength) || padding.saltLength < 0)
  )
    throw new Error("snb_padding_invalid");
  return padding;
}

export async function signSnbBytes(
  key: CryptoKey,
  bytes: Uint8Array<ArrayBuffer>,
  padding: SnbRsaPadding,
): Promise<Uint8Array<ArrayBuffer>> {
  if (key.type !== "private") throw new Error("snb_private_key_required");
  return new Uint8Array(await crypto.subtle.sign(algorithm(key, padding), key, bytes));
}

export async function verifySnbBytes(
  key: CryptoKey,
  bytes: Uint8Array<ArrayBuffer>,
  signature: Uint8Array<ArrayBuffer>,
  padding: SnbRsaPadding,
): Promise<boolean> {
  if (key.type !== "public") throw new Error("snb_public_key_required");
  return crypto.subtle.verify(algorithm(key, padding), key, signature, bytes);
}
