import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { t } from "@/i18n";
import { tw } from "@/i18n/ws28";

export type Sch = { id: string; name: string };
export type AdCaps = Record<
  | "view"
  | "view_branch"
  | "create"
  | "edit"
  | "contact"
  | "assign"
  | "transfer"
  | "decide"
  | "export"
  | "link"
  | "students"
  | "settings",
  Sch[]
>;
export type AdMe = {
  enabled: boolean;
  owner?: boolean;
  org_level?: boolean;
  caps?: AdCaps;
};

/** Admissions capabilities of the signed-in person (server-resolved: base role + grants − deny, per branch). */
export function useAdMe(orgId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["ad-me", orgId],
    enabled: !!orgId && enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_me", { _org: orgId });
      if (error) throw error;
      return data as AdMe;
    },
  });
}
export const hasAdmissions = (m: AdMe | undefined) =>
  !!m?.enabled &&
  !!m.caps &&
  (m.caps.view.length > 0 || m.caps.view_branch.length > 0 || !!m.org_level);

export const STATUS: Record<string, string> = {
  get new() {
    return t("w28.196");
  },
  get received() {
    return t("w28.486");
  },
  get following() {
    return t("w28.312");
  },
  get incomplete() {
    return t("w28.487");
  },
  get evaluating() {
    return t("w28.314");
  },
  get waitlist() {
    return t("w28.315");
  },
  get accepted() {
    return t("w28.488");
  },
  get rejected() {
    return t("w28.489");
  },
  get withdrawn() {
    return t("w28.490");
  },
  get closed() {
    return t("w28.491");
  },
};
export const CHANNEL: Record<string, string> = {
  get call() {
    return t("w28.492");
  },
  get whatsapp() {
    return t("w28.493");
  },
  get sms() {
    return t("w28.494");
  },
  get email() {
    return t("w28.495");
  },
  get visit() {
    return t("w28.496");
  },
  get other() {
    return t("w28.291");
  },
};
export const OUTCOME: Record<string, string> = {
  get reached() {
    return t("w28.497");
  },
  get no_answer() {
    return t("w28.298");
  },
  get wrong_number() {
    return t("w28.498");
  },
  get callback() {
    return t("w28.499");
  },
  get other() {
    return t("w28.291");
  },
};
export const ACTION: Record<string, string> = {
  get create() {
    return t("w28.500");
  },
  get status() {
    return tw("تغيير الحالة");
  },
  get contact() {
    return t("w28.501");
  },
  get note() {
    return t("w28.431");
  },
  get follow() {
    return t("w28.502");
  },
  get decide() {
    return t("w28.503");
  },
  get reopen() {
    return t("w28.413");
  },
  get assign() {
    return t("w28.414");
  },
  get transfer() {
    return t("w28.504");
  },
  get edit() {
    return t("w28.505");
  },
  get link() {
    return t("w28.506");
  },
  get unlink() {
    return t("w28.436");
  },
};
export const ENR: Record<string, string> = {
  get active() {
    return t("w28.94");
  },
  get withdrawn() {
    return t("w28.490");
  },
  get transferred() {
    return t("w28.507");
  },
  get graduated() {
    return t("w28.508");
  },
  get none() {
    return t("w28.509");
  },
};
export const tone = (s: string) =>
  s === "accepted"
    ? "bg-success/15 text-success"
    : s === "rejected" || s === "withdrawn" || s === "closed"
      ? "bg-muted text-muted-foreground"
      : s === "new"
        ? "bg-primary/15 text-primary"
        : s === "incomplete"
          ? "bg-warning/20 text-warning-foreground"
          : "bg-secondary text-secondary-foreground";
