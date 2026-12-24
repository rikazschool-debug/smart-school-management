import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isConnectionTestBackend } from "@/lib/connection-test-policy";
import { parseStatement, type ParseConfig, type StatementRow } from "./statement-parser";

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
function requiredFile(form: FormData): File {
  const file = form.get("file");
  if (!(file instanceof File)) throw new Error("اختر ملف كشف الحساب");
  return file;
}
function requiredText(form: FormData, key: string): string {
  const value = form.get(key);
  if (typeof value !== "string" || !value.trim()) throw new Error(`الحقل ${key} مطلوب`);
  return value.trim();
}
type ImportConfig = ParseConfig & { template_id?: string; expires_at?: string };
function configOf(form: FormData): ImportConfig {
  const raw = requiredText(form, "config");
  const value = JSON.parse(raw) as ImportConfig;
  if (!value || typeof value !== "object" || !value.mapping || typeof value.mapping !== "object")
    throw new Error("ربط الأعمدة غير صالح");
  return value;
}
async function sha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
function rowsForServer(rows: StatementRow[]) {
  return rows.map((row) => ({
    ...(row.normalized ?? {}),
    row_no: row.row_no,
    raw: { values: row.raw },
    row_kind: row.errors.some((e) => e.code === "summary") ? "summary" : "transaction",
    parser_error: row.errors.length
      ? row.errors
          .map((e) => e.message)
          .join("؛ ")
          .slice(0, 500)
      : "",
  }));
}
async function importPayload(file: File, account: string, config: ImportConfig) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const file_sha256 = await sha256(bytes);
  const parsed = parseStatement(bytes, file.name, config);
  const source = file.name.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv";
  return {
    source,
    file_name: file.name,
    file_sha256,
    rows: rowsForServer(parsed.rows),
    sheet_name: config.sheet ?? "",
    mapping: config.mapping,
    date_format: config.date_format ?? "",
    encoding: config.encoding ?? "utf-8",
    template_id: config.template_id ?? "",
    expires_at: config.expires_at ?? "",
  };
}
async function payloadFromForm(form: FormData) {
  const file = requiredFile(form),
    account = requiredText(form, "account_id"),
    config = configOf(form);
  return {
    file,
    account,
    config,
    payload: await importPayload(file, account, config),
  };
}

export const previewBankStatement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: FormData) =>
    data instanceof FormData
      ? data
      : (() => {
          throw new Error("طلب غير صالح");
        })(),
  )
  .handler(async ({ data, context }) => {
    const { account, payload } = await payloadFromForm(data);
    return call(clientOf(context.supabase), "bank_import_preview", {
      _account: account,
      _p: payload,
    });
  });

export const confirmBankStatement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: FormData) =>
    data instanceof FormData
      ? data
      : (() => {
          throw new Error("طلب غير صالح");
        })(),
  )
  .handler(async ({ data, context }) => {
    const { file, account, payload } = await payloadFromForm(data);
    const token = requiredText(data, "token");
    const user = clientOf(context.supabase);
    let batch: { id: string; org_id: string; school_id: string } | null = null;
    try {
      batch = await call<{ id: string; org_id: string; school_id: string }>(
        user,
        "bank_import_begin",
        { _account: account, _p: payload, _token: token },
      );
      if (!batch) throw new Error("تعذر بدء الاستيراد");
      const extension = payload.source === "xlsx" ? "xlsx" : "csv";
      const path = `${batch.org_id}/${batch.school_id}/${batch.id}/${payload.file_sha256}.${extension}`;
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const uploaded = await supabaseAdmin.storage.from("bank-statements").upload(path, file, {
        contentType:
          extension === "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "text/csv",
        upsert: false,
      });
      if (uploaded.error) throw new Error(uploaded.error.message);
      const result = await call(user, "bank_import_finish", {
        _id: batch.id,
        _account: account,
        _p: payload,
        _token: token,
        _storage: path,
      });
      return { batch: { id: batch.id }, result };
    } catch (error) {
      if (batch) {
        try {
          await call(user, "bank_import_fail", {
            _id: batch.id,
            _errors: [
              {
                code: "import_failed",
                reason: "تعذر إكمال رفع الكشف أو تأكيده؛ راجع سجل الاستيراد قبل إعادة المحاولة",
              },
            ],
          });
        } catch {
          /* completed/unknown state remains discoverable in the import log */
        }
      }
      throw error;
    }
  });

