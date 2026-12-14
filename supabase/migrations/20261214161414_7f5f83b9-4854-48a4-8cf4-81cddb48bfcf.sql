-- Central collection methods and outlets (owner-managed, independent of academic year).
CREATE TABLE public.sf_pay_methods(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id),
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9_-]{2,30}$'),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
 base_method text NOT NULL CHECK (base_method IN ('cash','bank','mada','credit_card','electronic','other')),
 school_ids uuid[] NOT NULL DEFAULT '{}',
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(org_id, code));
CREATE TABLE public.sf_outlets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id),
 school_id uuid NOT NULL REFERENCES public.schools(id),
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9_-]{2,30}$'),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
 kind text NOT NULL CHECK (kind IN ('cash_box','pos','bank_account','e_payment','other')),
 responsible_user uuid,
 tid text, mid text, bank_name text, bank_account_ref text,
 wafeq_account_id text,
 starts date,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(org_id, code));
CREATE TABLE public.sf_outlet_methods(outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id) ON DELETE CASCADE, method_id uuid NOT NULL REFERENCES public.sf_pay_methods(id), PRIMARY KEY(outlet_id, method_id));
CREATE TABLE public.sf_outlet_users(outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id) ON DELETE CASCADE, user_id uuid NOT NULL, PRIMARY KEY(outlet_id, user_id));
CREATE TABLE public.sf_channel_settings(org_id uuid PRIMARY KEY REFERENCES public.organizations(id), enforced boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid);
CREATE INDEX sf_pay_methods_org_idx ON public.sf_pay_methods(org_id);
CREATE INDEX sf_outlets_org_idx ON public.sf_outlets(org_id);
CREATE INDEX sf_outlets_school_idx ON public.sf_outlets(school_id);
CREATE INDEX sf_outlet_methods_method_idx ON public.sf_outlet_methods(method_id);
CREATE INDEX sf_outlet_users_user_idx ON public.sf_outlet_users(user_id);
GRANT ALL ON public.sf_pay_methods, public.sf_outlets, public.sf_outlet_methods, public.sf_outlet_users, public.sf_channel_settings TO service_role;
ALTER TABLE public.sf_pay_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_outlets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_outlet_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_outlet_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_channel_settings ENABLE ROW LEVEL SECURITY;
-- RPC-only (sf_channels_* / sf_my_channels).

-- Each collection keeps who collected, where and how; student school stays sf_collections.school_id.
ALTER TABLE public.sf_collections ADD COLUMN method_id uuid REFERENCES public.sf_pay_methods(id), ADD COLUMN outlet_id uuid REFERENCES public.sf_outlets(id),
 ADD COLUMN collector_id uuid, ADD COLUMN collect_school_id uuid REFERENCES public.schools(id);
CREATE INDEX sf_collections_outlet_idx ON public.sf_collections(outlet_id);
CREATE INDEX sf_collections_method_idx ON public.sf_collections(method_id);

