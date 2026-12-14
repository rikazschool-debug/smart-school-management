-- POS commission settings + cash-box sessions (close/hand over/approve) + POS daily settlements.
ALTER TABLE public.sf_outlets ADD COLUMN fee_pct numeric(6,4) NOT NULL DEFAULT 0 CHECK (fee_pct BETWEEN 0 AND 20),
 ADD COLUMN fee_fixed numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_fixed >= 0),
 ADD COLUMN fee_vat_pct numeric(5,2) NOT NULL DEFAULT 15 CHECK (fee_vat_pct BETWEEN 0 AND 100),
 ADD COLUMN fee_wafeq_account text, ADD COLUMN fee_vat_wafeq_account text, ADD COLUMN shortage_wafeq_account text, ADD COLUMN surplus_wafeq_account text;

CREATE TABLE public.sf_box_sessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id),
 outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id), school_id uuid NOT NULL REFERENCES public.schools(id),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','approved','rejected')),
 opened_by uuid NOT NULL, opened_at timestamptz NOT NULL DEFAULT now(),
 closed_by uuid, closed_at timestamptz, expected numeric(14,2), counted numeric(14,2), difference numeric(14,2), close_notes text, handed_to uuid,
 decided_by uuid, decided_at timestamptz, decide_reason text,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX sf_box_one_open ON public.sf_box_sessions(outlet_id) WHERE status='open';
CREATE INDEX sf_box_sessions_school_idx ON public.sf_box_sessions(school_id, opened_at DESC);
ALTER TABLE public.sf_collections ADD COLUMN box_session_id uuid REFERENCES public.sf_box_sessions(id);
CREATE INDEX sf_collections_box_idx ON public.sf_collections(box_session_id);

CREATE TABLE public.sf_pos_settlements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id),
 outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id), school_id uuid NOT NULL REFERENCES public.schools(id),
 day date NOT NULL, txn_count int NOT NULL, gross numeric(14,2) NOT NULL, fee numeric(14,2) NOT NULL, fee_vat numeric(14,2) NOT NULL, net numeric(14,2) NOT NULL,
 bank_ref text, fee_vat_recoverable boolean NOT NULL DEFAULT false, fee_doc_ref text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(outlet_id, day));
GRANT ALL ON public.sf_box_sessions, public.sf_pos_settlements TO service_role;
ALTER TABLE public.sf_box_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_pos_settlements ENABLE ROW LEVEL SECURITY;

-- Cash-box outlets need an open session; each collection is tied to that session so the close total is exact.
CREATE OR REPLACE FUNCTION public._sf_collection_box() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE k text; sid uuid;
BEGIN
 IF new.outlet_id IS NULL THEN RETURN new; END IF;
 SELECT kind INTO k FROM sf_outlets WHERE id=new.outlet_id;
 IF k='cash_box' THEN
  SELECT id INTO sid FROM sf_box_sessions WHERE outlet_id=new.outlet_id AND status='open';
  IF sid IS NULL THEN RAISE EXCEPTION 'الصندوق مغلق — افتح الصندوق قبل التحصيل' USING errcode='42501'; END IF;
  new.box_session_id := sid;
 END IF;
 RETURN new;
