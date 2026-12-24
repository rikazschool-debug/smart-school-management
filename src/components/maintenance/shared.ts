import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { localeOf, tr } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

export type Kind = "school" | "bus";
type Sch = { id: string; name: string };
export type MtCaps = Record<
  Kind,
  Record<"request" | "execute" | "follow" | "view" | "fleet", Sch[]>
>;
export type MtMe = {
  enabled: boolean;
  owner?: boolean;
  caps?: MtCaps;
  reopen_days?: number;
};

/** Capabilities come only from the server (mt_me → perm_allows per branch); the UI mirrors them. */

/** Capabilities come only from the server (mt_me → perm_allows per branch); the UI mirrors them. */
export function useMtMe(orgId: string | null, enabled = true) {
  return useQuery({
    enabled: !!orgId && enabled,
    queryKey: ["mt-me", orgId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_me", { _org: orgId });
      if (error) throw error;
      return data as MtMe;
    },
  });
}

/** Does the caller hold any maintenance capability for this kind (any branch)? */

/** Does the caller hold any maintenance capability for this kind (any branch)? */
export const hasKind = (me: MtMe | undefined, k: Kind) =>
  !!me?.enabled && !!me.caps && Object.values(me.caps[k]).some((s) => s.length > 0);
export const canFleet = (me: MtMe | undefined) => !!me?.caps?.bus.fleet.length;

export const KIND_LABEL: Record<Kind, string> = lazyI18n(() => ({
  school: tr("ws22.mt.shared.1"),
  bus: tr("ws22.mt.shared.2"),
}));
export const STATUS: Record<string, string> = lazyI18n(() => ({
  new: tr("ws22.mt.shared.3"),
  awaiting_assign: tr("ws22.mt.shared.4"),
  assigned: tr("ws22.mt.shared.5"),
  clarify: tr("ws22.mt.shared.6"),
  scheduled: tr("ws22.mt.shared.7"),
  in_progress: tr("ws22.mt.shared.8"),
  waiting_parts: tr("ws22.mt.requests.139"),
  awaiting_approval: tr("ws22.mt.opshome.6"),
  closed: tr("ws22.mt.shared.9"),
  returned: tr("ws22.mt.shared.10"),
  cancelled: tr("ws22.mt.shared.11"),
}));
export const STATUS_TONE: Record<string, string> = {
  awaiting_assign: "bg-warning/15 text-warning-foreground",
  clarify: "bg-warning/15 text-warning-foreground",
  returned: "bg-warning/15 text-warning-foreground",
  awaiting_approval: "bg-primary/10 text-primary",
  closed: "bg-success/10 text-success",
  cancelled: "bg-muted text-muted-foreground",
};
export const PRIORITY: Record<string, string> = lazyI18n(() => ({
  low: tr("ws22.mt.shared.12"),
  normal: tr("ws22.mt.shared.13"),
  high: tr("ws22.mt.shared.14"),
  urgent: tr("ws22.mt.shared.15"),
}));
export const BUS_STATUS: Record<string, string> = lazyI18n(() => ({
  available: tr("ws22.mt.shared.16"),
  stopped: tr("ws22.mt.shared.17"),
  inspection: tr("ws22.mt.shared.18"),
}));
export const EVENT: Record<string, string> = lazyI18n(() => ({
  create: tr("ws22.mt.shared.19"),
  parts: tr("ws22.mt.needpanel.24"),
  need: tr("ws22.mt.shared.20"),
  auto_assign: tr("ws22.mt.shared.21"),
  assign: tr("ws22.mt.requests.156"),
  reassign: tr("ws22.mt.shared.22"),
  claim: tr("ws22.mt.requests.88"),
  accept: tr("ws22.mt.requests.88"),
  decline: tr("ws22.mt.shared.23"),
  clarify: tr("ws22.mt.requests.94"),
  clarified: tr("ws22.mt.shared.24"),
  reply: tr("ws22.mt.shared.25"),
  note: tr("ws22.mt.shared.26"),
  schedule: tr("ws22.mt.shared.27"),
  reschedule: tr("ws22.mt.shared.28"),
  progress: tr("ws22.mt.shared.29"),
  waiting: tr("ws22.mt.requests.139"),
  submit_completion: tr("ws22.mt.shared.30"),
  approve: tr("ws22.mt.shared.31"),
  return: tr("ws22.mt.shared.32"),
  reopen: tr("ws22.mt.shared.33"),
  reopen_request: tr("ws22.mt.requests.97"),
  bus_received: tr("ws22.mt.requests.141"),
  reopen_reject: tr("ws22.mt.requests.103"),
  cancel: tr("ws22.mt.needpanel.23"),
  cost: tr("ws22.mt.shared.34"),
  file: tr("ws22.mt.shared.35"),
}));
/** Stored values (DB keeps Arabic); display goes through placeLabel. */
export const PLACE_TYPES = ["فصل", "مكتب", "دورة مياه", "معمل", "ممر", "ساحة", "مستودع", "أخرى"];
const PLACE_KEYS: Record<string, string> = {
  فصل: "ws22.mt.requests.47",
  مكتب: "ws22.mt.shared.36",
  "دورة مياه": "ws22.mt.shared.37",
  معمل: "ws22.mt.shared.38",
  ممر: "ws22.mt.shared.39",
  ساحة: "ws22.mt.shared.40",
  مستودع: "ws22.mt.shared.41",
  أخرى: "ws22.mt.shared.42",
};
export const placeLabel = (v?: string | null) =>
  v && PLACE_KEYS[v] ? tr(PLACE_KEYS[v]) : (v ?? "");
export const dt = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString(localeOf(undefined, true), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const dd = (d?: string | null) =>
  d
    ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(
        localeOf(undefined, true),
        { timeZone: "Asia/Riyadh" },
      )
    : "—";
