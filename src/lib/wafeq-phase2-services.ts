import { WAFEQ_PHASE2_ITEMS } from './wafeq-phase2-map';
import { p2Row, type P2Row } from './wafeq-phase2';
export const ORIGINAL_BRANCHES = { DHB: 'br_cDY2eGjheTXXkRaPN5tXoc', DHG: 'br_bhDpZ7MTuYeSsj9pv2FWg4', AJY: 'br_UvTqqAd37eZLzd3ErTg6vP', QAN: 'br_PAwMrUQ4stQfCZCJAfpow2' } as const;
// Verified existing phase-one links, not replacements or school-link writes.
export const WAFEQ_PHASE2_BRANCHES = { DHB: 'br_EzCPeqNu7EVPLympkWD7WH', DHG: 'br_PXkHQUgRqcUirChVrviAuL', AJY: 'br_FfTzYcDxGLzNWWFKPraxUT', QAN: 'br_Sk6MtzZAjvE8SAgjGBejj2' } as const;
export function serviceDimension(sku: string) {
  const map = WAFEQ_PHASE2_ITEMS.find(i => i.sku === sku); if (!map) throw new Error('الصنف ليس في الخريطة المعتمدة');
  const parts = sku.split('-'); return { ...map, kind: parts[1] === 'TUI' ? 'tuition' : 'transport', stageCode: parts[1] === 'TUI' ? parts[2] : '', level: parts[1] === 'TUI' ? parts[3] : '', transportOption: parts[1] === 'TRN' ? `${parts[2]}-${parts[3]}` : '' };
}
export function serviceBinding(source: P2Row, enrollment: P2Row, links: P2Row[], organization: unknown, revision: unknown, liveItems: P2Row[]) {
  const school = source['school_id'], year = source['year_id'], kind = source['kind'];
  const transport = p2Row(source['transport']);
  const type = String(transport['type'] ?? '');
  const matches = links.filter(l => l['school_id'] === school && l['year_id'] === year && l['kind'] === kind && (kind === 'tuition' ? l['stage_id'] === enrollment['stage_id'] && l['grade_id'] === enrollment['grade_id'] : l['source_transport_type'] === type && !!type));
  if (matches.length !== 1 || matches[0]?.['approved'] !== true) return { blocker: 'يلزم ربط الخدمة حسب الفرع والعام والمرحلة والصف أو خيار النقل' };
  const link = matches[0]!, item = liveItems.find(i => i['sku'] === link['sku'] && i['state'] === 'verified');
  if (link['wafeq_organization_id'] !== organization || link['connection_revision'] !== revision || item?.['itemId'] !== link['wafeq_item_id']) return { blocker: 'ربط الخدمة غير متحقق أو تغيرت المنشأة أو المراجع' };
  return { itemId: String(link['wafeq_item_id']), description: serviceDimension(String(link['sku'])).name_ar.split(' | ').slice(1).join(' | ') };
}
export function readableDocument(document: P2Row, contact: string, family: boolean, branchIds: string[], organization: string) {
  const docContact = String(p2Row(document['contact'])['id'] ?? document['contact']);
  const branch = String(p2Row(document['branch'])['id'] ?? document['branch']);
  const docOrg = document['organization'] ? String(p2Row(document['organization'])['id'] ?? document['organization']) : organization;
  return docContact === contact && docOrg === organization && branchIds.includes(branch) && (!family || document['status'] === 'SENT');
}