CREATE OR REPLACE FUNCTION public._sf_channel_owner(_org uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN IF auth.uid() IS NULL OR NOT is_org_owner(_org) THEN RAISE EXCEPTION 'تهيئة وسائل ومنافذ القبض لمدير النظام فقط' USING errcode='42501'; END IF; END $$;

CREATE OR REPLACE FUNCTION public.sf_channels_setup(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN jsonb_build_object(
  'enforced', coalesce((SELECT enforced FROM sf_channel_settings WHERE org_id=_org), false),
  'methods', coalesce((SELECT jsonb_agg(to_jsonb(m) || jsonb_build_object('used',(SELECT count(*) FROM sf_collections c WHERE c.method_id=m.id)) ORDER BY m.name) FROM sf_pay_methods m WHERE m.org_id=_org),'[]'),
  'outlets', coalesce((SELECT jsonb_agg(to_jsonb(o) || jsonb_build_object(
     'methods',(SELECT coalesce(jsonb_agg(method_id),'[]') FROM sf_outlet_methods WHERE outlet_id=o.id),
     'users',(SELECT coalesce(jsonb_agg(user_id),'[]') FROM sf_outlet_users WHERE outlet_id=o.id),
     'used',(SELECT count(*) FROM sf_collections c WHERE c.outlet_id=o.id)) ORDER BY o.name) FROM sf_outlets o WHERE o.org_id=_org),'[]'),
  -- Schools come straight from the schools registry, so new branches appear without re-definition.
  'schools', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'is_active',is_active) ORDER BY name) FROM schools WHERE org_id=_org),'[]'),
  'staff', coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',m.user_id,'name',coalesce(p.full_name,p.email,'—'))) FROM memberships m LEFT JOIN profiles p ON p.id=m.user_id WHERE m.org_id=_org AND m.is_active AND m.role NOT IN ('student','guardian')),'[]'),
  'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.external_id,'name',coalesce(r.payload->>'name_ar',r.payload->>'name_en',r.external_id),'code',r.payload->>'account_code','connection',r.connection_id) ORDER BY r.payload->>'account_code')
     FROM wf_references r JOIN wf_connections c ON c.id=r.connection_id WHERE c.org_id=_org AND r.resource='accounts' AND coalesce((r.payload->>'is_payment_enabled')::boolean,false) AND coalesce(r.active,true)),'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.sf_channels_set_enforced(_org uuid, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _sf_channel_owner(_org);
 INSERT INTO sf_channel_settings(org_id,enforced,updated_by) VALUES(_org,_on,auth.uid()) ON CONFLICT(org_id) DO UPDATE SET enforced=excluded.enforced, updated_at=now(), updated_by=auth.uid();
 INSERT INTO sf_events(org_id,action,actor,old,new) SELECT _org,'channels_enforced',auth.uid(),NULL,jsonb_build_object('enforced',_on) WHERE EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='sf_events' AND column_name='actor');
END $$;

CREATE OR REPLACE FUNCTION public.sf_method_save(_org uuid, _p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid := nullif(_p->>'id','')::uuid; sids uuid[] := coalesce(array(SELECT jsonb_array_elements_text(coalesce(_p->'school_ids','[]'))::uuid),'{}');
BEGIN PERFORM _sf_channel_owner(_org);
 IF EXISTS(SELECT 1 FROM unnest(sids) x WHERE NOT EXISTS(SELECT 1 FROM schools WHERE id=x AND org_id=_org)) THEN RAISE EXCEPTION 'مدرسة خارج المجموعة'; END IF;
 IF v IS NULL THEN INSERT INTO sf_pay_methods(org_id,code,name,base_method,school_ids) VALUES(_org,upper(btrim(_p->>'code')),btrim(_p->>'name'),_p->>'base_method',sids) RETURNING id INTO v;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM sf_pay_methods WHERE id=v AND org_id=_org) THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF;
  -- The base method decides approval (bank needs accountant review) so it cannot change once used.
  IF EXISTS(SELECT 1 FROM sf_collections WHERE method_id=v) AND _p->>'base_method' IS DISTINCT FROM (SELECT base_method FROM sf_pay_methods WHERE id=v) AND _p ? 'base_method' THEN RAISE EXCEPTION 'لا يمكن تغيير نوع وسيلة مستخدمة'; END IF;
  UPDATE sf_pay_methods SET name=coalesce(btrim(_p->>'name'),name), base_method=coalesce(_p->>'base_method',base_method), school_ids=CASE WHEN _p ? 'school_ids' THEN sids ELSE school_ids END, active=coalesce((_p->>'active')::boolean,active), updated_at=now() WHERE id=v;
 END IF;
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'رمز الوسيلة مستخدم';
END $$;

