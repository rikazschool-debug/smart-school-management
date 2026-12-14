ALTER TABLE public.sf_deposit_matches ADD COLUMN IF NOT EXISTS amount numeric(14,2);
UPDATE public.sf_deposit_matches m SET amount = t.amount FROM public.bank_transactions t WHERE t.id=m.bank_transaction_id AND m.amount IS NULL;
DROP INDEX IF EXISTS public.sf_deposit_matches_src_live;
DROP INDEX IF EXISTS public.sf_deposit_matches_txn_live;
CREATE INDEX IF NOT EXISTS sf_deposit_matches_src_idx ON public.sf_deposit_matches(kind, source_id) WHERE status='matched';
CREATE INDEX IF NOT EXISTS sf_deposit_matches_txn_idx ON public.sf_deposit_matches(bank_transaction_id) WHERE status='matched';

CREATE TABLE IF NOT EXISTS public.sf_match_settings (
 org_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
 window_days integer NOT NULL DEFAULT 3 CHECK (window_days BETWEEN 0 AND 60),
 tolerance numeric(14,2) NOT NULL DEFAULT 0 CHECK (tolerance >= 0),
 updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sf_match_settings TO service_role;
ALTER TABLE public.sf_match_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.sf_match_settings_save(_org uuid, _window integer, _tolerance numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 INSERT INTO sf_match_settings(org_id,window_days,tolerance,updated_by) VALUES(_org,_window,round(_tolerance,2),auth.uid())
 ON CONFLICT (org_id) DO UPDATE SET window_days=excluded.window_days, tolerance=excluded.tolerance, updated_by=auth.uid(), updated_at=now();
 INSERT INTO sf_channel_log(org_id,action,data,actor) VALUES(_org,'match.settings',jsonb_build_object('window',_window,'tolerance',_tolerance),auth.uid());
END $f$;

CREATE OR REPLACE FUNCTION public._sf_dep_source(_school uuid, _kind text, _source uuid, OUT amt numeric, OUT d date, OUT acc uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 IF _kind='pos' THEN SELECT p.net, p.day, x.bank_account_id INTO amt, d, acc FROM sf_pos_settlements p JOIN sf_outlets x ON x.id=p.outlet_id WHERE p.id=_source AND p.school_id=_school;
 ELSIF _kind='box' THEN SELECT dd.amount, dd.deposited_on, x.bank_account_id INTO amt, d, acc FROM sf_box_deposits dd JOIN sf_box_sessions s ON s.id=dd.session_id JOIN sf_outlets x ON x.id=dd.bank_outlet_id WHERE dd.id=_source AND s.school_id=_school;
 ELSE RAISE EXCEPTION 'نوع غير صالح'; END IF;
END $f$;
REVOKE ALL ON FUNCTION public._sf_dep_source(uuid,text,uuid) FROM public, anon, authenticated;

DROP FUNCTION IF EXISTS public.sf_deposit_match(uuid,text,uuid,uuid);
CREATE OR REPLACE FUNCTION public.sf_deposit_match(_school uuid, _kind text, _source uuid, _txn uuid, _amount numeric DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE src record; t bank_transactions; v uuid; o uuid; win int; src_left numeric; txn_left numeric; a numeric;
BEGIN
 PERFORM _sf_guard(_school,'approve'); SELECT org_id INTO o FROM schools WHERE id=_school;
 SELECT * INTO src FROM _sf_dep_source(_school,_kind,_source);
 IF src.amt IS NULL THEN RAISE EXCEPTION 'العنصر غير موجود في هذا الفرع' USING errcode='42501'; END IF;
 IF src.acc IS NULL THEN RAISE EXCEPTION 'اربط المنفذ بحساب بنكي في وسائل ومنافذ القبض أولًا'; END IF;
 SELECT * INTO t FROM bank_transactions WHERE id=_txn FOR UPDATE;
 IF t.id IS NULL OR t.account_id<>src.acc OR t.direction<>'in' OR t.status NOT IN ('received','confirmed') THEN RAISE EXCEPTION 'العملية البنكية لا تخص الحساب المرتبط'; END IF;
 win := coalesce((SELECT window_days FROM sf_match_settings WHERE org_id=o),3);
 IF abs(coalesce(t.value_date,t.booking_date)-src.d)>win THEN RAISE EXCEPTION 'التاريخ خارج نطاق المطابقة (% يوم)', win; END IF;
 IF EXISTS(SELECT 1 FROM bank_transaction_matches WHERE transaction_id=_txn) THEN RAISE EXCEPTION 'العملية البنكية مطابقة مع سداد طالب'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('sfdep:'||_kind||':'||_source));
 src_left := src.amt - coalesce((SELECT sum(amount) FROM sf_deposit_matches WHERE kind=_kind AND source_id=_source AND status='matched'),0);
 txn_left := t.amount - coalesce((SELECT sum(amount) FROM sf_deposit_matches WHERE bank_transaction_id=_txn AND status='matched'),0);
 a := round(coalesce(_amount, least(src_left, txn_left)),2);
 IF a<=0 THEN RAISE EXCEPTION 'لا يوجد مبلغ متبقٍ للمطابقة'; END IF;
 IF a>src_left THEN RAISE EXCEPTION 'المبلغ يتجاوز المتبقي من التسوية أو الإيداع'; END IF;
 IF a>txn_left THEN RAISE EXCEPTION 'المبلغ يتجاوز المتبقي من الحركة البنكية'; END IF;
 INSERT INTO sf_deposit_matches(org_id,school_id,kind,source_id,bank_transaction_id,matched_by,amount) VALUES(o,_school,_kind,_source,_txn,auth.uid(),a) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(o,'deposit.match',_source,jsonb_build_object('kind',_kind,'txn',_txn,'amount',a),auth.uid());
 RETURN v;
END $function$;

CREATE OR REPLACE FUNCTION public.sf_deposit_reconcile(_school uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE o uuid; win int; tol numeric;
BEGIN
 PERFORM _sf_guard(_school,'approve'); SELECT org_id INTO o FROM schools WHERE id=_school;
 SELECT coalesce(max(window_days),3), coalesce(max(tolerance),0) INTO win, tol FROM sf_match_settings WHERE org_id=o;
 RETURN jsonb_build_object('window',win,'tolerance',tol,'rows',coalesce((SELECT jsonb_agg(z ORDER BY z->>'day' DESC) FROM (
  SELECT jsonb_build_object('kind',e.kind,'id',e.id,'outlet',e.outlet,'day',e.day,'amount',e.amount,'ref',e.ref,'account_id',e.acc,
   'matched',coalesce((SELECT sum(m.amount) FROM sf_deposit_matches m WHERE m.kind=e.kind AND m.source_id=e.id AND m.status='matched'),0),
   'matches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'txn',t.id,'amount',m.amount,'date',coalesce(t.value_date,t.booking_date),'bank_ref',t.bank_ref)) FROM sf_deposit_matches m JOIN bank_transactions t ON t.id=m.bank_transaction_id WHERE m.kind=e.kind AND m.source_id=e.id AND m.status='matched'),'[]'),
   'candidates',CASE WHEN e.acc IS NULL THEN '[]'::jsonb ELSE coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'amount',t.amount,'left',t.amount-coalesce(u.used,0),'date',coalesce(t.value_date,t.booking_date),'bank_ref',t.bank_ref,'description',left(t.description,80)))
      FROM bank_transactions t LEFT JOIN LATERAL (SELECT sum(x.amount) used FROM sf_deposit_matches x WHERE x.bank_transaction_id=t.id AND x.status='matched') u ON true
      WHERE t.account_id=e.acc AND t.direction='in' AND t.status IN ('received','confirmed')
       AND abs(coalesce(t.value_date,t.booking_date)-e.day)<=win AND t.amount-coalesce(u.used,0)>0
       AND NOT EXISTS(SELECT 1 FROM bank_transaction_matches bm WHERE bm.transaction_id=t.id)),'[]') END) z
  FROM (
   SELECT 'pos'::text kind, p.id, o2.name outlet, p.day, p.net amount, p.bank_ref ref, o2.bank_account_id acc FROM sf_pos_settlements p JOIN sf_outlets o2 ON o2.id=p.outlet_id WHERE p.school_id=_school
   UNION ALL
   SELECT 'box', d.id, o2.name, d.deposited_on, d.amount, d.bank_ref, o2.bank_account_id FROM sf_box_deposits d JOIN sf_box_sessions s ON s.id=d.session_id JOIN sf_outlets o2 ON o2.id=d.bank_outlet_id WHERE s.school_id=_school
  ) e ORDER BY e.day DESC LIMIT 200) q(z)),'[]'));
END $function$;
REVOKE ALL ON FUNCTION public.sf_deposit_match(uuid,text,uuid,uuid,numeric), public.sf_match_settings_save(uuid,integer,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_deposit_match(uuid,text,uuid,uuid,numeric), public.sf_match_settings_save(uuid,integer,numeric) TO authenticated, service_role;