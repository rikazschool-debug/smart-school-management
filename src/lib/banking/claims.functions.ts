import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { allowlistClaimPayload } from "./claims-model";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const clientOf = (value: unknown) => value as RpcClient;
async function call<T extends Json>(
  client: RpcClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
function requiredText(form: FormData, key: string): string {
  const value = form.get(key);
  if (typeof value !== "string" || !value.trim()) throw new Error("بيانات الطلب غير مكتملة");
  return value.trim();
}
async function sha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
function proofKind(bytes: Uint8Array): { extension: string; mime: string } {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-")
    return { extension: "pdf", mime: "application/pdf" };
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v))
    return { extension: "png", mime: "image/png" };
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return { extension: "jpg", mime: "image/jpeg" };
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return { extension: "webp", mime: "image/webp" };
  throw new Error("محتوى المرفق ليس PDF أو JPG أو PNG أو WebP صالحًا");
}
async function saveClaim(form: FormData) {
  const payload = allowlistClaimPayload(JSON.parse(requiredText(form, "payload")));
  const files = dataFiles(form);
  if (files.length > 3) throw new Error("الحد الأقصى ثلاثة مرفقات");
  let total = 0;
  const prepared = [] as {
    file: File;
    name: string;
    size: number;
    sha256: string;
    mime: string;
    extension: string;
  }[];
  for (const file of files) {
    if (!file.size || file.size > 5 * 1024 * 1024)
      throw new Error("كل مرفق يجب ألا يتجاوز 5 ميغابايت");
    total += file.size;
    if (total > 15 * 1024 * 1024) throw new Error("إجمالي المرفقات يتجاوز 15 ميغابايت");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = proofKind(bytes);
    if (
      kind.mime === "application/pdf" &&
      !new TextDecoder().decode(bytes.slice(-1024)).includes("%%EOF")
    )
      throw new Error("ملف PDF غير مكتمل");
    prepared.push({
      file,
      name: file.name.slice(0, 255),
      size: file.size,
      sha256: await sha256(bytes),
      ...kind,
    });
  }
  return { payload, prepared };
}
function dataFiles(form: FormData): File[] {
  return form
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0);
}
async function saveWithContext(form: FormData, supabase: unknown) {
  const { payload, prepared } = await saveClaim(form);
  const user = clientOf(supabase);
  const metadata = prepared.map(({ name, size, sha256, mime }) => ({
    name,
    size,
    sha256,
    mime,
  }));
  const draft = await call<{
    draft_id: string;
    org_id: string;
    school_id: string;
    complete?: boolean;
    claim?: Json;
  }>(user, "bank_claim_begin", { _p: payload, _files: metadata });
  if (draft.complete) return draft.claim;
  const paths: string[] = [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  try {
    for (const [index, file] of prepared.entries()) {
      const path = `${draft.org_id}/${draft.school_id}/${draft.draft_id}/${String(index + 1).padStart(2, "0")}-${file.sha256}.${file.extension}`;
      const uploaded = await supabaseAdmin.storage
        .from("bank-claim-proofs")
        .upload(path, file.file, { contentType: file.mime, upsert: true });
      if (uploaded.error) throw new Error(uploaded.error.message);
      paths.push(path);
    }
    return await call(user, "bank_claim_finish", {
      _draft: draft.draft_id,
      _paths: prepared.map((file, i) => ({
        name: file.name,
        size: file.size,
        sha256: file.sha256,
        mime: file.mime,
        path: paths[i],
      })),
    });
  } catch (error) {
    const aborted = await call<{ aborted: boolean }>(user, "bank_claim_abort", {
      _draft: draft.draft_id,
    }).catch(() => ({ aborted: false }));
    if (aborted.aborted && paths.length)
      await supabaseAdmin.storage
        .from("bank-claim-proofs")
        .remove(paths)
        .catch(() => undefined);
    throw error;
  }
}
export const submitBankTransferClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: FormData) =>
    data instanceof FormData
      ? data
      : (() => {
          throw new Error("طلب غير صالح");
        })(),
  )
  .handler(async ({ data, context }) => saveWithContext(data, context.supabase));

export const completeBankTransferClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: FormData) =>
    data instanceof FormData
      ? data
      : (() => {
          throw new Error("طلب غير صالح");
        })(),
  )
  .handler(async ({ data, context }) => saveWithContext(data, context.supabase));

export const bankClaimAttachmentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { claim_id: string; attachment_id: string }) => data)
  .handler(async ({ data, context }) => {
    const path = await call<string>(clientOf(context.supabase), "bank_claim_attachment_read", {
      _claim: data.claim_id,
      _attachment: data.attachment_id,
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await supabaseAdmin.storage.from("bank-claim-proofs").createSignedUrl(path, 60);
    if (signed.error) throw new Error(signed.error.message);
    return { url: signed.data.signedUrl };
  });