CREATE OR REPLACE FUNCTION public.sf_outlet_save(_org uuid, _p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid := nullif(_p->>'id','')::uuid; s uuid := nullif(_p->>'school_id','')::uuid; m uuid; u uuid;
BEGIN PERFORM _sf_channel_owner(_org);
 IF v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sf_outlets WHERE id=v AND org_id=_org) THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF;
 IF s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM schools WHERE id=s AND org_id=_org) THEN RAISE EXCEPTION 'مدرسة خارج المجموعة'; END IF;
 IF v IS NOT NULL AND s IS NOT NULL AND s<>(SELECT school_id FROM sf_outlets WHERE id=v) AND EXISTS(SELECT 1 FROM sf_collections WHERE outlet_id=v) THEN RAISE EXCEPTION 'لا يمكن نقل منفذ مستخدم إلى فرع آخر'; END IF;
 IF v IS NULL THEN
  INSERT INTO sf_outlets(org_id,school_id,code,name,kind,responsible_user,tid,mid,bank_name,bank_account_ref,wafeq_account_id,starts)
  VALUES(_org,s,upper(btrim(_p->>'code')),btrim(_p->>'name'),_p->>'kind',nullif(_p->>'responsible_user','')::uuid,nullif(_p->>'tid',''),nullif(_p->>'mid',''),nullif(_p->>'bank_name',''),nullif(_p->>'bank_account_ref',''),nullif(_p->>'wafeq_account_id',''),nullif(_p->>'starts','')::date) RETURNING id INTO v;
 ELSE
  UPDATE sf_outlets SET school_id=coalesce(s,school_id), name=coalesce(btrim(_p->>'name'),name), kind=coalesce(_p->>'kind',kind),
   responsible_user=CASE WHEN _p ? 'responsible_user' THEN nullif(_p->>'responsible_user','')::uuid ELSE responsible_user END,
   tid=CASE WHEN _p ? 'tid' THEN nullif(_p->>'tid','') ELSE tid END, mid=CASE WHEN _p ? 'mid' THEN nullif(_p->>'mid','') ELSE mid END,
   bank_name=CASE WHEN _p ? 'bank_name' THEN nullif(_p->>'bank_name','') ELSE bank_name END, bank_account_ref=CASE WHEN _p ? 'bank_account_ref' THEN nullif(_p->>'bank_account_ref','') ELSE bank_account_ref END,
   wafeq_account_id=CASE WHEN _p ? 'wafeq_account_id' THEN nullif(_p->>'wafeq_account_id','') ELSE wafeq_account_id END,
   starts=CASE WHEN _p ? 'starts' THEN nullif(_p->>'starts','')::date ELSE starts END, active=coalesce((_p->>'active')::boolean,active), updated_at=now() WHERE id=v;
 END IF;
 IF _p ? 'methods' THEN
  DELETE FROM sf_outlet_methods WHERE outlet_id=v;
  FOR m IN SELECT jsonb_array_elements_text(_p->'methods')::uuid LOOP
   IF NOT EXISTS(SELECT 1 FROM sf_pay_methods WHERE id=m AND org_id=_org) THEN RAISE EXCEPTION 'وسيلة خارج المجموعة'; END IF;
   INSERT INTO sf_outlet_methods VALUES(v,m);
  END LOOP;
 END IF;
 IF _p ? 'users' THEN
  DELETE FROM sf_outlet_users WHERE outlet_id=v;
  FOR u IN SELECT jsonb_array_elements_text(_p->'users')::uuid LOOP
   IF NOT EXISTS(SELECT 1 FROM memberships WHERE user_id=u AND org_id=_org AND is_active) THEN RAISE EXCEPTION 'الموظف ليس عضوًا في المجموعة'; END IF;
   INSERT INTO sf_outlet_users VALUES(v,u);
  END LOOP;
 END IF;
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'رمز المنفذ مستخدم';
END $$;

-- Delete only never-used entries; used ones are disabled to keep history.
CREATE OR REPLACE FUNCTION public.sf_channel_delete(_org uuid, _kind text, _id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _sf_channel_owner(_org);
 IF _kind='method' THEN
  IF EXISTS(SELECT 1 FROM sf_collections WHERE method_id=_id) OR EXISTS(SELECT 1 FROM sf_outlet_methods WHERE method_id=_id) THEN RAISE EXCEPTION 'الوسيلة مستخدمة أو مرتبطة بمنفذ — عطّلها بدل الحذف'; END IF;
  DELETE FROM sf_pay_methods WHERE id=_id AND org_id=_org;
 ELSIF _kind='outlet' THEN
  IF EXISTS(SELECT 1 FROM sf_collections WHERE outlet_id=_id) THEN RAISE EXCEPTION 'المنفذ مستخدم في عمليات سابقة — عطّله بدل الحذف'; END IF;
  DELETE FROM sf_outlets WHERE id=_id AND org_id=_org;
 ELSE RAISE EXCEPTION 'نوع غير صالح'; END IF;
END $$;

-- What the signed-in employee may use when collecting at a school.
CREATE OR REPLACE FUNCTION public.sf_my_channels(_school uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o uuid;
BEGIN
 PERFORM _sf_guard(_school,'collect'); SELECT org_id INTO o FROM schools WHERE id=_school;
 RETURN jsonb_build_object('enforced', coalesce((SELECT enforced FROM sf_channel_settings WHERE org_id=o), false),
  'outlets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'kind',x.kind,'school_id',x.school_id,'methods',
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'base_method',m.base_method) ORDER BY m.name),'[]') FROM sf_outlet_methods om JOIN sf_pay_methods m ON m.id=om.method_id
        WHERE om.outlet_id=x.id AND m.active AND (cardinality(m.school_ids)=0 OR x.school_id=ANY(m.school_ids)))) ORDER BY x.name)
    FROM sf_outlets x WHERE x.org_id=o AND x.active AND (x.starts IS NULL OR x.starts<=_sf_today())
      AND EXISTS(SELECT 1 FROM sf_outlet_users ou WHERE ou.outlet_id=x.id AND ou.user_id=auth.uid())),'[]'));