function imageKind(bytes: Uint8Array): {
  extension: "png" | "jpg" | "webp";
  mime: string;
} {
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
  throw new Error("محتوى الصورة ليس PNG أو JPG أو WebP صالحًا");
}
async function editableBank(supabase: unknown, org: string, bank: string) {
  const banks = await call<{ id: string; editable: boolean; logo_path: string | null }[]>(
    clientOf(supabase),
    "bank_banks_list",
    { _org: org },
  );
  const found = banks.find((b) => b.id === bank);
  if (!found?.editable) throw new Error("not allowed");
  return found;
}
export const uploadBankLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: FormData) =>
    data instanceof FormData
      ? data
      : (() => {
          throw new Error("طلب غير صالح");
        })(),
  )
  .handler(async ({ data, context }) => {
    const org = requiredText(data, "org_id"),
      bank = requiredText(data, "bank_id"),
      file = requiredFile(data);
    if (file.size > 2 * 1024 * 1024) throw new Error("حجم الشعار يتجاوز 2 ميغابايت");
    const previous = await editableBank(context.supabase, org, bank);
    const kind = imageKind(new Uint8Array(await file.arrayBuffer()));
    const path = `${org}/${bank}/${crypto.randomUUID()}.${kind.extension}`;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uploaded = await supabaseAdmin.storage
      .from("bank-logos")
      .upload(path, file, { contentType: kind.mime, upsert: false });
    if (uploaded.error) throw new Error(uploaded.error.message);
    try {
      await call(clientOf(context.supabase), "bank_logo_commit", {
        _org: org,
        _bank: bank,
        _path: path,
      });
    } catch (error) {
      await supabaseAdmin.storage.from("bank-logos").remove([path]);
      throw error;
    }
    if (previous.logo_path && previous.logo_path !== path)
      await supabaseAdmin.storage.from("bank-logos").remove([previous.logo_path]);
    return { path };
  });

export const removeBankLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { org_id: string; bank_id: string }) => data)
  .handler(async ({ data, context }) => {
    const previous = await editableBank(context.supabase, data.org_id, data.bank_id);
    await call(clientOf(context.supabase), "bank_logo_commit", {
      _org: data.org_id,
      _bank: data.bank_id,
      _path: null,
    });
    if (previous.logo_path) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from("bank-logos").remove([previous.logo_path]);
    }
    return { removed: true };
  });

