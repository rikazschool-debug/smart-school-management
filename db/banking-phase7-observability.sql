-- Development only: install exclusively beside banking-phase7.sql in the isolated database.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Synthetic database required'; END IF; END $$;
CREATE FUNCTION public.bank_financial_capabilities(_school uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('enabled',current_database()='p7_synthetic' AND coalesce((SELECT ready FROM private.bank_test_environment WHERE id),false),
 'view',_bank_fin_ok(_school,'financial_view'),'approve',_bank_fin_ok(_school,'financial_approve'),
 'reverse',_bank_fin_ok(_school,'financial_reverse'),'settlement',_bank_fin_ok(_school,'settlement_view'),
 'settlement_approve',_bank_fin_ok(_school,'settlement_approve'),'settlement_reopen',_bank_fin_ok(_school,'settlement_reopen')) $$;

CREATE FUNCTION public.bank_operation_list(_org uuid,_school uuid DEFAULT NULL,_f jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; BEGIN
 IF _school IS NULL THEN PERFORM _bank_owner_guard(_org); ELSE
  IF school_org(_school) IS DISTINCT FROM _org THEN RAISE EXCEPTION 'School outside organization' USING ERRCODE='42501'; END IF;
  PERFORM _bank_fin_guard(_school,'financial_view');
 END IF;
 WITH records AS (SELECT t.id,t.org_id,t.school_id,t.account_id,t.bank_ref,t.amount,t.currency,t.received_at,t.value_date,t.status,t.match_status,s.name school,
  b.name_ar bank,_bank_mask(a.iban) account,
  (SELECT coalesce(jsonb_agg(c.claim_no),'[]') FROM bank_transaction_matches m JOIN bank_transfer_claims c ON c.id=m.claim_id WHERE m.transaction_id=t.id) claims,
  (SELECT coalesce(jsonb_agg(r.number),'[]') FROM bank_collection_links l JOIN sf_receipts r ON r.collection_id=l.collection_id WHERE l.transaction_id=t.id) receipts,
  (SELECT coalesce(sum(c.amount),0) FROM bank_collection_links l JOIN sf_collections c ON c.id=l.collection_id WHERE l.transaction_id=t.id AND c.status<>'reversed') collected
 FROM bank_transactions t JOIN bank_accounts a ON a.id=t.account_id JOIN banks b ON b.id=a.bank_id JOIN schools s ON s.id=t.school_id
 WHERE t.org_id=_org AND (_school IS NULL OR t.school_id=_school)
 AND (nullif(_f->>'account','') IS NULL OR t.account_id=(_f->>'account')::uuid)
 AND (nullif(_f->>'school','') IS NULL OR t.school_id=(_f->>'school')::uuid)
 AND (nullif(_f->>'status','') IS NULL OR t.match_status=_f->>'status')
 AND (nullif(_f->>'from','') IS NULL OR _bank_txn_date(t)>=(_f->>'from')::date)
 AND (nullif(_f->>'to','') IS NULL OR _bank_txn_date(t)<=(_f->>'to')::date)
 AND (nullif(_f->>'min','') IS NULL OR t.amount>=(_f->>'min')::numeric)
 AND (nullif(_f->>'max','') IS NULL OR t.amount<=(_f->>'max')::numeric))
 SELECT jsonb_build_object('total',count(*),'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM
 (SELECT * FROM records r WHERE nullif(_f->>'q','') IS NULL OR concat_ws(' ',r.bank_ref,r.claims::text,r.receipts::text) ILIKE '%'||(_f->>'q')||'%'
 ORDER BY received_at DESC,id LIMIT least(greatest(coalesce((_f->>'limit')::int,25),1),200) OFFSET greatest(coalesce((_f->>'offset')::int,0),0)) x),'[]')) INTO result FROM records;
 RETURN result;
END $$;

