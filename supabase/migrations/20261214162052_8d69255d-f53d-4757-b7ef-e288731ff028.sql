-- Accounting customer model + explicit Rikaz↔Wafeq customer links (never by name alone, never auto-creating students).
CREATE TABLE public.wf_customer_settings(
 org_id uuid PRIMARY KEY REFERENCES public.organizations(id),
 model text NOT NULL DEFAULT 'guardian' CHECK (model IN ('guardian','student')),
 updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.wf_customer_links(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id),
 connection_id uuid NOT NULL REFERENCES public.wf_connections(id),
 party_kind text NOT NULL CHECK (party_kind IN ('guardian','student')),
 party_id uuid NOT NULL,
 wafeq_contact_id text,
 status text NOT NULL CHECK (status IN ('linked','pending_create','unlinked')),
 basis text NOT NULL CHECK (basis IN ('external_id','national_id','phone','email','manual','create')),
 reason text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
 ended_by uuid, ended_at timestamptz, end_reason text);
CREATE UNIQUE INDEX wf_customer_links_party_live ON public.wf_customer_links(connection_id, party_kind, party_id) WHERE status<>'unlinked';
CREATE UNIQUE INDEX wf_customer_links_contact_live ON public.wf_customer_links(connection_id, wafeq_contact_id) WHERE status='linked';
CREATE INDEX wf_customer_links_org_idx ON public.wf_customer_links(org_id);
GRANT ALL ON public.wf_customer_settings, public.wf_customer_links TO service_role;
ALTER TABLE public.wf_customer_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wf_customer_links ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._wf_digits(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
 SELECT nullif(right(regexp_replace(translate(coalesce(_t,''),'٠١٢٣٤٥٦٧٨٩','0123456789'),'\D','','g'),9),'') $$;

CREATE OR REPLACE FUNCTION public._wf_conn_of(_org uuid, _conn uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN IF NOT EXISTS(SELECT 1 FROM wf_connections WHERE id=_conn AND org_id=_org AND archived_at IS NULL) THEN RAISE EXCEPTION 'الاتصال غير موجود' USING errcode='42501'; END IF; END $$;

CREATE OR REPLACE FUNCTION public.wf_customer_model_set(_org uuid, _model text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cur text := coalesce((SELECT model FROM wf_customer_settings WHERE org_id=_org),'guardian');
BEGIN
 IF NOT _wf_owner(_org, auth.uid()) THEN RAISE EXCEPTION 'لمدير النظام فقط' USING errcode='42501'; END IF;
 IF _model NOT IN ('guardian','student') THEN RAISE EXCEPTION 'نموذج غير صالح'; END IF;
 -- Never changed retroactively: once any customer link exists the model is fixed.
 IF _model<>cur AND EXISTS(SELECT 1 FROM wf_customer_links WHERE org_id=_org) THEN RAISE EXCEPTION 'لا يمكن تغيير نموذج العميل بعد وجود ربط عملاء'; END IF;
 INSERT INTO wf_customer_settings(org_id,model,updated_by) VALUES(_org,_model,auth.uid()) ON CONFLICT(org_id) DO UPDATE SET model=excluded.model, updated_by=auth.uid(), updated_at=now();
END $$;

-- Rikaz parties (per the model) with their live link and strong-identifier suggestions from synced Wafeq customers.
CREATE OR REPLACE FUNCTION public.wf_customer_matches(_org uuid, _conn uuid, _q text DEFAULT NULL, _filter text DEFAULT 'all', _limit int DEFAULT 50, _offset int DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE mdl text := coalesce((SELECT model FROM wf_customer_settings WHERE org_id=_org),'guardian'); res jsonb; q text := nullif(btrim(_q),'');
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'view'); PERFORM _wf_conn_of(_org,_conn);
 WITH c AS (SELECT r.external_id cid, r.payload p, coalesce(nullif(r.payload->>'name_ar',''),r.payload->>'name') cname, nullif(r.payload->>'external_id','') ext,
     _wf_digits(r.payload->>'phone') ph, lower(nullif(btrim(r.payload->>'email'),'')) em,
     (SELECT array_agg(regexp_replace(coalesce(x->>'identification_number',x->>'number',x->>'value',''),'\s','','g')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.payload->'company_identification')='array' THEN r.payload->'company_identification' ELSE '[]' END) x) ids
   FROM wf_reference r WHERE r.connection_id=_conn AND r.resource='customers' AND r.removed_at IS NULL),
 parties AS (
   SELECT 'guardian'::text kind, g.id, coalesce(g.display_name,g.full_name) name, g.national_id nid, _wf_digits(g.phone) ph, lower(nullif(btrim(g.email),'')) em, s.name school
     FROM guardians g JOIN schools s ON s.id=g.school_id WHERE mdl='guardian' AND s.org_id=_org
   UNION ALL
   SELECT 'student', st.id, st.full_name, st.national_id, NULL, NULL, s.name FROM students st JOIN schools s ON s.id=st.school_id WHERE mdl='student' AND s.org_id=_org),
 rows AS (
   SELECT pa.*, l.id link_id, l.status, l.wafeq_contact_id, l.basis,
     (SELECT cname FROM c WHERE c.cid=l.wafeq_contact_id) linked_name,
     (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.cid,'name',c.cname,'basis',
        CASE WHEN c.ext=('RZ-'||upper(left(pa.kind,1))||'-'||pa.id) THEN 'external_id' WHEN pa.nid IS NOT NULL AND pa.nid=ANY(c.ids) THEN 'national_id' WHEN pa.ph IS NOT NULL AND pa.ph=c.ph THEN 'phone' ELSE 'email' END,
        'taken', EXISTS(SELECT 1 FROM wf_customer_links x WHERE x.connection_id=_conn AND x.wafeq_contact_id=c.cid AND x.status='linked'))),'[]')
      FROM c WHERE c.ext=('RZ-'||upper(left(pa.kind,1))||'-'||pa.id) OR (pa.nid IS NOT NULL AND pa.nid=ANY(c.ids)) OR (pa.ph IS NOT NULL AND pa.ph=c.ph) OR (pa.em IS NOT NULL AND pa.em=c.em)) suggestions
   FROM parties pa LEFT JOIN wf_customer_links l ON l.connection_id=_conn AND l.party_kind=pa.kind AND l.party_id=pa.id AND l.status<>'unlinked'
   WHERE q IS NULL OR pa.name ILIKE '%'||q||'%' OR pa.nid=q OR pa.ph=_wf_digits(q)),
 f AS (SELECT * FROM rows WHERE _filter='all' OR (_filter='linked' AND status='linked') OR (_filter='pending' AND status='pending_create')
        OR (_filter='suggested' AND status IS NULL AND jsonb_array_length(suggestions)>0) OR (_filter='unmatched' AND status IS NULL AND jsonb_array_length(suggestions)=0))
 SELECT jsonb_build_object('model',mdl,'total',(SELECT count(*) FROM f),
   'counts',(SELECT jsonb_build_object('all',count(*),'linked',count(*) FILTER (WHERE status='linked'),'pending',count(*) FILTER (WHERE status='pending_create'),
      'suggested',count(*) FILTER (WHERE status IS NULL AND jsonb_array_length(suggestions)>0),'unmatched',count(*) FILTER (WHERE status IS NULL AND jsonb_array_length(suggestions)=0)) FROM rows),
   'wafeq_customers',(SELECT count(*) FROM c),
   'wafeq_unlinked',(SELECT count(*) FROM c WHERE NOT EXISTS(SELECT 1 FROM wf_customer_links x WHERE x.connection_id=_conn AND x.wafeq_contact_id=c.cid AND x.status='linked')),
   'rows',coalesce((SELECT jsonb_agg(to_jsonb(z) - 'ph' - 'em') FROM (SELECT * FROM f ORDER BY name LIMIT least(greatest(_limit,1),200) OFFSET greatest(_offset,0)) z),'[]'))
 INTO res;
 RETURN res;