export const bankLogoUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { org_id: string; bank_id: string }) => data)
  .handler(async ({ data, context }) => {
    const path = await call<string | null>(clientOf(context.supabase), "bank_logo_read", {
      _org: data.org_id,
      _bank: data.bank_id,
    });
    if (!path) return { url: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await supabaseAdmin.storage.from("bank-logos").createSignedUrl(path, 60);
    if (signed.error) throw new Error(signed.error.message);
    return { url: signed.data.signedUrl };
  });

const SCENARIOS: Record<string, { description: string; rows: Record<string, unknown>[] }> = {
  single: {
    description: "حوالة واردة لطالب واحد",
    rows: [
      {
        bank_txn_id: "SIM-SINGLE",
        bank_ref: "SIM-SINGLE",
        amount: "1000.00",
        direction: "in",
        payer_name: "محول تجريبي",
      },
    ],
  },
  siblings: {
    description: "حوالة واردة لعدة أبناء دون أي ربط مالي",
    rows: [
      {
        bank_txn_id: "SIM-FAMILY",
        bank_ref: "SIM-FAMILY",
        amount: "1500.00",
        direction: "in",
        description: "سيناريو عدة أبناء — لا مطابقة",
      },
    ],
  },
  no_ref: {
    description: "حوالة دون مرجع بنكي",
    rows: [{ amount: "750.00", direction: "in", payer_name: "محول بلا مرجع" }],
  },
  other_payer: {
    description: "اسم محول مختلف عن ولي الأمر",
    rows: [
      {
        bank_ref: "SIM-PAYER",
        amount: "800.00",
        direction: "in",
        payer_name: "اسم مختلف تمامًا",
      },
    ],
  },
  same_amount: {
    description: "حوالتان مختلفتان بالمبلغ والتاريخ نفسيهما",
    rows: [
      { bank_ref: "SIM-A", amount: "900.00", direction: "in" },
      { bank_ref: "SIM-B", amount: "900.00", direction: "in" },
    ],
  },
  duplicate: {
    description: "حركة مكررة ومصدران دون دمج تلقائي",
    rows: [
      {
        bank_txn_id: "SIM-DUP",
        bank_ref: "SIM-DUP",
        amount: "400.00",
        direction: "in",
      },
      {
        bank_txn_id: "SIM-DUP",
        bank_ref: "SIM-DUP",
        amount: "400.00",
        direction: "in",
        description: "وصف مختلف",
      },
    ],
  },
  outgoing: {
    description: "حوالة صادرة",
    rows: [{ bank_ref: "SIM-OUT", amount: "300.00", direction: "out" }],
  },
  reversal: {
    description: "عكس بلا أصل محفوظ يُرفض بوضوح",
    rows: [
      {
        bank_ref: "SIM-REV",
        reversal_ref: "SIM-MISSING",
        amount: "300.00",
        direction: "reversal",
      },
    ],
  },
  returned: {
    description: "ارتجاع بلا أصل محفوظ يُرفض بوضوح",
    rows: [
      {
        bank_ref: "SIM-RET",
        reversal_ref: "SIM-MISSING",
        amount: "300.00",
        direction: "return",
      },
    ],
  },
  invalid: {
    description: "بيانات غير صالحة",
    rows: [{ bank_ref: "SIM-BAD", amount: "0", direction: "in" }],
  },
  concurrent: {
    description: "عدة حركات بالتزامن منطقيًا وبلا كتابة",
    rows: [
      { bank_ref: "SIM-C1", amount: "100.00", direction: "in" },
      { bank_ref: "SIM-C2", amount: "200.00", direction: "in" },
      { bank_ref: "SIM-C3", amount: "300.00", direction: "in" },
    ],
  },
};
export const runBankSimulator = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { account_id: string; scenarios: string[]; save?: boolean }) => data)
  .handler(async ({ data, context }) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"])) throw new Error("not allowed");
    const unique = [...new Set(data.scenarios)].filter((k) => SCENARIOS[k]);
    if (!unique.length || unique.length !== data.scenarios.length)
      throw new Error("سيناريو غير معروف");
    const run = crypto.randomUUID().slice(0, 8),
      hash = await sha256(new TextEncoder().encode(run + data.account_id));
    const rows = unique.flatMap((key) =>
      SCENARIOS[key]!.rows.map((row) => ({
        ...row,
        bank_txn_id: row["bank_txn_id"] ? `${row["bank_txn_id"]}-${run}` : null,
        bank_ref: row["bank_ref"] ? `${row["bank_ref"]}-${run}` : null,
        reversal_ref: row["reversal_ref"] ? `${row["reversal_ref"]}-${run}` : null,
        row_no: 0,
        currency: "SAR",
        occurred_at: "2026-12-09",
        raw: { synthetic: true },
      })),
    );
    rows.forEach((row, i) => {
      row.row_no = i + 1;
    });
    const payload = {
      source: "mock",
      file_sha256: hash,
      rows,
      scenarios: unique,
    };
    // Preview with the caller first: this enforces bank_reconciliation.import and account scope before the service-only dry-run writer.
    await call(clientOf(context.supabase), "bank_import_preview", {
      _account: data.account_id,
      _p: payload,
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return call(
      clientOf(supabaseAdmin),
      data.save ? "_bank_simulator_save" : "_bank_simulator_run",
      { _account: data.account_id, _p: payload, _actor: context.userId },
    );
  });
