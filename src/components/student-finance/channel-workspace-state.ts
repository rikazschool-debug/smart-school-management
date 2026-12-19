export const CHANNEL_SEARCH_KEYS = ['ch_tab', 'ch_q', 'ch_school', 'ch_type', 'ch_state', 'ch_method', 'ch_outlet', 'dues_tab'] as const;
export function channelSearch(value: Record<string, unknown>) {
  return Object.fromEntries(CHANNEL_SEARCH_KEYS.flatMap(key => typeof value[key] === 'string' ? [[key, value[key]]] : [])) as Partial<Record<(typeof CHANNEL_SEARCH_KEYS)[number], string>>;
}
export function channelTarget(previous: Record<string, unknown>, school = '', method = '', outlet = '') {
  return { ...previous, v: 'channels' as const, ch_tab: 'channels', ch_school: school, ch_method: method, ch_outlet: outlet };
}
export function paymentMappingTarget(previous: Record<string, unknown>, school: string, method: string, outlet: string, base: string) {
  return { ...previous, v: 'wafeq' as const, wf_tab: 'payments', wf_school: school, wf_payment: method, wf_outlet: outlet, wf_filter: `missing:payment.${base}` };
}
