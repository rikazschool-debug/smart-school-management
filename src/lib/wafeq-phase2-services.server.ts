import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { phase2Access, phase2Read } from './wafeq-phase2.server';
import { WAFEQ_PHASE2_BRANCHES, serviceDimension, serviceCoverage, serviceSkuForSource } from './wafeq-phase2-services';
import { WAFEQ_PHASE2_ORGANIZATION } from './wafeq-phase2-map';
import { p2Rows, verifyPhase2Items, type P2Row } from './wafeq-phase2';
export async function serviceSetup(actor: string, org: string, connection: string, school = '', year = '') {
  const secret = await phase2Access(actor, org, connection);
  const [schools, links] = await Promise.all([supabaseAdmin.from('schools').select('id,name').eq('org_id', org).eq('kind', 'school').eq('is_active', true), supabaseAdmin.from('wf_phase2_service_links').select('*').eq('connection_id', connection)]);
  if (schools.error || links.error) throw new Error('تعذر قراءة ربط الخدمات');
  if (!school) return { schools: schools.data, links: links.data, years: [], grades: [], stages: [] };
  if (!schools.data.some(s => s.id === school)) throw new Error('المدرسة خارج المجموعة');
  const years = await supabaseAdmin.from('academic_years').select('id,name').eq('school_id', school).eq('available', true);
  if (years.error) throw new Error('تعذر قراءة الأعوام');
  let grades: P2Row[] = [], stages: P2Row[] = [], coverage: P2Row[] = [];
  if (year) {
    if (!years.data.some(y => y.id === year)) throw new Error('العام غير متاح');
    const [g, st] = await Promise.all([supabaseAdmin.from('school_year_grades').select('grade_id,grades(id,name,stage_id)').eq('school_id', school).eq('year_id', year), supabaseAdmin.from('school_year_stages').select('stage_id,stages(id,name)').eq('school_id', school).eq('year_id', year)]);
    if (g.error || st.error) throw new Error('تعذر قراءة هيكل العام'); grades = p2Rows(g.data).map(x => x['grades'] as P2Row); stages = p2Rows(st.data).map(x => x['stages'] as P2Row);
    const transports = await supabaseAdmin.from('sf_transport').select('transport_type').eq('school_id', school).eq('year_id', year).eq('active', true).limit(1000);
    if (transports.error || transports.data.length === 1000) throw new Error('تعذر اكتمال قراءة خيارات النقل؛ لا تُفترض تغطيتها');
    const live = verifyPhase2Items(await phase2Read(actor, org, connection, 'items', 'items'));
    coverage = serviceCoverage(school, year, grades, transports.data.map(t => String(t.transport_type)), p2Rows(links.data), secret['wafeq_organization_id'], secret['revision'], live);
  }
  return { schools: schools.data, links: links.data, years: years.data, grades, stages, coverage };
}
export async function serviceSave(actor: string, org: string, connection: string, input: P2Row) {
  const secret = await phase2Access(actor, org, connection);
  if (secret['wafeq_organization_id'] !== WAFEQ_PHASE2_ORGANIZATION) throw new Error('خريطة Items.xlsx تخص منشأة الراء التجريبية فقط');
  const dimension = serviceDimension(String(input['sku']));
  const p = { ...input, branch_code: dimension.branch_code, kind: dimension.kind, transport_option: dimension.transportOption, wafeq_item_id: dimension.wafeq_item_id };
  let proof: P2Row = {};
  if (input['approved'] === true) {
    const items = await phase2Read(actor, org, connection, 'items', 'items');
    const matches = items.filter(i => i['id'] === dimension.wafeq_item_id && i['sku'] === dimension.sku && i['is_active'] !== false);
    if (matches.length !== 1 || items.filter(i => i['sku'] === dimension.sku).length !== 1) throw new Error('الصنف غير متحقق في المنشأة؛ يمكن حفظ ربط مسودة فقط'); proof = matches[0]!;
    const branch = await supabaseAdmin.from('wf_school_links').select('branch_id').eq('connection_id', connection).eq('school_id', String(input['school_id'])).eq('approved', true).single();
    if (branch.error || branch.data.branch_id !== WAFEQ_PHASE2_BRANCHES[dimension.branch_code]) throw new Error('معرّف الفرع لا يطابق الربط المتحقق للمنشأة؛ لم يتغير الربط الحالي');
  }
  const r = await supabaseAdmin.rpc('_wf_p2_service_save', { _actor: actor, _org: org, _connection: connection, _p: p as never, _proof: proof as never });
  if (r.error) throw new Error('تعذر الحفظ؛ تحقق من المدرسة والعام والمرحلة والصف وخريطة الخدمة');
  const persisted = await supabaseAdmin.from('wf_phase2_service_links').select('*').eq('id', String(r.data)).eq('connection_id', connection).single();
  const current = await phase2Access(actor, org, connection);
  if (persisted.error || !persisted.data || current['revision'] !== secret['revision'] || current['wafeq_organization_id'] !== secret['wafeq_organization_id'] || ['school_id','year_id','stage_id','grade_id','source_transport_type','sku','approved'].some(key => (persisted.data as unknown as P2Row)[key] !== input[key])) throw new Error('حُفظ الطلب لكن لم تتأكد إعادة قراءته بنفس البيانات والاتصال؛ أعد القراءة قبل الاعتماد');
  return { id: r.data, approved: input['approved'] === true, localOnly: true, persistenceVerified: true };
}
/** One owner-confirmed action approves only exact workbook mappings; every row is independently reread. */
export async function approveServiceMatches(actor: string, org: string, connection: string, school: string, year: string) {
  const setup = await serviceSetup(actor, org, connection, school, year);
  if (!setup.years.some(y => y.id === year)) throw new Error('العام غير متاح');
  const branchLink = await supabaseAdmin.from('wf_school_links').select('branch_id').eq('connection_id', connection).eq('school_id', school).eq('approved', true).single();
  const branchCode = Object.entries(WAFEQ_PHASE2_BRANCHES).find(([, id]) => id === branchLink.data?.branch_id)?.[0];
  if (branchLink.error || !branchCode) throw new Error('يلزم ربط فرع متحقق قبل اعتماد الخدمات');
  if (!setup.coverage) throw new Error('تعذر قراءة تغطية الخدمات');
  const requests: P2Row[] = setup.grades.map(grade => ({ school_id: school, year_id: year, stage_id: grade['stage_id'], grade_id: grade['id'], source_transport_type: '', sku: serviceSkuForSource({ branchCode, stageName: String(setup.stages.find(s => s['id'] === grade['stage_id'])?.['name'] ?? ''), gradeName: String(grade['name'] ?? '') }), approved: true }));
  for (const type of [...new Set(setup.coverage.filter(c => c['kind'] === 'transport').map(c => String(c['source_transport_type'])))]) requests.push({ school_id: school, year_id: year, stage_id: null, grade_id: null, source_transport_type: type, sku: serviceSkuForSource({ branchCode, transportType: type }), approved: true });
  let approved = 0, skipped = 0;
  for (const request of requests) {
    if (!request['sku']) { skipped++; continue; }
    const saved = await serviceSave(actor, org, connection, request);
    if (!saved.persistenceVerified) throw new Error('لم يثبت حفظ ربط الخدمة؛ توقف الاعتماد');
    approved++;
  }
  return { approved, skipped, total: requests.length, persistenceVerified: true, localOnly: true };
}