CREATE FUNCTION public.bank_operation_detail(_txn uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_transactions; BEGIN
 SELECT * INTO t FROM bank_transactions WHERE id=_txn;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Operation unavailable' USING ERRCODE='42501'; END IF;
 IF NOT is_org_owner(t.org_id) THEN PERFORM _bank_fin_guard(t.school_id,'financial_view'); END IF;
 RETURN jsonb_build_object('transaction',to_jsonb(t)-ARRAY['raw','payer_account_hash','payer_account_enc'],
 'account',(SELECT jsonb_build_object('bank',b.name_ar,'account',_bank_mask(a.iban),'school',s.name) FROM bank_accounts a JOIN banks b ON b.id=a.bank_id JOIN schools s ON s.id=a.school_id WHERE a.id=t.account_id),
 'claims',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'claim_no',c.claim_no,'guardian',g.full_name,'status',c.status,
 'attachments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.file_name,'mime',a.mime)),'[]') FROM bank_transfer_claim_attachments a WHERE a.claim_id=c.id))),'[]')
 FROM bank_transfer_claims c JOIN guardians g ON g.id=c.guardian_id WHERE c.id IN(SELECT claim_id FROM bank_transaction_matches WHERE transaction_id=t.id)),
 'matches',(SELECT coalesce(jsonb_agg(to_jsonb(m)),'[]') FROM bank_transaction_matches m WHERE m.transaction_id=t.id),
 'collections',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'student',s.full_name,'amount',c.amount,'status',c.status,'receipt',to_jsonb(r),
 'allocations',(SELECT jsonb_agg(jsonb_build_object('obligation',a.obligation_id,'amount',a.amount,'year',b.year_id,'kind',b.kind)) FROM sf_allocations a JOIN sf_obligations b ON b.id=a.obligation_id WHERE a.collection_id=c.id))),'[]')
 FROM bank_collection_links l JOIN sf_collections c ON c.id=l.collection_id JOIN students s ON s.id=c.student_id LEFT JOIN sf_receipts r ON r.collection_id=c.id WHERE l.transaction_id=t.id),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM bank_receipt_groups g WHERE g.transaction_id=t.id),
 'timeline',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'at',e.created_at,'actor',e.actor,'action',e.action,'entity',e.entity,'correlation_id',t.id,
 'before',_bank_audit_clean(e.before_data),'after',_bank_audit_clean(e.after_data)) ORDER BY e.created_at,e.id),'[]') FROM bank_events e
 WHERE e.org_id=t.org_id AND (e.entity_id=t.id OR e.entity_id IN(SELECT id FROM bank_transaction_matches WHERE transaction_id=t.id)
 OR e.entity_id IN(SELECT claim_id FROM bank_transaction_matches WHERE transaction_id=t.id) OR e.entity_id IN(SELECT id FROM bank_receipt_groups WHERE transaction_id=t.id))),
 'settlements',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]') FROM bank_reconciliations r JOIN bank_reconciliation_items i ON i.reconciliation_id=r.id WHERE i.transaction_id=t.id));
END $$;

CREATE FUNCTION public.bank_family_collection_summary(_claim uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c bank_transfer_claims; BEGIN
 SELECT cl.* INTO c FROM bank_transfer_claims cl JOIN guardians g ON g.id=cl.guardian_id AND g.user_id=auth.uid()
 JOIN schools s ON s.id=cl.school_id AND s.is_active JOIN organizations o ON o.id=cl.org_id AND o.is_active WHERE cl.id=_claim;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Family operation unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('status',c.financial_status,'claim_no',c.claim_no,'groups',
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'ref',g.internal_ref,'total',g.total_amount,'allocated',g.allocated_amount,'unallocated',g.unallocated_amount,'status',g.status,'approved_at',g.approved_at)),'[]') FROM bank_receipt_groups g
 WHERE g.guardian_id=c.guardian_id AND g.transaction_id IN(SELECT transaction_id FROM bank_transaction_matches WHERE claim_id=c.id)),
 'receipts',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY co.created_at),'[]') FROM sf_receipts r JOIN sf_collections co ON co.id=r.collection_id
 WHERE co.payload->>'bank_claim_id'=c.id::text AND EXISTS(SELECT 1 FROM student_guardians sg WHERE sg.student_id=co.student_id AND sg.guardian_id=c.guardian_id AND sg.verified AND sg.can_follow)));
END $$;

