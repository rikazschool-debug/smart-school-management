CREATE TABLE public.sf_box_deposits(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id),
 session_id uuid NOT NULL REFERENCES public.sf_box_sessions(id), bank_outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id),
 amount numeric(14,2) NOT NULL CHECK (amount>0), bank_ref text NOT NULL, deposited_on date NOT NULL,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(bank_outlet_id, bank_ref));
CREATE INDEX sf_box_deposits_session_idx ON public.sf_box_deposits(session_id);
CREATE INDEX sf_box_deposits_org_idx ON public.sf_box_deposits(org_id);
GRANT ALL ON public.sf_box_deposits TO service_role;
ALTER TABLE public.sf_box_deposits ENABLE ROW LEVEL SECURITY;

-- Deposit approved custody cash to a bank-account outlet; total deposits never exceed the counted cash.
CREATE OR REPLACE FUNCTION public.sf_box_deposit(_session uuid, _bank uuid, _amount numeric, _ref text, _on date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s sf_box_sessions; b sf_outlets; used numeric; v uuid;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_session FOR UPDATE; IF s.id IS NULL OR s.status<>'approved' THEN RAISE EXCEPTION 'يُودع النقد بعد اعتماد تسليم العهدة فقط'; END IF;
 IF auth.uid()<>s.handed_to AND NOT _sf_ok(s.school_id,'approve') THEN RAISE EXCEPTION 'غير مصرح بالإيداع' USING errcode='42501'; END IF;
 SELECT * INTO b FROM sf_outlets WHERE id=_bank AND org_id=s.org_id; IF b.id IS NULL OR b.kind<>'bank_account' OR NOT b.active THEN RAISE EXCEPTION 'اختر حسابًا بنكيًا مفعّلًا'; END IF;
 IF length(btrim(coalesce(_ref,'')))<2 THEN RAISE EXCEPTION 'مرجع الإيداع مطلوب'; END IF;
 used := coalesce((SELECT sum(amount) FROM sf_box_deposits WHERE session_id=_session),0);
 IF _amount IS NULL OR _amount<=0 OR round(used+_amount,2)>s.counted THEN RAISE EXCEPTION 'المبلغ يتجاوز النقد المتبقي في العهدة (%)', s.counted-used; END IF;
 INSERT INTO sf_box_deposits(org_id,session_id,bank_outlet_id,amount,bank_ref,deposited_on,created_by) VALUES(s.org_id,_session,_bank,round(_amount,2),btrim(_ref),coalesce(_on,_sf_today()),auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.deposit',_session,jsonb_build_object('amount',_amount,'bank',_bank,'ref',_ref),auth.uid());
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'مرجع الإيداع مستخدم مسبقًا لهذا الحساب';
END $$;

-- Correction after a rejected hand-over: the closer recounts with a reason; the session returns to review.
CREATE OR REPLACE FUNCTION public.sf_box_recount(_session uuid, _counted numeric, _reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s sf_box_sessions;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_session FOR UPDATE; IF s.id IS NULL OR s.status<>'rejected' THEN RAISE EXCEPTION 'التصحيح متاح بعد رفض التسليم فقط'; END IF;
 IF s.closed_by<>auth.uid() THEN RAISE EXCEPTION 'يصحح العدّ من أغلق الصندوق' USING errcode='42501'; END IF;
 IF _counted IS NULL OR _counted<0 OR length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'أدخل المبلغ وسبب التصحيح'; END IF;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.recount',_session,jsonb_build_object('old',s.counted,'new',_counted,'reason',_reason,'reject_reason',s.decide_reason),auth.uid());
 UPDATE sf_box_sessions SET status='closed', counted=round(_counted,2), difference=round(_counted-expected,2), close_notes=btrim(_reason), decided_by=NULL, decided_at=NULL, decide_reason=NULL WHERE id=_session;
 RETURN jsonb_build_object('counted',round(_counted,2),'difference',round(_counted-s.expected,2));
END $$;

REVOKE ALL ON FUNCTION public.sf_box_deposit(uuid,uuid,numeric,text,date), public.sf_box_recount(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sf_box_deposit(uuid,uuid,numeric,text,date), public.sf_box_recount(uuid,numeric,text) TO authenticated, service_role;

-- List: deposits per session + bank outlets.
DO $m$
DECLARE d text := pg_get_functiondef('public.sf_box_list(uuid)'::regprocedure);
BEGIN
 d := replace(d, '''can_decide'', s.status=''closed''', '''deposited'',(SELECT coalesce(sum(amount),0) FROM sf_box_deposits dd WHERE dd.session_id=s.id),
     ''can_deposit'', s.status=''approved'' AND (s.handed_to=auth.uid() OR _sf_ok(_school,''approve'')), ''can_recount'', s.status=''rejected'' AND s.closed_by=auth.uid(),
     ''can_decide'', s.status=''closed''');
 d := replace(d, '''can_approve'', _sf_ok(_school,''approve''));', '''can_approve'', _sf_ok(_school,''approve''),
  ''banks'', coalesce((SELECT jsonb_agg(jsonb_build_object(''id'',id,''name'',name) ORDER BY name) FROM sf_outlets WHERE school_id=_school AND active AND kind=''bank_account''),''[]''));');
 IF d NOT LIKE '%can_deposit%' OR d NOT LIKE '%''banks''%' THEN RAISE EXCEPTION 'patch did not apply'; END IF;
 EXECUTE d;
END $m$;