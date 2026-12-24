export const CHANNEL_SEARCH_KEYS = [
  "ch_tab",
  "ch_q",
  "ch_school",
  "ch_type",
  "ch_state",
  "ch_method",
  "ch_outlet",
  "ch_edit",
  "dues_tab",
] as const;
export function channelSearch(value: Record<string, unknown>) {
  return Object.fromEntries(
    CHANNEL_SEARCH_KEYS.flatMap((key) =>
      typeof value[key] === "string" ? [[key, value[key]]] : [],
    ),
  ) as Partial<Record<(typeof CHANNEL_SEARCH_KEYS)[number], string>>;
}
export function channelTarget(
  previous: Record<string, unknown>,
  school = "",
  method = "",
  outlet = "",
) {
  return {
    ...previous,
    v: "channels" as const,
    ch_tab: "channels",
    ch_school: school,
    ch_method: method,
    ch_outlet: outlet,
    ch_edit: method || outlet ? "1" : "",
  };
}
/** An explicit outlet or method never falls back to a different record. */
export function collectionTarget(
  methods: Record<string, unknown>[],
  outlets: Record<string, unknown>[],
  school: string,
  method: string,
  outlet: string,
) {
  const targetOutlet = outlet
    ? outlets.find((o) => o["id"] === outlet && (!school || o["school_id"] === school))
    : undefined;
  if (outlet && !targetOutlet) return {};
  const candidates = methods.filter(
    (m) =>
      (!method || m["id"] === method) &&
      (!targetOutlet ||
        (Array.isArray(targetOutlet["methods"]) && targetOutlet["methods"].includes(m["id"]))) &&
      (!school ||
        targetOutlet ||
        (Array.isArray(m["school_ids"]) && m["school_ids"].includes(school))),
  );
  const targetMethod =
    method || targetOutlet ? (candidates.length === 1 ? candidates[0] : undefined) : undefined;
  return { targetMethod, targetOutlet };
}
export function paymentMappingTarget(
  previous: Record<string, unknown>,
  school: string,
  method: string,
  outlet: string,
  base: string,
) {
  return {
    ...previous,
    v: "wafeq" as const,
    wf_tab: "payments",
    wf_school: school,
    wf_payment: method,
    wf_outlet: outlet,
    wf_filter: `missing:payment.${base}`,
  };
}