ALTER TABLE bank_reconciliations ADD COLUMN period_end date;
ALTER TABLE bank_reconciliations ADD COLUMN version integer NOT NULL DEFAULT 0;
CREATE TABLE public.bank_reconciliation_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),reconciliation_id uuid NOT NULL REFERENCES bank_reconciliations(id),version integer NOT NULL,
 action text NOT NULL CHECK(action IN('snapshot','approve','reopen')),snapshot jsonb NOT NULL,actor uuid NOT NULL DEFAULT auth.uid(),reason text,
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(reconciliation_id,version));
GRANT SELECT,INSERT ON public.bank_reconciliation_versions TO service_role;
ALTER TABLE public.bank_reconciliation_versions ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER bank_reconciliation_versions_sealed BEFORE UPDATE OR DELETE ON public.bank_reconciliation_versions FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();

CREATE FUNCTION public.bank_settlement_preview(_account uuid,_from date,_to date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE school uuid;result jsonb; BEGIN
 SELECT school_id INTO school FROM bank_accounts WHERE id=_account AND is_active;
 PERFORM _bank_fin_guard(school,'settlement_view');
 IF _from IS NULL OR _to IS NULL OR _from>_to THEN RAISE EXCEPTION 'Invalid settlement period'; END IF;
 WITH movements AS (SELECT t.*,(SELECT coalesce(sum(c.amount),0) FROM bank_collection_links l JOIN sf_collections c ON c.id=l.collection_id WHERE l.transaction_id=t.id AND c.status<>'reversed') collected
 FROM bank_transactions t WHERE t.account_id=_account AND _bank_txn_date(t) BETWEEN _from AND _to),
 lines AS (SELECT id transaction_id,NULL::uuid collection_id,bank_ref,amount,collected,
 CASE WHEN status IN('reversed','returned') OR direction IN('reversal','return') THEN 'reversed'
 WHEN match_status='not_student' THEN 'not_student' WHEN direction='out' THEN 'outgoing'
 WHEN collected=amount THEN 'posted' WHEN collected>0 THEN 'difference' ELSE 'unmatched' END kind FROM movements),
 manual AS (SELECT NULL::uuid transaction_id,c.id collection_id,c.ref bank_ref,c.amount,0::numeric collected,'manual_unlinked'::text kind FROM sf_collections c
 WHERE c.school_id=school AND c.method='bank' AND c.status<>'reversed' AND c.paid_at BETWEEN _from AND _to AND NOT EXISTS(SELECT 1 FROM bank_collection_links l WHERE l.collection_id=c.id)),
 all_lines AS (SELECT * FROM lines UNION ALL SELECT * FROM manual)
 SELECT jsonb_build_object('account_id',_account,'school_id',school,'from',_from,'to',_to,'opening_balance',NULL,'closing_balance',NULL,'balance_source',NULL,
 'bank_in',coalesce((SELECT sum(amount) FROM movements WHERE direction='in'),0),'bank_out',coalesce((SELECT sum(amount) FROM movements WHERE direction='out'),0),
 'student_collected',coalesce((SELECT sum(collected) FROM movements),0),'difference',coalesce((SELECT sum(amount-collected) FROM lines WHERE kind IN('difference','unmatched')),0),
 'unlinked_manual',coalesce((SELECT sum(amount) FROM manual),0),
 'unresolved',coalesce((SELECT count(*) FROM all_lines WHERE kind IN('difference','unmatched','manual_unlinked') OR (kind='reversed' AND collected>0)),0),
 'coverage_verified',false,'can_approve',false,'lines',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM all_lines x),'[]')) INTO result;
 -- No statement contains a trustworthy coverage/balance source in the current
 -- import contract. Never invent completeness or allow a false zero-difference approval.
 RETURN result;
END $$;

