-- Link POS settlements and cash-box deposits to existing bank transactions (match only; never creates a payment).
ALTER TABLE public.sf_outlets ADD COLUMN bank_account_id uuid REFERENCES public.bank_accounts(id);
CREATE INDEX sf_outlets_bank_account_idx ON public.sf_outlets(bank_account_id);
CREATE TABLE public.sf_deposit_matches(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id), school_id uuid NOT NULL REFERENCES public.schools(id),
 kind text NOT NULL CHECK (kind IN ('pos','box')), source_id uuid NOT NULL, bank_transaction_id uuid NOT NULL REFERENCES public.bank_transactions(id),
 status text NOT NULL DEFAULT 'matched' CHECK (status IN ('matched','unmatched')),
 matched_by uuid NOT NULL, matched_at timestamptz NOT NULL DEFAULT now(), ended_by uuid, ended_at timestamptz, end_reason text);
CREATE UNIQUE INDEX sf_deposit_matches_src_live ON public.sf_deposit_matches(kind, source_id) WHERE status='matched';
CREATE UNIQUE INDEX sf_deposit_matches_txn_live ON public.sf_deposit_matches(bank_transaction_id) WHERE status='matched';
CREATE INDEX sf_deposit_matches_org_idx ON public.sf_deposit_matches(org_id);
CREATE INDEX sf_deposit_matches_school_idx ON public.sf_deposit_matches(school_id);
GRANT ALL ON public.sf_deposit_matches TO service_role;
ALTER TABLE public.sf_deposit_matches ENABLE ROW LEVEL SECURITY;

-- Expected deposits (POS net per day, box deposits) with candidate incoming bank lines: same linked account, exact amount, ±3 days, not used by another match.
CREATE OR REPLACE FUNCTION public.sf_deposit_reconcile(_school uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 PERFORM _sf_guard(_school,'approve');
 RETURN coalesce((SELECT jsonb_agg(z ORDER BY z->>'day' DESC) FROM (
  SELECT jsonb_build_object('kind',e.kind,'id',e.id,'outlet',e.outlet,'day',e.day,'amount',e.amount,'ref',e.ref,'account_id',e.acc,
   'match',(SELECT jsonb_build_object('id',m.id,'txn',t.id,'amount',t.amount,'date',coalesce(t.value_date,t.booking_date),'bank_ref',t.bank_ref) FROM sf_deposit_matches m JOIN bank_transactions t ON t.id=m.bank_transaction_id WHERE m.kind=e.kind AND m.source_id=e.id AND m.status='matched'),
   'candidates',CASE WHEN e.acc IS NULL THEN '[]'::jsonb ELSE coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'amount',t.amount,'date',coalesce(t.value_date,t.booking_date),'bank_ref',t.bank_ref,'description',left(t.description,80)))
      FROM bank_transactions t WHERE t.account_id=e.acc AND t.direction='in' AND t.status IN ('received','confirmed') AND t.amount=e.amount
       AND abs(coalesce(t.value_date,t.booking_date)-e.day)<=3
       AND NOT EXISTS(SELECT 1 FROM sf_deposit_matches x WHERE x.bank_transaction_id=t.id AND x.status='matched')
       AND NOT EXISTS(SELECT 1 FROM bank_transaction_matches bm WHERE bm.transaction_id=t.id)),'[]') END) z
  FROM (
   SELECT 'pos'::text kind, p.id, o.name outlet, p.day, p.net amount, p.bank_ref ref, o.bank_account_id acc FROM sf_pos_settlements p JOIN sf_outlets o ON o.id=p.outlet_id WHERE p.school_id=_school
   UNION ALL
   SELECT 'box', d.id, o.name, d.deposited_on, d.amount, d.bank_ref, o.bank_account_id FROM sf_box_deposits d JOIN sf_box_sessions s ON s.id=d.session_id JOIN sf_outlets o ON o.id=d.bank_outlet_id WHERE s.school_id=_school
  ) e ORDER BY e.day DESC LIMIT 200) q(z)),'[]');
END $$;