END $$;
-- Runs after the channel trigger (alphabetical: sf_collection_box < sf_collection_channel), so order explicitly by name.
CREATE TRIGGER sf_collection_zbox BEFORE INSERT ON public.sf_collections FOR EACH ROW EXECUTE FUNCTION public._sf_collection_box();
REVOKE ALL ON FUNCTION public._sf_collection_box() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._sf_box_expected(_s uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT coalesce(sum(amount),0) FROM sf_collections WHERE box_session_id=_s AND status<>'reversed' AND method='cash' $$;
REVOKE ALL ON FUNCTION public._sf_box_expected(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sf_box_open(_outlet uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x sf_outlets; v uuid;
BEGIN
 SELECT * INTO x FROM sf_outlets WHERE id=_outlet; IF x.id IS NULL OR x.kind<>'cash_box' OR NOT x.active THEN RAISE EXCEPTION 'الصندوق غير متاح'; END IF;
 PERFORM _sf_guard(x.school_id,'collect');
 IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=_outlet AND user_id=auth.uid()) AND NOT is_org_owner(x.org_id) THEN RAISE EXCEPTION 'غير مصرح لك بهذا الصندوق' USING errcode='42501'; END IF;
 INSERT INTO sf_box_sessions(org_id,outlet_id,school_id,opened_by) VALUES(x.org_id,_outlet,x.school_id,auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(x.org_id,'box.open',v,jsonb_build_object('outlet',_outlet),auth.uid());
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'الصندوق مفتوح مسبقًا';
END $$;

-- Close = count + hand over; payment approval is separate and untouched.
CREATE OR REPLACE FUNCTION public.sf_box_close(_session uuid, _counted numeric, _handed_to uuid, _notes text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s sf_box_sessions; e numeric;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_session FOR UPDATE; IF s.id IS NULL OR s.status<>'open' THEN RAISE EXCEPTION 'الجلسة ليست مفتوحة'; END IF;
 PERFORM _sf_guard(s.school_id,'collect');
 IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=s.outlet_id AND user_id=auth.uid()) AND NOT is_org_owner(s.org_id) THEN RAISE EXCEPTION 'غير مصرح لك بهذا الصندوق' USING errcode='42501'; END IF;
 IF _counted IS NULL OR _counted<0 THEN RAISE EXCEPTION 'أدخل المبلغ المعدود'; END IF;
 IF _handed_to IS NULL OR _handed_to=auth.uid() THEN RAISE EXCEPTION 'حدد مستلم العهدة (غير المغلق)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM memberships WHERE user_id=_handed_to AND org_id=s.org_id AND is_active) THEN RAISE EXCEPTION 'المستلم ليس عضوًا في المجموعة'; END IF;
 e := _sf_box_expected(_session);
 IF round(_counted-e,2)<>0 AND length(btrim(coalesce(_notes,'')))<5 THEN RAISE EXCEPTION 'يوجد فرق — اكتب سبب العجز أو الزيادة'; END IF;
 UPDATE sf_box_sessions SET status='closed', closed_by=auth.uid(), closed_at=now(), expected=e, counted=round(_counted,2), difference=round(_counted-e,2), close_notes=nullif(btrim(_notes),''), handed_to=_handed_to WHERE id=_session;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.close',_session,jsonb_build_object('expected',e,'counted',_counted,'handed_to',_handed_to),auth.uid());
 RETURN jsonb_build_object('expected',e,'counted',round(_counted,2),'difference',round(_counted-e,2));
END $$;

-- Custody approval by the receiver or an approver; never the person who closed.
CREATE OR REPLACE FUNCTION public.sf_box_decide(_session uuid, _approve boolean, _reason text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s sf_box_sessions;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_session FOR UPDATE; IF s.id IS NULL OR s.status<>'closed' THEN RAISE EXCEPTION 'الجلسة ليست بانتظار الاعتماد'; END IF;
 IF s.closed_by=auth.uid() THEN RAISE EXCEPTION 'لا يعتمد المغلق تسليم صندوقه' USING errcode='42501'; END IF;
 IF auth.uid()<>s.handed_to AND NOT _sf_ok(s.school_id,'approve') THEN RAISE EXCEPTION 'غير مصرح باعتماد التسليم' USING errcode='42501'; END IF;
 IF NOT _approve AND length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'سبب الرفض مطلوب'; END IF;
 UPDATE sf_box_sessions SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by=auth.uid(), decided_at=now(), decide_reason=nullif(btrim(_reason),'') WHERE id=_session;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,CASE WHEN _approve THEN 'box.approve' ELSE 'box.reject' END,_session,jsonb_build_object('reason',_reason),auth.uid());
END $$;

-- POS: commission never reduces the student's paid amount; it only splits the bank deposit.
CREATE OR REPLACE FUNCTION public._sf_pos_calc(_outlet uuid, _day date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 WITH c AS (SELECT count(*) n, coalesce(sum(amount),0) g FROM sf_collections WHERE outlet_id=_outlet AND status<>'reversed' AND paid_at=_day),
 f AS (SELECT c.n, c.g, round(c.g*o.fee_pct/100 + c.n*o.fee_fixed,2) fee, o.fee_vat_pct FROM c, sf_outlets o WHERE o.id=_outlet)
 SELECT jsonb_build_object('txn_count',n,'gross',g,'fee',fee,'fee_vat',round(fee*fee_vat_pct/100,2),'net',g-fee-round(fee*fee_vat_pct/100,2)) FROM f $$;
REVOKE ALL ON FUNCTION public._sf_pos_calc(uuid,date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sf_pos_settle(_outlet uuid, _day date, _bank_ref text DEFAULT NULL, _fee_doc text DEFAULT NULL, _save boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x sf_outlets; r jsonb; ex sf_pos_settlements;
BEGIN
 SELECT * INTO x FROM sf_outlets WHERE id=_outlet; IF x.id IS NULL OR x.kind<>'pos' THEN RAISE EXCEPTION 'ليس جهاز نقاط بيع'; END IF;
 PERFORM _sf_guard(x.school_id,'approve');
 SELECT * INTO ex FROM sf_pos_settlements WHERE outlet_id=_outlet AND day=_day;
 IF ex.id IS NOT NULL THEN RETURN to_jsonb(ex) || jsonb_build_object('existing',true); END IF;
 r := _sf_pos_calc(_outlet,_day);
 IF NOT _save THEN RETURN r || jsonb_build_object('preview',true); END IF;
 IF (r->>'txn_count')::int=0 THEN RAISE EXCEPTION 'لا توجد عمليات في هذا اليوم'; END IF;
 INSERT INTO sf_pos_settlements(org_id,outlet_id,school_id,day,txn_count,gross,fee,fee_vat,net,bank_ref,fee_doc_ref,fee_vat_recoverable,created_by)
 VALUES(x.org_id,_outlet,x.school_id,_day,(r->>'txn_count')::int,(r->>'gross')::numeric,(r->>'fee')::numeric,(r->>'fee_vat')::numeric,(r->>'net')::numeric,nullif(btrim(_bank_ref),''),nullif(btrim(_fee_doc),''),
   nullif(btrim(_fee_doc),'') IS NOT NULL, auth.uid()) RETURNING * INTO ex;
 RETURN to_jsonb(ex);
END $$;

CREATE OR REPLACE FUNCTION public.sf_box_list(_school uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _sf_guard(_school,'collect');
 RETURN jsonb_build_object(
  'outlets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'kind',o.kind,'fee_pct',o.fee_pct,'fee_fixed',o.fee_fixed,'fee_vat_pct',o.fee_vat_pct,
     'mine',EXISTS(SELECT 1 FROM sf_outlet_users u WHERE u.outlet_id=o.id AND u.user_id=auth.uid()),
     'open',(SELECT jsonb_build_object('id',s.id,'opened_at',s.opened_at,'expected',_sf_box_expected(s.id)) FROM sf_box_sessions s WHERE s.outlet_id=o.id AND s.status='open')) ORDER BY o.name)
    FROM sf_outlets o WHERE o.school_id=_school AND o.active AND o.kind IN ('cash_box','pos')),'[]'),
  'sessions', coalesce((SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object('outlet',o.name,'closer',(SELECT full_name FROM profiles WHERE id=s.closed_by),'receiver',(SELECT full_name FROM profiles WHERE id=s.handed_to),
     'can_decide', s.status='closed' AND s.closed_by<>auth.uid() AND (s.handed_to=auth.uid() OR _sf_ok(_school,'approve'))) ORDER BY s.opened_at DESC)
    FROM (SELECT * FROM sf_box_sessions WHERE school_id=_school AND status<>'open' ORDER BY opened_at DESC LIMIT 50) s JOIN sf_outlets o ON o.id=s.outlet_id),'[]'),
  'settlements', coalesce((SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object('outlet',o.name) ORDER BY p.day DESC) FROM (SELECT * FROM sf_pos_settlements WHERE school_id=_school ORDER BY day DESC LIMIT 60) p JOIN sf_outlets o ON o.id=p.outlet_id),'[]'),
  'staff', coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',m.user_id,'name',coalesce(p.full_name,'—'))) FROM memberships m LEFT JOIN profiles p ON p.id=m.user_id JOIN schools sc ON sc.org_id=m.org_id WHERE sc.id=_school AND m.is_active AND m.role::text NOT IN ('student','guardian') AND m.user_id<>auth.uid()),'[]'),
  'can_approve', _sf_ok(_school,'approve'));
END $$;

REVOKE ALL ON FUNCTION public.sf_box_open(uuid), public.sf_box_close(uuid,numeric,uuid,text), public.sf_box_decide(uuid,boolean,text), public.sf_pos_settle(uuid,date,text,text,boolean), public.sf_box_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sf_box_open(uuid), public.sf_box_close(uuid,numeric,uuid,text), public.sf_box_decide(uuid,boolean,text), public.sf_pos_settle(uuid,date,text,text,boolean), public.sf_box_list(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._sf_box_expected(uuid), public._sf_pos_calc(uuid,date), public._sf_collection_box() TO service_role;

-- Outlet save also takes commission/account fields.
DO $m$
DECLARE d text := pg_get_functiondef('public.sf_outlet_save(uuid,jsonb)'::regprocedure);
BEGIN
 d := replace(d, 'starts=CASE WHEN _p ? ''starts'' THEN nullif(_p->>''starts'','''')::date ELSE starts END,',
  'starts=CASE WHEN _p ? ''starts'' THEN nullif(_p->>''starts'','''')::date ELSE starts END, fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,fee_pct), fee_fixed=coalesce(nullif(_p->>''fee_fixed'','''')::numeric,fee_fixed), fee_vat_pct=coalesce(nullif(_p->>''fee_vat_pct'','''')::numeric,fee_vat_pct),
   fee_wafeq_account=CASE WHEN _p ? ''fee_wafeq_account'' THEN nullif(_p->>''fee_wafeq_account'','''') ELSE fee_wafeq_account END, fee_vat_wafeq_account=CASE WHEN _p ? ''fee_vat_wafeq_account'' THEN nullif(_p->>''fee_vat_wafeq_account'','''') ELSE fee_vat_wafeq_account END,
   shortage_wafeq_account=CASE WHEN _p ? ''shortage_wafeq_account'' THEN nullif(_p->>''shortage_wafeq_account'','''') ELSE shortage_wafeq_account END, surplus_wafeq_account=CASE WHEN _p ? ''surplus_wafeq_account'' THEN nullif(_p->>''surplus_wafeq_account'','''') ELSE surplus_wafeq_account END,');
 d := replace(d, 'RETURNING id INTO v;
 ELSE', 'RETURNING id INTO v;
  UPDATE sf_outlets SET fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,0), fee_fixed=coalesce(nullif(_p->>''fee_fixed'','''')::numeric,0), fee_vat_pct=coalesce(nullif(_p->>''fee_vat_pct'','''')::numeric,15),
   fee_wafeq_account=nullif(_p->>''fee_wafeq_account'',''''), fee_vat_wafeq_account=nullif(_p->>''fee_vat_wafeq_account'',''''), shortage_wafeq_account=nullif(_p->>''shortage_wafeq_account'',''''), surplus_wafeq_account=nullif(_p->>''surplus_wafeq_account'','''') WHERE id=v;
 ELSE');
 IF d NOT LIKE '%fee_pct=coalesce(nullif(_p->>''fee_pct'',''''%' OR d NOT LIKE '%surplus_wafeq_account=nullif(_p->>''surplus_wafeq_account'','''') WHERE id=v%' THEN RAISE EXCEPTION 'patch did not apply'; END IF;
 EXECUTE d;
END $m$;