CREATE FUNCTION public.bank_settlement_save(_account uuid,_from date,_to date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb;r bank_reconciliations; BEGIN
 snapshot:=bank_settlement_preview(_account,_from,_to); PERFORM _bank_fin_guard((snapshot->>'school_id')::uuid,'settlement_approve');
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-settlement:'||_account||':'||_from,0));
 SELECT * INTO r FROM bank_reconciliations WHERE account_id=_account AND day=_from FOR UPDATE;
 IF r.status='approved' THEN RAISE EXCEPTION 'Approved settlement requires explicit reopen'; END IF;
 IF r.id IS NULL THEN INSERT INTO bank_reconciliations(account_id,org_id,school_id,day,period_end) SELECT _account,org_id,school_id,_from,_to FROM bank_accounts WHERE id=_account RETURNING * INTO r; END IF;
 UPDATE bank_reconciliations SET period_end=_to,total_in=(snapshot->>'bank_in')::numeric,posted_total=(snapshot->>'student_collected')::numeric,
 difference=(snapshot->>'difference')::numeric,unlinked_manual_total=(snapshot->>'unlinked_manual')::numeric,version=version+1,updated_at=now() WHERE id=r.id RETURNING * INTO r;
 INSERT INTO bank_reconciliation_versions(reconciliation_id,version,action,snapshot) VALUES(r.id,r.version,'snapshot',snapshot);
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(r.org_id,r.school_id,'bank_reconciliations',r.id,'settlement_snapshot',jsonb_build_object('version',r.version));
 RETURN r.id;
END $$;
CREATE FUNCTION public.bank_settlement_decide(_id uuid,_action text,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r bank_reconciliations;snapshot jsonb; BEGIN
 SELECT * INTO r FROM bank_reconciliations WHERE id=_id;
 PERFORM _bank_fin_guard(r.school_id,CASE WHEN _action='reopen' THEN 'settlement_reopen' ELSE 'settlement_approve' END);
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-settlement:'||r.account_id||':'||r.day,0));
 SELECT * INTO r FROM bank_reconciliations WHERE id=_id FOR UPDATE;
 IF _action NOT IN('approve','reopen') OR length(btrim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'Action and reason required'; END IF;
 IF _action='approve' THEN
  -- Freeze the two sources during this short final comparison; a later import
  -- invalidates coverage and requires a separately authorized reopen.
  LOCK TABLE bank_transactions,sf_collections,bank_collection_links IN SHARE MODE;
  snapshot:=bank_settlement_preview(r.account_id,r.day,r.period_end);
  IF r.status='approved' THEN RAISE EXCEPTION 'Settlement already approved'; END IF;
  IF NOT (snapshot->>'coverage_verified')::boolean OR (snapshot->>'unresolved')::integer>0 THEN RAISE EXCEPTION 'Statement coverage unverified or unresolved differences'; END IF;
  UPDATE bank_reconciliations SET status='submitted' WHERE id=r.id AND status='open';
  UPDATE bank_reconciliations SET status='approved',approved_by=auth.uid(),approved_at=now(),version=version+1 WHERE id=r.id RETURNING * INTO r;
 ELSE
  IF r.status<>'approved' THEN RAISE EXCEPTION 'Only approved settlements can reopen'; END IF;
  PERFORM set_config('rikaz.bank_settlement_reopen','on',true);
  UPDATE bank_reconciliations SET status='open',approved_by=NULL,approved_at=NULL,version=version+1 WHERE id=r.id RETURNING * INTO r;
  snapshot:=bank_settlement_preview(r.account_id,r.day,r.period_end);
 END IF;
 INSERT INTO bank_reconciliation_versions(reconciliation_id,version,action,snapshot,reason) VALUES(r.id,r.version,_action,snapshot,_reason);
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(r.org_id,r.school_id,'bank_reconciliations',r.id,'settlement_'||_action,jsonb_build_object('version',r.version,'reason',_reason));
END $$;
REVOKE EXECUTE ON FUNCTION public.bank_financial_capabilities(uuid),public.bank_operation_list(uuid,uuid,jsonb),public.bank_operation_detail(uuid),public.bank_family_collection_summary(uuid),public.bank_settlement_preview(uuid,date,date),public.bank_settlement_save(uuid,date,date),public.bank_settlement_decide(uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.bank_financial_capabilities(uuid),public.bank_operation_list(uuid,uuid,jsonb),public.bank_operation_detail(uuid),public.bank_family_collection_summary(uuid),public.bank_settlement_preview(uuid,date,date),public.bank_settlement_save(uuid,date,date),public.bank_settlement_decide(uuid,text,text) TO authenticated,service_role;
COMMIT;