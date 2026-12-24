import { useQuery } from "@tanstack/react-query";
import { trLabels } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { tr } from "@/i18n";

export type MqSection = "live" | "calls" | "followups" | "reports" | "settings";
export type MqCaps = {
  enabled: boolean;
  owner?: boolean;
  manage?: boolean;
  own?: boolean;
  link?: boolean;
  listen?: boolean;
  download?: boolean;
  export?: boolean;
  schools?: { id: string; name: string }[];
  link_schools?: { id: string; name: string }[];
  agents?: { id: string; name: string }[];
  sync?: { at: string | null; ok: boolean | null };
  dialer_url?: string | null;
};

const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw error;
  return data;
};

export function useMqCaps(orgId: string | null) {
  return useQuery({
    queryKey: ["mq-caps", orgId],
    enabled: !!orgId,
    staleTime: 60_000,
    queryFn: async () => (await rpc("mq_caps", { _org: orgId })) as MqCaps,
  });
}

export const MQ_LABEL: Record<MqSection, string> = {
  get live() {
    return tr("ws24.callscaps.639");
  },
  get calls() {
    return tr("ws24.callscaps.640");
  },
  get followups() {
    return tr("ws24.callscaps.641");
  },
  get reports() {
    return tr("ws24.callscaps.642");
  },
  get settings() {
    return tr("ws24.callscaps.643");
  },
};
/** Link settings moved to «التكاملات وواجهات API ← الخدمات المتصلة» (owner): the calls section lists only working pages. */
export function mqSections(c: MqCaps): Exclude<MqSection, "settings">[] {
  if (!c.enabled) return [];
  return ["live", "calls", "followups", ...(c.export ? (["reports"] as const) : [])];
}
