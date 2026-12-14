CREATE TABLE public.sf_box_transfers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 from_session uuid NOT NULL REFERENCES public.sf_box_sessions(id),
 to_session uuid NOT NULL REFERENCES public.sf_box_sessions(id),
 amount numeric(14,2) NOT NULL CHECK (amount>0),
 ref text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','rejected')),
 sent_by uuid NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid, decided_at timestamptz, decide_reason text,
 UNIQUE (org_id, ref), CHECK (from_session<>to_session)
);
CREATE INDEX ON public.sf_box_transfers(from_session); CREATE INDEX ON public.sf_box_transfers(to_session);
GRANT ALL ON public.sf_box_transfers TO service_role;
ALTER TABLE public.sf_box_transfers ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sf_box_adjustments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 session_id uuid NOT NULL REFERENCES public.sf_box_sessions(id),
 amount numeric(14,2) NOT NULL CHECK (amount<>0),
 reason text NOT NULL,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.sf_box_adjustments(session_id);
GRANT ALL ON public.sf_box_adjustments TO service_role;
ALTER TABLE public.sf_box_adjustments ENABLE ROW LEVEL SECURITY;

-- Expected cash = cash collections + received transfers in − transfers out (pending or received). Money moves, never student revenue.
CREATE OR REPLACE FUNCTION public._sf_box_expected(_s uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT coalesce((SELECT sum(amount) FROM sf_collections WHERE box_session_id=_s AND status<>'reversed' AND method='cash'),0)
      + coalesce((SELECT sum(amount) FROM sf_box_transfers WHERE to_session=_s AND status='received'),0)
      - coalesce((SELECT sum(amount) FROM sf_box_transfers WHERE from_session=_s AND status IN ('pending','received')),0) $$;

CREATE OR REPLACE FUNCTION public.sf_box_transfer(_from uuid, _to_outlet uuid, _amount numeric, _ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE s sf_box_sessions; t sf_box_sessions; v uuid;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_from FOR UPDATE;
 IF s.id IS NULL OR s.status<>'open' THEN RAISE EXCEPTION 'الصندوق المصدر ليس مفتوحًا'; END IF;
 PERFORM _sf_guard(s.school_id,'collect');
 IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=s.outlet_id AND user_id=auth.uid()) AND NOT is_org_owner(s.org_id) THEN RAISE EXCEPTION 'غير مصرح لك بهذا الصندوق' USING errcode='42501'; END IF;
 SELECT * INTO t FROM sf_box_sessions WHERE outlet_id=_to_outlet AND status='open' AND org_id=s.org_id FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'لا توجد جلسة مفتوحة للصندوق المستلم'; END IF;
 IF t.id=s.id THEN RAISE EXCEPTION 'لا يمكن التحويل إلى الصندوق نفسه'; END IF;
 IF _amount IS NULL OR _amount<=0 THEN RAISE EXCEPTION 'أدخل مبلغًا صحيحًا'; END IF;
 IF round(_amount,2) > _sf_box_expected(s.id) THEN RAISE EXCEPTION 'المبلغ يتجاوز الرصيد المتاح في الصندوق'; END IF;
 IF coalesce(btrim(_ref),'')='' THEN RAISE EXCEPTION 'المرجع مطلوب'; END IF;
 INSERT INTO sf_box_transfers(org_id,from_session,to_session,amount,ref,sent_by) VALUES(s.org_id,s.id,t.id,round(_amount,2),btrim(_ref),auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.transfer',v,jsonb_build_object('from',s.id,'to',t.id,'amount',_amount,'ref',_ref),auth.uid());
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'المرجع مستخدم مسبقًا';
END $f$;

CREATE OR REPLACE FUNCTION public.sf_box_transfer_decide(_id uuid, _accept boolean, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x sf_box_transfers; t sf_box_sessions;
BEGIN
 SELECT * INTO x FROM sf_box_transfers WHERE id=_id FOR UPDATE;
 IF x.id IS NULL OR x.status<>'pending' THEN RAISE EXCEPTION 'التحويل ليس بانتظار الاستلام'; END IF;
 SELECT * INTO t FROM sf_box_sessions WHERE id=x.to_session;
 IF t.status<>'open' THEN RAISE EXCEPTION 'جلسة الصندوق المستلم ليست مفتوحة'; END IF;
 IF x.sent_by=auth.uid() THEN RAISE EXCEPTION 'لا يعتمد المرسل استلام تحويله' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=t.outlet_id AND user_id=auth.uid()) AND NOT is_org_owner(t.org_id) THEN RAISE EXCEPTION 'غير مصرح لك بالصندوق المستلم' USING errcode='42501'; END IF;
 IF NOT _accept AND length(btrim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'سبب الرفض مطلوب'; END IF;
 UPDATE sf_box_transfers SET status=CASE WHEN _accept THEN 'received' ELSE 'rejected' END, decided_by=auth.uid(), decided_at=now(), decide_reason=nullif(btrim(_reason),'') WHERE id=_id;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(x.org_id,CASE WHEN _accept THEN 'box.transfer.receive' ELSE 'box.transfer.reject' END,_id,jsonb_build_object('reason',_reason),auth.uid());
END $f$;

-- Correction of an approved session: appended adjustment (approve permission), original row untouched.
CREATE OR REPLACE FUNCTION public.sf_box_adjust(_session uuid, _amount numeric, _reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE s sf_box_sessions; v uuid;
BEGIN
 SELECT * INTO s FROM sf_box_sessions WHERE id=_session;
 IF s.id IS NULL OR s.status<>'approved' THEN RAISE EXCEPTION 'التصحيح متاح للجلسات المعتمدة فقط'; END IF;
 PERFORM _sf_guard(s.school_id,'approve');
 IF s.opened_by=auth.uid() OR s.closed_by=auth.uid() THEN RAISE EXCEPTION 'لا يصحح الموظف جلسته بنفسه' USING errcode='42501'; END IF;
 IF _amount IS NULL OR _amount=0 THEN RAISE EXCEPTION 'أدخل مبلغ التصحيح'; END IF;
 IF length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'سبب التصحيح مطلوب'; END IF;
 INSERT INTO sf_box_adjustments(org_id,session_id,amount,reason,created_by) VALUES(s.org_id,s.id,round(_amount,2),btrim(_reason),auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.adjust',v,jsonb_build_object('session',s.id,'amount',_amount,'reason',_reason),auth.uid());
 RETURN v;
END $f$;

CREATE OR REPLACE FUNCTION public.sf_box_transfers_list(_school uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_guard(_school,'view');
 RETURN jsonb_build_object(
  'transfers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'from',fo.name,'to',tob.name,'amount',x.amount,'ref',x.ref,'status',x.status,'sent_at',x.sent_at,
      'sender',ps.full_name,'receiver',pr.full_name,'reason',x.decide_reason,
      'can_decide', x.status='pending' AND x.sent_by<>auth.uid() AND (EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=ts.outlet_id AND user_id=auth.uid()) OR is_org_owner(x.org_id))) ORDER BY x.sent_at DESC)
    FROM sf_box_transfers x JOIN sf_box_sessions fs ON fs.id=x.from_session JOIN sf_box_sessions ts ON ts.id=x.to_session
    JOIN sf_outlets fo ON fo.id=fs.outlet_id JOIN sf_outlets tob ON tob.id=ts.outlet_id
    LEFT JOIN profiles ps ON ps.id=x.sent_by LEFT JOIN profiles pr ON pr.id=x.decided_by
    WHERE fs.school_id=_school OR ts.school_id=_school),'[]'),
  'adjustments', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'outlet',o.name,'amount',a.amount,'reason',a.reason,'at',a.created_at) ORDER BY a.created_at DESC)
    FROM sf_box_adjustments a JOIN sf_box_sessions s ON s.id=a.session_id JOIN sf_outlets o ON o.id=s.outlet_id WHERE s.school_id=_school),'[]'));
END $f$;
REVOKE ALL ON FUNCTION public.sf_box_transfer(uuid,uuid,numeric,text), public.sf_box_transfer_decide(uuid,boolean,text), public.sf_box_adjust(uuid,numeric,text), public.sf_box_transfers_list(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_box_transfer(uuid,uuid,numeric,text), public.sf_box_transfer_decide(uuid,boolean,text), public.sf_box_adjust(uuid,numeric,text), public.sf_box_transfers_list(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public._sf_box_expected(uuid) FROM public, anon;