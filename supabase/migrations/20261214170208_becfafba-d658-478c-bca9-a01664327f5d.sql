UPDATE public.wf_customer_settings SET model='student' WHERE model<>'student';
ALTER TABLE public.wf_customer_settings ALTER COLUMN model SET DEFAULT 'student';

DO $d$ DECLARE s text; BEGIN
 s := pg_get_functiondef('public.wf_customer_link(uuid,uuid,text,uuid,text,text,text)'::regprocedure);
 s := replace(s, $$FROM wf_customer_settings WHERE org_id=_org),'guardian')$$, $$FROM wf_customer_settings WHERE org_id=_org AND false),'student')$$);
 s := replace(s, $$IF _basis NOT IN ('external_id','national_id','phone','email','manual','create')$$, $$IF _basis NOT IN ('external_id','national_id','manual','create')$$);
 EXECUTE s;
END $d$;

CREATE OR REPLACE FUNCTION public.wf_customer_model_set(_org uuid, _model text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN RAISE EXCEPTION 'نموذج العميل المحاسبي ثابت: كل طالب عميل مستقل في وافق'; END $f$;

CREATE OR REPLACE FUNCTION public.wf_customer_matches(_org uuid, _conn uuid, _q text DEFAULT NULL, _filter text DEFAULT 'all', _limit integer DEFAULT 50, _offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE res jsonb; q text := nullif(btrim(_q),'');
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'view'); PERFORM _wf_conn_of(_org,_conn);
 WITH c AS (SELECT r.external_id cid, r.synced_at, coalesce(nullif(r.payload->>'name_ar',''),r.payload->>'name') cname, nullif(r.payload->>'external_id','') ext,
     (SELECT array_agg(regexp_replace(coalesce(x->>'identification_number',x->>'number',x->>'value',''),'\s','','g')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.payload->'company_identification')='array' THEN r.payload->'company_identification' ELSE '[]' END) x) ids
   FROM wf_reference r WHERE r.connection_id=_conn AND r.resource='customers' AND r.removed_at IS NULL),
 parties AS (
   SELECT 'student'::text kind, st.id, st.full_name name, st.full_name, st.national_id nid, s.name school, 'RZ-S-'||st.id ref,
     g.full_name guardian_name, g.national_id guardian_nid
   FROM students st JOIN schools s ON s.id=st.school_id
   LEFT JOIN LATERAL (SELECT gg.full_name, gg.national_id FROM student_guardians sg JOIN guardians gg ON gg.id=sg.guardian_id WHERE sg.student_id=st.id ORDER BY sg.can_follow DESC, sg.created_at LIMIT 1) g ON true
   WHERE s.org_id=_org),
 sug AS (
   SELECT pa.id pid, c.cid, c.cname, CASE WHEN c.ext=pa.ref THEN 'external_id' ELSE 'national_id' END basis
   FROM parties pa JOIN c ON c.ext=pa.ref OR (pa.nid IS NOT NULL AND pa.nid=ANY(c.ids))),
 rows AS (
   SELECT pa.*, l.id link_id, l.status, l.wafeq_contact_id, l.basis,
     (SELECT cname FROM c WHERE c.cid=l.wafeq_contact_id) linked_name,
     (SELECT synced_at FROM c WHERE c.cid=l.wafeq_contact_id) synced_at,
     (SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.cid,'name',x.cname,'basis',x.basis,
        'taken', EXISTS(SELECT 1 FROM wf_customer_links y WHERE y.connection_id=_conn AND y.wafeq_contact_id=x.cid AND y.status='linked'),
        'shared', (SELECT count(*) FROM sug z WHERE z.cid=x.cid)>1)),'[]') FROM sug x WHERE x.pid=pa.id) suggestions
   FROM parties pa LEFT JOIN wf_customer_links l ON l.connection_id=_conn AND l.party_kind='student' AND l.party_id=pa.id AND l.status<>'unlinked'
   WHERE q IS NULL OR pa.name ILIKE '%'||q||'%' OR pa.nid=q OR pa.guardian_name ILIKE '%'||q||'%' OR pa.guardian_nid=q OR pa.ref=q),
 r2 AS (SELECT *, EXISTS(SELECT 1 FROM jsonb_array_elements(suggestions) e WHERE (e->>'shared')::boolean OR (e->>'taken')::boolean) OR jsonb_array_length(suggestions)>1 conflict FROM rows),
 f AS (SELECT * FROM r2 WHERE _filter='all' OR (_filter='linked' AND status='linked') OR (_filter='pending' AND status='pending_create')
        OR (_filter='conflict' AND status IS NULL AND conflict)
        OR (_filter='suggested' AND status IS NULL AND jsonb_array_length(suggestions)>0) OR (_filter='unmatched' AND status IS NULL AND jsonb_array_length(suggestions)=0))
 SELECT jsonb_build_object('model','student','total',(SELECT count(*) FROM f),
   'counts',(SELECT jsonb_build_object('all',count(*),'linked',count(*) FILTER (WHERE status='linked'),'pending',count(*) FILTER (WHERE status='pending_create'),
      'conflict',count(*) FILTER (WHERE status IS NULL AND conflict),
      'suggested',count(*) FILTER (WHERE status IS NULL AND jsonb_array_length(suggestions)>0),'unmatched',count(*) FILTER (WHERE status IS NULL AND jsonb_array_length(suggestions)=0)) FROM r2),
   'wafeq_customers',(SELECT count(*) FROM c),
   'wafeq_unlinked',(SELECT count(*) FROM c WHERE NOT EXISTS(SELECT 1 FROM wf_customer_links x WHERE x.connection_id=_conn AND x.wafeq_contact_id=c.cid AND x.status='linked')),
   'unlinked_contacts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.cid,'name',c.cname,'ext',c.ext)) FROM c WHERE NOT EXISTS(SELECT 1 FROM wf_customer_links x WHERE x.connection_id=_conn AND x.wafeq_contact_id=c.cid AND x.status='linked')),'[]'),
   'rows',coalesce((SELECT jsonb_agg(to_jsonb(z)) FROM (SELECT * FROM f ORDER BY name LIMIT least(greatest(_limit,1),200) OFFSET greatest(_offset,0)) z),'[]'))
 INTO res;
 RETURN res;
END $function$;