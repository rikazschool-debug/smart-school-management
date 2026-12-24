import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { tr, localeOf, getLang } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;
export type Scope = "own" | "assigned" | "branch" | "org" | null;
export type PcMe = {
  enabled: boolean;
  is_owner: boolean;
  me: string;
  limit: number | null;
  caps: Record<
    | "view"
    | "create"
    | "edit"
    | "review"
    | "approve"
    | "disburse"
    | "cancel"
    | "export"
    | "settings",
    Scope
  >;
  schools: { id: string; name: string }[];
  create_schools: string[];
  custody_create_schools?: string[];
  categories: { id: string; name: string }[];
  settings: {
    vat_rate: number;
    vat_inclusive: boolean;
    require_attachment: boolean;
    block_overdue: boolean;
    low_balance: number;
    purchase_request_above: number | null;
    due_soon_days: number;
    rev: number;
  } | null;
};

/** Only the system manager or accounting (disburse permission / accountant template) adds a new custody. */
export const canAddCustody = (me: PcMe) =>
  me.is_owner || !!me.caps.disburse || (me.caps.view === "org" && me.caps.export === "org");

/** Capabilities come only from the server (pc_me → perm_scope); the UI just mirrors them. */

/** Capabilities come only from the server (pc_me → perm_scope); the UI just mirrors them. */
export function usePcMe(orgId: string | null, enabled = true) {
  return useQuery({
    enabled: !!orgId && enabled,
    queryKey: ["pc-me", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_me", { _org: orgId });
      if (error) throw error;
      return data as PcMe;
    },
    staleTime: 30_000,
  });
}

export type PcForm = {
  id: string;
  version: number;
  status: "draft" | "published" | "archived";
  core: Row[];
  fields: Row[];
  note: string | null;
  published_at: string | null;
  published_by: string | null;
};
/** All form versions the caller may see (drafts only for settings holders); records keep the version they were created with. */
/** All form versions the caller may see (drafts only for settings holders); records keep the version they were created with. */
export function usePcForms(orgId: string | null) {
  return useQuery({
    enabled: !!orgId,
    queryKey: ["pc-forms", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_form_get", { _org: orgId });
      if (error) throw error;
      return data as {
        default_core: Row[];
        can_edit: boolean;
        versions: PcForm[];
      };
    },
  });
}