END $$;

-- Link one Rikaz party to one synced Wafeq customer. Manual basis needs a reason; a name match is never a basis.
CREATE OR REPLACE FUNCTION public.wf_customer_link(_org uuid, _conn uuid, _kind text, _party uuid, _contact text, _basis text, _reason text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE mdl text := coalesce((SELECT model FROM wf_customer_settings WHERE org_id=_org),'guardian'); v uuid;
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'reconcile'); PERFORM _wf_conn_of(_org,_conn);
 IF _kind<>mdl THEN RAISE EXCEPTION 'نوع العميل لا يطابق نموذج العميل المعتمد'; END IF;
 IF _basis NOT IN ('external_id','national_id','phone','email','manual','create') THEN RAISE EXCEPTION 'أساس الربط غير صالح'; END IF;
 IF _basis='manual' AND length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'الربط اليدوي يحتاج سببًا واضحًا'; END IF;
 IF _kind='guardian' AND NOT EXISTS(SELECT 1 FROM guardians g JOIN schools s ON s.id=g.school_id WHERE g.id=_party AND s.org_id=_org) THEN RAISE EXCEPTION 'ولي الأمر خارج المجموعة' USING errcode='42501'; END IF;
 IF _kind='student' AND NOT EXISTS(SELECT 1 FROM students st JOIN schools s ON s.id=st.school_id WHERE st.id=_party AND s.org_id=_org) THEN RAISE EXCEPTION 'الطالب خارج المجموعة' USING errcode='42501'; END IF;
 IF _basis='create' THEN
  INSERT INTO wf_customer_links(org_id,connection_id,party_kind,party_id,status,basis,reason,created_by) VALUES(_org,_conn,_kind,_party,'pending_create','create',_reason,auth.uid()) RETURNING id INTO v;
  RETURN v;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM wf_reference WHERE connection_id=_conn AND resource='customers' AND external_id=_contact AND removed_at IS NULL) THEN RAISE EXCEPTION 'عميل وافق غير موجود في المراجع المتزامنة'; END IF;
 INSERT INTO wf_customer_links(org_id,connection_id,party_kind,party_id,wafeq_contact_id,status,basis,reason,created_by) VALUES(_org,_conn,_kind,_party,_contact,'linked',_basis,_reason,auth.uid()) RETURNING id INTO v;
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'الطرف أو عميل وافق مرتبط مسبقًا — فك الربط أولًا';
END $$;