END $$;

-- Server enforcement on every collection insert: an outlet named in the payload must be valid for the caller;
-- once the owner turns enforcement on, staff collections must name one (gateway/API rows keep their own path).
CREATE OR REPLACE FUNCTION public._sf_collection_channel() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ou uuid := nullif(new.payload->>'outlet_id','')::uuid; mt uuid := nullif(new.payload->>'method_id','')::uuid; x sf_outlets; m sf_pay_methods; enf boolean;
BEGIN
 new.collector_id := coalesce(new.collector_id, auth.uid());
 IF ou IS NULL THEN
  enf := coalesce((SELECT enforced FROM sf_channel_settings WHERE org_id=new.org_id), false);
  IF enf AND new.payment_gateway IS NULL AND auth.uid() IS NOT NULL AND coalesce(current_setting('rikaz.sf_channel_exempt', true),'')<>'on' THEN
   RAISE EXCEPTION 'اختر منفذ القبض المصرح لك' USING errcode='42501'; END IF;
  new.collect_school_id := coalesce(new.collect_school_id, new.school_id);
  RETURN new;
 END IF;
 SELECT * INTO x FROM sf_outlets WHERE id=ou AND org_id=new.org_id;
 SELECT * INTO m FROM sf_pay_methods WHERE id=mt AND org_id=new.org_id;
 IF x.id IS NULL OR NOT x.active OR (x.starts IS NOT NULL AND x.starts>_sf_today()) THEN RAISE EXCEPTION 'منفذ القبض غير متاح' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN RAISE EXCEPTION 'غير مصرح لك باستخدام منفذ القبض هذا' USING errcode='42501'; END IF;
 IF m.id IS NULL OR NOT m.active OR NOT EXISTS(SELECT 1 FROM sf_outlet_methods WHERE outlet_id=x.id AND method_id=m.id) OR (cardinality(m.school_ids)>0 AND NOT x.school_id=ANY(m.school_ids)) THEN RAISE EXCEPTION 'وسيلة القبض غير مدعومة في هذا المنفذ' USING errcode='42501'; END IF;
 IF m.base_method<>new.method THEN RAISE EXCEPTION 'وسيلة القبض لا تطابق نوع السداد'; END IF;
 new.outlet_id := x.id; new.method_id := m.id; new.collect_school_id := x.school_id;
 RETURN new;
END $$;
CREATE TRIGGER sf_collection_channel BEFORE INSERT ON public.sf_collections FOR EACH ROW EXECUTE FUNCTION public._sf_collection_channel();

REVOKE ALL ON FUNCTION public._sf_channel_owner(uuid), public._sf_collection_channel() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_channel_owner(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.sf_channels_setup(uuid), public.sf_channels_set_enforced(uuid,boolean), public.sf_method_save(uuid,jsonb), public.sf_outlet_save(uuid,jsonb), public.sf_channel_delete(uuid,text,uuid), public.sf_my_channels(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sf_channels_setup(uuid), public.sf_channels_set_enforced(uuid,boolean), public.sf_method_save(uuid,jsonb), public.sf_outlet_save(uuid,jsonb), public.sf_channel_delete(uuid,text,uuid), public.sf_my_channels(uuid) TO authenticated, service_role;