export const C_STATUS: Record<string, string> = lazyI18n(() => ({
  draft: tr("ws22.pc.custody.108"),
  submitted: tr("ws22.pc.shared.1"),
  approved: tr("ws22.pc.shared.2"),
  disbursed: tr("ws22.pc.shared.3"),
  settling: tr("ws22.pc.shared.4"),
  closed: tr("ws22.pc.shared.5"),
  rejected: tr("ws22.pc.shared.6"),
  cancelled: tr("ws22.pc.shared.7"),
}));
export const E_STATUS: Record<string, string> = lazyI18n(() => ({
  draft: tr("ws22.pc.custody.108"),
  submitted: tr("ws22.pc.shared.8"),
  in_review: tr("ws22.pc.custody.8"),
  returned: tr("ws22.mt.shared.10"),
  approved: tr("ws22.pc.custody.107"),
  rejected: tr("ws22.pc.custody.110"),
  cancelled: tr("ws22.mt.needpanel.6"),
}));
export const TONE: Record<string, "muted" | "warn" | "ok" | "bad"> = {
  draft: "muted",
  submitted: "warn",
  in_review: "warn",
  returned: "warn",
  approved: "ok",
  disbursed: "ok",
  settling: "warn",
  closed: "muted",
  rejected: "bad",
  cancelled: "muted",
};
export const MOVE: Record<string, string> = lazyI18n(() => ({
  disburse: tr("ws22.pc.shared.9"),
  topup: tr("ws22.pc.shared.10"),
  refund: tr("ws22.pc.expense.75"),
  expense: tr("ws22.pc.shared.11"),
  return: tr("ws22.pc.shared.12"),
  carry_out: tr("ws22.pc.shared.13"),
  carry_in: tr("ws22.pc.shared.14"),
  adjust: tr("ws22.pc.shared.15"),
}));
export const METHOD: Record<string, string> = lazyI18n(() => ({
  cash: tr("ws22.pc.shared.16"),
  transfer: tr("ws22.pc.shared.17"),
  card: tr("ws22.pc.shared.18"),
  cheque: tr("ws22.pc.shared.19"),
}));
export const ACTION: Record<string, string> = lazyI18n(() => ({
  create: tr("ws22.pc.shared.20"),
  update: tr("ws22.mt.requests.198"),
  submit: tr("ws22.mt.requests.167"),
  approve: tr("ws22.pc.custody.89"),
  reject: tr("ws22.pc.custody.91"),
  return: tr("ws22.mt.shared.32"),
  cancel: tr("ws22.mt.needpanel.23"),
  review: tr("ws22.pc.expense.67"),
  disburse: tr("ws22.pc.custody.93"),
  ack: tr("ws22.pc.expense.94"),
  refund_request: tr("ws22.pc.expense.59"),
  refund_collected: tr("ws22.pc.shared.21"),
  refund_rejected: tr("ws22.pc.shared.22"),
  file_added: tr("ws22.mt.shared.35"),
  settle_request: tr("ws22.pc.shared.23"),
  settle_reopened: tr("ws22.pc.shared.24"),
  topup: tr("ws22.pc.shared.25"),
  topup_paid: tr("ws22.pc.requests.46"),
  adjust: tr("ws22.pc.shared.26"),
  carry_out: tr("ws22.pc.shared.13"),
  carry_in: tr("ws22.pc.shared.14"),
  return_cash: tr("ws22.pc.requests.64"),
  close: tr("ws22.pc.shared.27"),
  transfer_out: tr("ws22.pc.requests.63"),
  transfer_in: tr("ws22.pc.shared.28"),
  transfer_accepted: tr("ws22.pc.shared.29"),
  decline: tr("ws22.pc.shared.30"),
  form_draft: tr("ws22.pc.shared.31"),
  form_publish: tr("ws22.pc.shared.32"),
  form_discard: tr("ws22.pc.shared.33"),
  file_removed: tr("ws22.pc.shared.34"),
  settings: tr("ws22.pc.shared.35"),
  category: tr("ws22.pc.shared.36"),
  review_edit: tr("ws22.pc.shared.37"),
}));

const nf = {
  format: (n: number) =>
    new Intl.NumberFormat(localeOf(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n),
};
export const sar = (v: unknown) => tr("ws22.pc.shared.38", { format: nf.format(Number(v ?? 0)) });
export const num = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
export const day = (d?: string | null) =>
  d
    ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(
        localeOf(undefined, true),
        { timeZone: "Asia/Riyadh" },
      )
    : "—";
export const todayRiyadh = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
export const SCOPE_LABEL: Record<string, string> = lazyI18n(() => ({
  own: tr("ws22.pc.shared.39"),
  assigned: tr("ws22.mt.requests.8"),
  branch: tr("ws22.pc.shared.40"),
  org: tr("ws22.pc.shared.41"),
}));

/** Preview only (same rule as the server's _pc_calc): half-up to cents, VAT per line then summed. The saved values come from the server. */

/** Preview only (same rule as the server's _pc_calc): half-up to cents, VAT per line then summed. The saved values come from the server. */
export function calcLine(amount: number, taxable: boolean, rate: number, inclusive: boolean) {
  const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
  if (!taxable || rate === 0) {
    const n = r2(amount);
    return { net: n, vat: 0, total: n };
  }
  if (inclusive) {
    const t = r2(amount);
    const n = r2(t / (1 + rate / 100));
    return { net: n, vat: r2(t - n), total: t };
  }
  const n = r2(amount);
  const v = r2((n * rate) / 100);
  return { net: n, vat: v, total: r2(n + v) };
}

/** Date and time in the active language (Latin digits, Riyadh time). Replaces the Arabic-only admin formatter. */
export const fmt = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString(getLang() === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

/** Dates inside printed/PDF documents: Latin digits, year-first, 24h — the rule statementHtml already uses.
 *  An ar-SA date+time string reorders itself inside an RTL paragraph (the time lands to the left of the date),
 *  which is what the printed payment-request summaries showed. */
export const fmtPrint = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString("sv-SE", {
        timeZone: "Asia/Riyadh",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