CREATE OR REPLACE FUNCTION public.sf_deposit_match(_school uuid, _kind text, _source uuid, _txn uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE amt numeric; d date; acc uuid; t bank_transactions; v uuid; o uuid;
BEGIN
 PERFORM _sf_guard(_school,'approve'); SELECT org_id INTO o FROM schools WHERE id=_school;
 IF _kind='pos' THEN SELECT p.net, p.day, x.bank_account_id INTO amt, d, acc FROM sf_pos_settlements p JOIN sf_outlets x ON x.id=p.outlet_id WHERE p.id=_source AND p.school_id=_school;
 ELSIF _kind='box' THEN SELECT dd.amount, dd.deposited_on, x.bank_account_id INTO amt, d, acc FROM sf_box_deposits dd JOIN sf_box_sessions s ON s.id=dd.session_id JOIN sf_outlets x ON x.id=dd.bank_outlet_id WHERE dd.id=_source AND s.school_id=_school;
 ELSE RAISE EXCEPTION 'نوع غير صالح'; END IF;
 IF amt IS NULL THEN RAISE EXCEPTION 'العنصر غير موجود في هذا الفرع' USING errcode='42501'; END IF;
 IF acc IS NULL THEN RAISE EXCEPTION 'اربط المنفذ بحساب بنكي في وسائل ومنافذ القبض أولًا'; END IF;
 SELECT * INTO t FROM bank_transactions WHERE id=_txn;
 IF t.id IS NULL OR t.account_id<>acc OR t.direction<>'in' OR t.status NOT IN ('received','confirmed') THEN RAISE EXCEPTION 'العملية البنكية لا تخص الحساب المرتبط'; END IF;
 IF t.amount<>amt THEN RAISE EXCEPTION 'المبلغ غير مطابق'; END IF;
 IF abs(coalesce(t.value_date,t.booking_date)-d)>3 THEN RAISE EXCEPTION 'التاريخ خارج نطاق المطابقة (٣ أيام)'; END IF;
 IF EXISTS(SELECT 1 FROM bank_transaction_matches WHERE transaction_id=_txn) THEN RAISE EXCEPTION 'العملية البنكية مطابقة مع سداد آخر'; END IF;
 INSERT INTO sf_deposit_matches(org_id,school_id,kind,source_id,bank_transaction_id,matched_by) VALUES(o,_school,_kind,_source,_txn,auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(o,'deposit.match',_source,jsonb_build_object('kind',_kind,'txn',_txn),auth.uid());
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'العنصر أو العملية البنكية مطابقة مسبقًا';
END $$;

CREATE OR REPLACE FUNCTION public.sf_deposit_unmatch(_school uuid, _match uuid, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 PERFORM _sf_guard(_school,'approve');
 IF length(btrim(coalesce(_reason,'')))<5 THEN RAISE EXCEPTION 'سبب فك المطابقة مطلوب'; END IF;
 UPDATE sf_deposit_matches SET status='unmatched', ended_by=auth.uid(), ended_at=now(), end_reason=btrim(_reason) WHERE id=_match AND school_id=_school AND status='matched';
 IF NOT FOUND THEN RAISE EXCEPTION 'المطابقة غير موجودة'; END IF;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) SELECT org_id,'deposit.unmatch',source_id,jsonb_build_object('reason',_reason),auth.uid() FROM sf_deposit_matches WHERE id=_match;
END $$;

REVOKE ALL ON FUNCTION public.sf_deposit_reconcile(uuid), public.sf_deposit_match(uuid,text,uuid,uuid), public.sf_deposit_unmatch(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sf_deposit_reconcile(uuid), public.sf_deposit_match(uuid,text,uuid,uuid), public.sf_deposit_unmatch(uuid,uuid,text) TO authenticated, service_role;

-- Outlet save/setup carry the linked bank account.
DO $m$
DECLARE d text := pg_get_functiondef('public.sf_outlet_save(uuid,jsonb)'::regprocedure); e text := pg_get_functiondef('public.sf_channels_setup(uuid)'::regprocedure);
BEGIN
 d := replace(d, 'fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,fee_pct),', 'fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,fee_pct), bank_account_id=CASE WHEN _p ? ''bank_account_id'' THEN nullif(_p->>''bank_account_id'','''')::uuid ELSE bank_account_id END,');
 d := replace(d, 'UPDATE sf_outlets SET fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,0),', 'UPDATE sf_outlets SET bank_account_id=nullif(_p->>''bank_account_id'','''')::uuid, fee_pct=coalesce(nullif(_p->>''fee_pct'','''')::numeric,0),');
 d := replace(d, ' RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION ''رمز المنفذ مستخدم'';', ' IF EXISTS(SELECT 1 FROM sf_outlets x WHERE x.id=v AND x.bank_account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM bank_accounts b WHERE b.id=x.bank_account_id AND b.org_id=_org)) THEN RAISE EXCEPTION ''الحساب البنكي خارج المجموعة''; END IF;
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION ''رمز المنفذ مستخدم'';');
 IF d NOT LIKE '%SET bank_account_id=nullif%' OR d NOT LIKE '%bank_account_id=CASE WHEN%' OR d NOT LIKE '%الحساب البنكي خارج المجموعة%' THEN RAISE EXCEPTION 'outlet patch did not apply'; END IF;
 EXECUTE d;
 e := replace(e, '''ledger'', coalesce(', '''bank_accounts'', coalesce((SELECT jsonb_agg(jsonb_build_object(''id'',b.id,''name'',coalesce(b.account_name,b.beneficiary_name),''masked'',b.account_number_masked,''school_id'',b.school_id) ORDER BY b.account_name) FROM bank_accounts b WHERE b.org_id=_org AND b.is_active),''[]''),
  ''ledger'', coalesce(');
 IF e NOT LIKE '%''bank_accounts''%' THEN RAISE EXCEPTION 'setup patch did not apply'; END IF;
 EXECUTE e;
END $m$;