CREATE OR REPLACE FUNCTION public.wf_customer_unlink(_org uuid, _link uuid, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'reconcile');
 IF length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'سبب فك الربط مطلوب'; END IF;
 UPDATE wf_customer_links SET status='unlinked', ended_by=auth.uid(), ended_at=now(), end_reason=btrim(_reason) WHERE id=_link AND org_id=_org AND status<>'unlinked';
 IF NOT FOUND THEN RAISE EXCEPTION 'الربط غير موجود'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.wf_customer_history(_org uuid, _kind text, _party uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _wf_guard(_org, auth.uid(), 'view');
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('status',status,'contact',wafeq_contact_id,'basis',basis,'reason',reason,'at',created_at,'ended_at',ended_at,'end_reason',end_reason,
   'by',(SELECT full_name FROM profiles WHERE id=created_by)) ORDER BY created_at DESC) FROM wf_customer_links WHERE org_id=_org AND party_kind=_kind AND party_id=_party),'[]');
END $$;

REVOKE ALL ON FUNCTION public._wf_digits(text), public._wf_conn_of(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._wf_digits(text), public._wf_conn_of(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.wf_customer_model_set(uuid,text), public.wf_customer_matches(uuid,uuid,text,text,int,int), public.wf_customer_link(uuid,uuid,text,uuid,text,text,text), public.wf_customer_unlink(uuid,uuid,text), public.wf_customer_history(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wf_customer_model_set(uuid,text), public.wf_customer_matches(uuid,uuid,text,text,int,int), public.wf_customer_link(uuid,uuid,text,uuid,text,text,text), public.wf_customer_unlink(uuid,uuid,text), public.wf_customer_history(uuid,text,uuid) TO authenticated, service_role;