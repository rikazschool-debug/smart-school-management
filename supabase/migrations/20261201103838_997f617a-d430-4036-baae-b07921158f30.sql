CREATE OR REPLACE FUNCTION public._sf_setup_year_guard(_school uuid, _year uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE y academic_years;
BEGIN
 SELECT * INTO y FROM academic_years WHERE id=_year AND school_id=_school FOR SHARE;
 IF y.id IS NULL THEN RAISE EXCEPTION 'العام خارج المدرسة'; END IF;
 IF y.status='closed' THEN RAISE EXCEPTION 'العام مغلق — التهيئة المالية للقراءة فقط' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public._sf_setup_year_guard(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_setup_year_guard(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._sf_discount_setup_locked(d public.sf_discounts) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM academic_years y JOIN schools s ON s.id=y.school_id
 WHERE s.org_id=d.org_id AND y.name=d.year_key AND y.status='closed'
 AND (cardinality(d.school_ids)=0 OR y.school_id=ANY(d.school_ids))
 AND (cardinality(d.stage_ids)=0 OR EXISTS(SELECT 1 FROM stages st WHERE st.school_id=y.school_id AND st.id=ANY(d.stage_ids)))
 AND (cardinality(d.grade_ids)=0 OR EXISTS(SELECT 1 FROM grades g WHERE g.school_id=y.school_id AND g.id=ANY(d.grade_ids))));
$$;
REVOKE ALL ON FUNCTION public._sf_discount_setup_locked(public.sf_discounts) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_discount_setup_locked(public.sf_discounts) TO service_role;

CREATE OR REPLACE FUNCTION public._sf_discount_setup_guard(d public.sf_discounts) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE y academic_years;
BEGIN
 -- Lock all relevant years, including open ones, to serialize with school_year_approve.
 FOR y IN SELECT y.* FROM academic_years y JOIN schools s ON s.id=y.school_id
 WHERE s.org_id=d.org_id AND y.name=d.year_key
 AND (cardinality(d.school_ids)=0 OR y.school_id=ANY(d.school_ids))
 AND (cardinality(d.stage_ids)=0 OR EXISTS(SELECT 1 FROM stages st WHERE st.school_id=y.school_id AND st.id=ANY(d.stage_ids)))
 AND (cardinality(d.grade_ids)=0 OR EXISTS(SELECT 1 FROM grades g WHERE g.school_id=y.school_id AND g.id=ANY(d.grade_ids)))
 ORDER BY y.id FOR SHARE OF y
 LOOP
  IF y.status='closed' THEN RAISE EXCEPTION 'العام مغلق في مدرسة ضمن نطاق الخصم — التهيئة المالية للقراءة فق��' USING ERRCODE='42501'; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._sf_discount_setup_guard(public.sf_discounts) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_discount_setup_guard(public.sf_discounts) TO service_role;

CREATE OR REPLACE FUNCTION public._sf_setup_closed_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='sf_prices' THEN
  IF TG_OP<>'INSERT' THEN PERFORM _sf_setup_year_guard(OLD.school_id,OLD.year_id); END IF;
  IF TG_OP<>'DELETE' THEN PERFORM _sf_setup_year_guard(NEW.school_id,NEW.year_id); END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN PERFORM _sf_discount_setup_guard(OLD); END IF;
  IF TG_OP<>'DELETE' THEN PERFORM _sf_discount_setup_guard(NEW); END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._sf_setup_closed_trg() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_setup_closed_trg() TO service_role;
CREATE TRIGGER sf_prices_closed_setup BEFORE INSERT OR UPDATE OR DELETE ON public.sf_prices FOR EACH ROW EXECUTE FUNCTION public._sf_setup_closed_trg();
CREATE TRIGGER sf_discounts_closed_setup BEFORE INSERT OR UPDATE OR DELETE ON public.sf_discounts FOR EACH ROW EXECUTE FUNCTION public._sf_setup_closed_trg();

CREATE OR REPLACE FUNCTION public.sf_copy_prices(_school uuid,_from uuid,_to uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 PERFORM _sf_guard(_school,'setup');
 IF _from=_to OR NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_from AND school_id=_school) OR NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_to AND school_id=_school) THEN RAISE EXCEPTION 'اختر عامين مختلفين من الفرع'; END IF;
 -- Validate destination even when the source has no prices or all rows conflict.
 PERFORM _sf_setup_year_guard(_school,_to);
 INSERT INTO sf_prices(school_id,year_id,kind,grade_id,transport_type,term1,term2,notes)
 SELECT school_id,_to,kind,grade_id,transport_type,term1,term2,notes FROM sf_prices WHERE school_id=_school AND year_id=_from ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 PERFORM _sf_event(_school,null,'copy_prices',_to,null,jsonb_build_object('from',_from,'count',n));
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.sf_copy_prices(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sf_copy_prices(uuid,uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.sf_setup(_school uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid;
BEGIN
 PERFORM _sf_guard(_school,'setup'); SELECT org_id INTO o FROM schools WHERE id=_school;
 RETURN jsonb_build_object(
 'prices',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at) FROM sf_prices p WHERE school_id=_school),'[]'),
 'discounts',coalesce((SELECT jsonb_agg(to_jsonb(d)||jsonb_build_object('setup_locked',_sf_discount_setup_locked(d),'date_status',CASE WHEN NOT active THEN 'disabled' WHEN _sf_today()<starts THEN 'scheduled' WHEN _sf_today()>ends THEN 'expired' ELSE 'active' END)) FROM sf_discounts d WHERE org_id=o),'[]'),
 'years',coalesce((SELECT jsonb_agg(to_jsonb(y)) FROM academic_years y WHERE school_id=_school),'[]'),
 'grades',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'stage_id',g.stage_id,'stage',(SELECT name FROM stages WHERE id=g.stage_id))) FROM grades g WHERE school_id=_school),'[]'),
 'schools',coalesce((SELECT jsonb_agg(jsonb_build_object('id',sc.id,'name',sc.name)) FROM schools sc WHERE org_id=o),'[]'),
 'integration',jsonb_build_object('mode','disabled','mappings',coalesce((SELECT mappings FROM sf_settings WHERE org_id=o),'{}')));
END $$;
REVOKE ALL ON FUNCTION public.sf_setup(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sf_setup(uuid) TO authenticated,service_role;