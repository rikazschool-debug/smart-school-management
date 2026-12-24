import { arLoc } from "./lazy";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { tr } from "@/i18n";
import { lazy } from "./lazy";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Any = any;

/** Every automation command is a permission-checked Postgres RPC (owner, or tree grant + live scoped delegation); the UI only mirrors au_me. */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = (await supabase.rpc(fn as never, args as never)) as unknown as {
    data: T;
    error: { message: string } | null;
  };
  if (r.error) throw r.error;
  return r.data;
}
export const fmt = (t?: string | null) =>
  t
    ? new Date(t).toLocaleString(arLoc("ar-SA"), {
        timeZone: "Asia/Riyadh",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
export const fmtDay = (t?: string | null) =>
  t
    ? new Date(t).toLocaleDateString(arLoc("ar-SA"), {
        timeZone: "Asia/Riyadh",
        month: "short",
        day: "numeric",
      })
    : "—";
export const ms = (v?: number | null) =>
  v == null
    ? "—"
    : v >= 60000
      ? tr("au.lib.1", { p1: Math.round(v / 60000) })
      : v >= 1000
        ? tr("au.lib.2", { p1: (v / 1000).toFixed(1) })
        : `${v} ms`;

export type AuMe = {
  owner: boolean;
  full: boolean;
  perms: Record<string, boolean>;
  separate_approver: boolean;
  delegations: Any[];
};
/** Caller's automation permissions (server-computed). `enabled` false skips the call (owner/family contexts). */
export function useAuMe(orgId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["au-me", orgId],
    enabled: !!orgId && enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      try {
        return await rpc<AuMe>("au_me", { _org: orgId });
      } catch {
        return null;
      }
    },
  });
}
/** Per-rule capabilities from the server (_au_rule_caps); a UI mirror only. */
export type Caps = Partial<
  Record<
    | "owner"
    | "create"
    | "edit"
    | "clone"
    | "designer"
    | "simulate"
    | "submit"
    | "versions"
    | "restore"
    | "archive"
    | "review"
    | "approve"
    | "reject"
    | "activate"
    | "pause"
    | "rerun"
    | "retry",
    boolean
  >
>;
export const can = (me: AuMe | null | undefined, k: string) => !!me && (me.owner || !!me.perms[k]);
export function useRegistry(orgId: string) {
  return useQuery({
    queryKey: ["au-registry", orgId],
    staleTime: 300_000,
    queryFn: () => rpc<Any>("au_registry", { _org: orgId }),
  });
}
export function useOrgSchools(orgId: string) {
  return useQuery({
    queryKey: ["au-schools", orgId],
    staleTime: 300_000,
    queryFn: async () => {
      const r = await supabase
        .from("schools")
        .select("id,name,is_active")
        .eq("org_id", orgId)
        .order("name");
      if (r.error) throw r.error;
      return (r.data ?? []) as {
        id: string;
        name: string;
        is_active: boolean;
      }[];
    },
  });
}

export const RULE_ST = lazy<Record<string, [string, string, string]>>(() => ({
  draft: [tr("au.templates.5"), "bg-muted text-muted-foreground", tr("au.lib.3")],
  validated: [tr("au.lib.4"), "bg-secondary text-secondary-foreground", tr("au.lib.5")],
  simulated: [tr("au.lib.6"), "bg-secondary text-secondary-foreground", tr("au.lib.7")],
  pending_review: [tr("au.lib.8"), "bg-warning/15 text-warning-foreground", tr("au.lib.9")],
  pending_approval: [tr("au.lib.10"), "bg-warning/15 text-warning-foreground", tr("au.lib.11")],
  needs_changes: [tr("au.lib.12"), "bg-destructive/10 text-destructive", tr("au.lib.13")],
  rejected: [tr("au.lib.14"), "bg-destructive/10 text-destructive", tr("au.lib.15")],
  approved: [tr("au.lib.16"), "bg-primary/10 text-primary", tr("au.lib.17")],
  paused: [tr("au.lib.18"), "bg-secondary text-secondary-foreground", tr("au.lib.19")],
  active: [tr("au.sanad_inspection.5"), "bg-primary/15 text-primary", tr("au.lib.20")],
  archived: [tr("au.lib.21"), "bg-muted text-muted-foreground", tr("au.lib.22")],
}));
export const RISK = lazy<Record<string, [string, string, string]>>(() => ({
  low: [tr("au.d_props.49"), "bg-primary/10 text-primary", tr("au.lib.23")],
  medium: [tr("au.lib.24"), "bg-warning/15 text-warning-foreground", tr("au.lib.25")],
  high: [tr("au.d_props.46"), "bg-destructive/10 text-destructive", tr("au.lib.26")],
}));
export const JOB_ST = lazy<Record<string, [string, string]>>(() => ({
  queued: [tr("au.channels_tab.2"), "bg-secondary text-secondary-foreground"],
  done: [tr("au.page.94"), "bg-primary/15 text-primary"],
  cancelled: [tr("au.page.103"), "bg-muted text-muted-foreground"],
  dead: [tr("au.lib.27"), "bg-destructive/10 text-destructive"],
}));
export const SCHED = lazy<Record<string, string>>(() => ({
  event: tr("au.lib.28"),
  condition: tr("au.templates.26"),
  every_5m: tr("au.lib.29"),
  every_15m: tr("au.lib.30"),
  every_30m: tr("au.lib.31"),
  hourly: tr("au.templates.28"),
  daily: tr("au.templates.23"),
  weekly: tr("au.templates.24"),
  monthly: tr("au.templates.25"),
  at: tr("au.lib.32"),
  manual: tr("au.lib.33"),
  on_change: tr("au.lib.34"),
}));
export const AUDIT_ACT = lazy<Record<string, string>>(() => ({
  save_draft: tr("au.lib.35"),
  approve: tr("au.lib.36"),
  activate: tr("au.d_designer.38"),
  deactivate: tr("au.d_designer.69"),
  run_now: tr("au.d_meta.29"),
  retry: tr("au.lib.37"),
  kill_switch: tr("au.lib.38"),
  clone: tr("au.lib.39"),
  archive: tr("au.templates.110"),
  unarchive: tr("au.rules.27"),
  restore_version: tr("au.lib.40"),
  settings: tr("au.lib.41"),
  validate: tr("au.d_cond.8"),
  simulate: tr("au.channels_tab.1"),
  submit: tr("au.d_designer.68"),
  review_pass: tr("au.approvals.2"),
  return: tr("au.approvals.7"),
  reject: tr("au.approvals.6"),
  create: tr("au.lib.42"),
  delegation_create: tr("au.lib.43"),
  delegation_revoke: tr("au.lib.44"),
  policy: tr("au.lib.45"),
  denied: tr("au.lib.46"),
  platform_kill: tr("au.lib.47"),
}));
const ERR = lazy<[RegExp, string][]>(() => [
  [/condition no longer true/, tr("au.lib.48")],
  [/rule condition false/, tr("au.lib.49")],
  [/rule inactive\/changed or killed/, tr("au.lib.50")],
  [/school out of scope/, tr("au.lib.51")],
  [/event not ready/, tr("au.lib.52")],
  [/approval authority lost/, tr("au.lib.53")],
]);
export const jobError = (e?: string | null) => (e ? (ERR.find(([r]) => r.test(e))?.[1] ?? e) : "—");
export const DOW = lazy(() => [
  tr("au.templates.30"),
  tr("au.templates.31"),
  tr("au.templates.32"),
  tr("au.templates.33"),
  tr("au.templates.34"),
  tr("au.templates.35"),
  tr("au.templates.36"),
]);
