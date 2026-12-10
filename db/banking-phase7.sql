-- Phase-seven development artifact, NOT an automatically applied migration.
-- Financial execution fails closed outside the independently restored synthetic database.
BEGIN;
CREATE TABLE private.bank_test_environment(id boolean PRIMARY KEY CHECK(id), ready boolean NOT NULL DEFAULT false);
REVOKE ALL ON private.bank_test_environment FROM public,anon,authenticated,service_role;

CREATE FUNCTION public._bank_fin_gate() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF current_database()<>'p7_synthetic' OR NOT coalesce((SELECT ready FROM private.bank_test_environment WHERE id),false) THEN
  RAISE EXCEPTION 'Financial test environment not verified' USING ERRCODE='42501';
 END IF;
END $$;
CREATE FUNCTION public._bank_fin_ok(_school uuid,_action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM schools s JOIN organizations o ON o.id=s.org_id
  WHERE s.id=_school AND s.is_active AND o.is_active AND section_enabled(o.id,'finance')) AND
 (is_org_owner(school_org(_school)) OR perm_allows(_school,'bank_reconciliation',_action)) $$;
CREATE FUNCTION public._bank_fin_guard(_school uuid,_action text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM _bank_fin_gate(); IF NOT coalesce(_bank_fin_ok(_school,_action),false) THEN
 RAISE EXCEPTION 'Financial permission required' USING ERRCODE='42501'; END IF; END $$;
-- Replace only the previous stage's blanket prohibition. All identity, original
-- evidence and revision checks remain in the original trigger definition.
DO $patch$ DECLARE original text; needle text := 'if new.status=''approved'' or old.status=''approved'' then raise exception ''bank: financial approval is disabled until phase 07'' using errcode=''42501''; end if;'; BEGIN
 SELECT pg_get_functiondef('public._bank_claim_phase05_guard()'::regprocedure) INTO original;
 IF position(needle in original)=0 THEN RAISE EXCEPTION 'Unexpected phase-six claim guard'; END IF;
 EXECUTE replace(original,needle,'if new.status=''approved'' or old.status=''approved'' then perform public._bank_fin_guard(new.school_id,case when current_setting(''rikaz.bank_financial_action'',true)=''reverse'' then ''financial_reverse'' else ''financial_approve'' end); if current_setting(''rikaz.bank_financial_rpc'',true) is distinct from ''on'' then raise exception ''Financial RPC required'' using errcode=''42501''; end if; end if;');
END $patch$;
CREATE OR REPLACE FUNCTION public._bank_match_phase06_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF new.status='approved' THEN
  PERFORM public._bank_fin_guard((SELECT school_id FROM bank_transactions WHERE id=new.transaction_id),'financial_approve');
  IF current_setting('rikaz.bank_financial_rpc',true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'Financial RPC required' USING ERRCODE='42501'; END IF;
 END IF;
 IF tg_op='UPDATE' AND row(new.transaction_id,new.claim_id,new.collection_id,new.kind) IS DISTINCT FROM row(old.transaction_id,old.claim_id,old.collection_id,old.kind) THEN RAISE EXCEPTION 'bank: match identity is immutable' USING ERRCODE='42501'; END IF;
 RETURN new;
END $$;

CREATE TABLE public.bank_financial_operations(
 org_id uuid NOT NULL REFERENCES organizations(id), request_key uuid NOT NULL,
 transaction_id uuid NOT NULL REFERENCES bank_transactions(id), kind text NOT NULL,
 payload jsonb NOT NULL,result jsonb NOT NULL, actor uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,request_key));
REVOKE ALL ON public.bank_financial_operations FROM public,anon,authenticated;
GRANT SELECT,INSERT ON public.bank_financial_operations TO service_role;
ALTER TABLE public.bank_financial_operations ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER bank_financial_operations_sealed BEFORE UPDATE OR DELETE ON public.bank_financial_operations FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();
ALTER TABLE bank_transaction_matches ADD COLUMN financial_decision text NOT NULL DEFAULT 'pending' CHECK(financial_decision IN ('pending','approved','partial','rejected','review','needs_info','suspended'));
ALTER TABLE bank_transfer_claims ADD COLUMN financial_status text NOT NULL DEFAULT 'pending';
ALTER TABLE bank_receipt_allocations DROP CONSTRAINT bank_receipt_allocations_collection_id_key;
DROP INDEX IF EXISTS bank_match_one_approved;
-- Several obligation lines may belong to ONE collection; the collection link remains unique.
CREATE OR REPLACE FUNCTION public._bank_link_trg() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE tx uuid; linked uuid;
BEGIN
 IF new.collection_id IS NULL THEN RETURN new; END IF;
 IF tg_table_name='bank_receipt_allocations' THEN
  SELECT transaction_id INTO tx FROM bank_receipt_groups WHERE id=new.group_id;
 ELSE
  IF new.status<>'approved' THEN RETURN new; END IF; tx:=new.transaction_id;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM sf_collections WHERE id=new.collection_id AND status<>'reversed') THEN RAISE EXCEPTION 'Reversed or missing collection'; END IF;
 SELECT transaction_id INTO linked FROM bank_collection_links WHERE collection_id=new.collection_id;
 IF linked IS NOT NULL AND linked<>tx THEN RAISE EXCEPTION 'Collection linked to a different transaction'; END IF;
 INSERT INTO bank_collection_links(collection_id,transaction_id,via) VALUES(new.collection_id,tx,
  CASE WHEN tg_table_name='bank_receipt_allocations' THEN 'allocation' ELSE 'manual_match' END) ON CONFLICT(collection_id) DO NOTHING;
 RETURN new;
END $$;
ALTER FUNCTION public._bank_step_ok(text,text,text) RENAME TO _bank_step_phase6;
CREATE FUNCTION public._bank_step_ok(_kind text,_from text,_to text) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT _bank_step_phase6(_kind,_from,_to) OR (_kind,_from,_to) IN
 (('group','approved','pending_approval'),('match','approved','pending_approval'),('match','pending_approval','approved'),('match','confirmed','approved'),('claim','pending_financial','approved'),
  ('claim','approved','pending_financial'),('txn_match','approved','pending_approval'),('txn_match','pending_approval','approved'),('txn_match','previous_payment','pending_approval'))
 OR (_kind='recon' AND _from='approved' AND _to='open' AND current_setting('rikaz.bank_settlement_reopen',true)='on') $$;

CREATE FUNCTION public._bank_fin_revision(_match uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT encode(extensions.digest(convert_to(jsonb_build_object('match',to_jsonb(m),'txn',to_jsonb(t),'balances',
  (SELECT jsonb_agg(jsonb_build_object('id',b.id,'balance',_sf_balance(b.id)) ORDER BY b.id) FROM sf_obligations b
   WHERE b.school_id=t.school_id AND (b.student_id IN(SELECT student_id FROM bank_transfer_claim_students WHERE claim_id=m.claim_id)
    OR b.student_id=(SELECT student_id FROM sf_collections WHERE id=m.collection_id))),
  'allocated',(SELECT coalesce(sum(allocated_amount),0) FROM bank_receipt_groups WHERE transaction_id=t.id AND status NOT IN('reversed','cancelled')))::text,'UTF8'),'sha256'),'hex')
 FROM bank_transaction_matches m JOIN bank_transactions t ON t.id=m.transaction_id WHERE m.id=_match $$;

CREATE FUNCTION public.bank_finance_queue(_school uuid,_f jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE n int; rows jsonb; lim int:=least(greatest(coalesce((_f->>'limit')::int,25),1),100); offst int:=greatest(coalesce((_f->>'offset')::int,0),0);
BEGIN
 PERFORM _bank_fin_guard(_school,'financial_view');
 SELECT count(*) INTO n FROM bank_transaction_matches m JOIN bank_transactions t ON t.id=m.transaction_id WHERE t.school_id=_school AND t.status='confirmed'
 AND m.status IN('confirmed','pending_approval','approved') AND m.financial_decision NOT IN('approved','rejected') AND m.classification IS DISTINCT FROM 'conflict'
 AND (nullif(_f->>'q','') IS NULL OR t.bank_ref ILIKE '%'||(_f->>'q')||'%');
 SELECT coalesce(jsonb_agg(x),'[]') INTO rows FROM (SELECT m.id,m.kind,m.matched_amount,m.financial_decision,m.claim_id,m.collection_id,t.amount,t.bank_ref,t.value_date,
  (SELECT claim_no FROM bank_transfer_claims WHERE id=m.claim_id) claim_no FROM bank_transaction_matches m JOIN bank_transactions t ON t.id=m.transaction_id
  WHERE t.school_id=_school AND t.status='confirmed' AND m.status IN('confirmed','pending_approval','approved') AND m.financial_decision NOT IN('approved','rejected')
  AND m.classification IS DISTINCT FROM 'conflict' AND (nullif(_f->>'q','') IS NULL OR t.bank_ref ILIKE '%'||(_f->>'q')||'%') ORDER BY m.created_at,m.id LIMIT lim OFFSET offst) x;
 RETURN jsonb_build_object('total',n,'rows',rows);
END $$;
CREATE FUNCTION public.bank_finance_detail(_match uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE m bank_transaction_matches;t bank_transactions;
BEGIN
 SELECT * INTO m FROM bank_transaction_matches WHERE id=_match; SELECT * INTO t FROM bank_transactions WHERE id=m.transaction_id;
 PERFORM _bank_fin_guard(t.school_id,'financial_view');
 RETURN jsonb_build_object('match',to_jsonb(m),'transaction',to_jsonb(t)-'raw'-'payer_account_enc'-'payer_account_hash',
 'claim',(SELECT to_jsonb(c)-'payer_account_enc'-'payer_account_hash'-'accountant_note' FROM bank_transfer_claims c WHERE c.id=m.claim_id),
 'students',(SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.full_name,'obligations',
   (SELECT coalesce(jsonb_agg(to_jsonb(b)||jsonb_build_object('balance',_sf_balance(b.id)) ORDER BY b.year_id,b.term,b.kind),'[]') FROM sf_obligations b WHERE b.student_id=s.id AND b.school_id=t.school_id AND b.status<>'void'),
   'credit_moves',(SELECT coalesce(jsonb_agg(to_jsonb(cm)||jsonb_build_object('unwound',(SELECT coalesce(sum(x.amount),0) FROM sf_credit_compensations x WHERE x.move_id=cm.id)) ORDER BY cm.created_at),'[]') FROM sf_credit_moves cm WHERE cm.student_id=s.id)) ORDER BY s.id)
  FROM students s WHERE s.id IN(SELECT student_id FROM bank_transfer_claim_students WHERE claim_id=m.claim_id) OR s.id=(SELECT student_id FROM sf_collections WHERE id=m.collection_id)),
 'revision',_bank_fin_revision(_match),'can_approve',_bank_fin_ok(t.school_id,'financial_approve'),'can_reverse',_bank_fin_ok(t.school_id,'financial_reverse'),
 'return_evidence',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'amount',r.amount,'bank_ref',r.bank_ref,'value_date',r.value_date,'direction',r.direction) ORDER BY r.created_at),'[]')
  FROM bank_transactions r WHERE r.reversal_of=t.id AND r.status='confirmed' AND r.source='mock' AND NOT EXISTS(SELECT 1 FROM bank_return_evidence e WHERE e.transaction_id=r.id)),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object('returned',(SELECT coalesce(sum(e.amount),0) FROM bank_return_evidence e WHERE e.group_id=g.id),
  'allocations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'student_id',a.student_id,'student',(SELECT full_name FROM students WHERE id=a.student_id),
   'obligation_id',a.obligation_id,'kind',a.kind,'amount',a.amount,'collection_id',a.collection_id,
   'returned',(SELECT coalesce(sum(l.amount),0) FROM sf_collection_return_lines l WHERE l.bank_allocation_id=a.id)) ORDER BY a.created_at),'[]')
   FROM bank_receipt_allocations a WHERE a.group_id=g.id AND a.status='posted'))),'[]') FROM bank_receipt_groups g WHERE g.transaction_id=t.id));
END $$;

CREATE FUNCTION public.bank_finance_approve(_match uuid,_key uuid,_p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m bank_transaction_matches;t bank_transactions;g bank_receipt_groups; old bank_financial_operations;item jsonb;line jsonb;obligation_row sf_obligations;
 cid uuid;rid uuid;stid uuid;amt numeric;total numeric:=0;initial_claim_allocated numeric:=0; ids uuid[]:='{}'; payload jsonb; result jsonb; pt sf_pending_transfers; prev sf_collections;
BEGIN
 SELECT * INTO m FROM bank_transaction_matches WHERE id=_match; SELECT * INTO t FROM bank_transactions WHERE id=m.transaction_id;
 PERFORM _bank_fin_guard(t.school_id,'financial_approve');
 PERFORM set_config('rikaz.bank_financial_rpc','on',true);
 PERFORM set_config('rikaz.bank_financial_action','approve',true);
 PERFORM set_config('rikaz.bank_claim_rpc','on',true);
 PERFORM set_config('rikaz.bank_match_rpc','on',true);
 IF _key IS NULL OR jsonb_typeof(_p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Idempotency key and payload required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||t.id,0));
 SELECT * INTO t FROM bank_transactions WHERE id=t.id FOR UPDATE; SELECT * INTO m FROM bank_transaction_matches WHERE id=_match FOR UPDATE;
 payload:=jsonb_build_object('match',_match,'input',_p);
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=t.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.payload<>payload OR old.kind<>'approve' THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 IF t.direction<>'in' OR t.status<>'confirmed' OR t.source<>'mock' OR NOT EXISTS(SELECT 1 FROM bank_accounts a JOIN banks ba ON ba.id=a.bank_id
  WHERE a.id=t.account_id AND a.is_active AND ba.code='MOCK') THEN RAISE EXCEPTION 'Only confirmed synthetic MOCK transactions are permitted'; END IF;
 IF m.status NOT IN('confirmed','pending_approval','approved') OR m.classification='conflict' OR m.financial_decision IN('approved','rejected','suspended','review','needs_info')
  OR EXISTS(SELECT 1 FROM bank_transaction_matches WHERE transaction_id=t.id AND status='possible' AND classification='conflict')
  OR EXISTS(SELECT 1 FROM bank_transactions WHERE reversal_of=t.id) THEN RAISE EXCEPTION 'Match is not financially ready'; END IF;
 IF _p->>'revision' IS DISTINCT FROM _bank_fin_revision(_match) THEN RAISE EXCEPTION 'Financial data changed; reload'; END IF;
 SELECT * INTO g FROM bank_receipt_groups WHERE transaction_id=t.id AND status NOT IN('cancelled','reversed') FOR UPDATE;
 IF g.id IS NULL THEN INSERT INTO bank_receipt_groups(transaction_id,org_id,school_id,total_amount,guardian_id)
  VALUES(t.id,t.org_id,t.school_id,t.amount,m.guardian_id) RETURNING * INTO g;
 ELSE IF g.status='approved' THEN UPDATE bank_receipt_groups SET status='pending_approval' WHERE id=g.id; END IF; END IF;
 IF m.kind='previous' THEN
  IF jsonb_typeof(_p->'previous_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'previous_ids')=0 THEN RAISE EXCEPTION 'Explicit previous collections required'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(_p->'previous_ids') x GROUP BY x HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate previous collection'; END IF;
  FOR prev IN SELECT c.* FROM sf_collections c WHERE c.id IN(SELECT x::uuid FROM jsonb_array_elements_text(_p->'previous_ids') x) ORDER BY c.id FOR UPDATE LOOP
   IF prev.school_id<>t.school_id OR prev.status='reversed' OR prev.method<>'bank' OR NOT EXISTS(SELECT 1 FROM bank_transaction_matches pm WHERE pm.transaction_id=t.id AND pm.collection_id=prev.id AND pm.kind='previous' AND pm.status IN('confirmed','pending_approval') AND pm.matched_amount=prev.amount AND pm.evidence<>'{}'::jsonb AND pm.reviewed_by IS NOT NULL AND pm.decided_at IS NOT NULL AND pm.classification IS DISTINCT FROM 'conflict') THEN RAISE EXCEPTION 'Previous collection is not independently matched'; END IF;
   SELECT * INTO pt FROM sf_pending_transfers WHERE collection_id=prev.id ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
   IF pt.id IS NOT NULL AND pt.status<>'approved' THEN RAISE EXCEPTION 'Previous transfer must be approved through its existing path'; END IF;
   IF EXISTS(SELECT 1 FROM bank_collection_links WHERE collection_id=prev.id) THEN RAISE EXCEPTION 'Collection already financially linked'; END IF;
   total:=total+prev.amount; ids:=array_append(ids,prev.id);
   IF total+g.allocated_amount>t.amount THEN RAISE EXCEPTION 'Previous collections exceed available transfer'; END IF;
   SELECT id INTO rid FROM sf_receipts WHERE collection_id=prev.id; IF rid IS NULL THEN RAISE EXCEPTION 'Existing receipt required'; END IF;
   INSERT INTO bank_receipt_allocations(group_id,student_id,year_id,obligation_id,kind,amount,collection_id,receipt_id,status)
    SELECT g.id,prev.student_id,b.year_id,a.obligation_id,'previous',a.amount,prev.id,rid,'posted' FROM sf_allocations a JOIN sf_obligations b ON b.id=a.obligation_id WHERE a.collection_id=prev.id;
   UPDATE bank_transaction_matches SET status='approved',financial_decision='approved',reviewed_by=auth.uid(),decided_at=now() WHERE transaction_id=t.id AND collection_id=prev.id AND status IN('confirmed','pending_approval');
  END LOOP;
  IF cardinality(ids)<>jsonb_array_length(_p->'previous_ids') THEN RAISE EXCEPTION 'Previous collection missing'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM bank_transaction_matches WHERE transaction_id=t.id AND kind='previous' AND status IN('confirmed','pending_approval','approved')) THEN RAISE EXCEPTION 'Previous payment prevents new collection'; END IF;
  IF jsonb_typeof(_p->'students') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'students') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Student allocations required'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(_p->'students') x GROUP BY x->>'student_id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Student repeated'; END IF;
  PERFORM 1 FROM students WHERE id IN(SELECT (x->>'student_id')::uuid FROM jsonb_array_elements(_p->'students') x) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM sf_obligations WHERE id IN(SELECT (a->>'obligation_id')::uuid FROM jsonb_array_elements(_p->'students') x CROSS JOIN LATERAL jsonb_array_elements(x->'allocations') a) ORDER BY id FOR UPDATE;
  SELECT coalesce(sum(a.amount),0) INTO initial_claim_allocated FROM bank_receipt_allocations a JOIN sf_collections c ON c.id=a.collection_id
   WHERE a.group_id=g.id AND c.payload->>'bank_claim_id'=m.claim_id::text AND a.status='posted';
  FOR item IN SELECT x FROM jsonb_array_elements(_p->'students') x ORDER BY x->>'student_id' LOOP
   stid:=(item->>'student_id')::uuid; amt:=0;
   IF NOT EXISTS(SELECT 1 FROM bank_transfer_claim_students cs JOIN student_guardians sg ON sg.student_id=cs.student_id AND sg.guardian_id=m.guardian_id AND sg.verified AND sg.can_follow
    WHERE cs.claim_id=m.claim_id AND cs.student_id=stid) THEN RAISE EXCEPTION 'Student is not a verified claim child'; END IF;
   IF jsonb_typeof(item->'allocations') IS DISTINCT FROM 'array' OR jsonb_array_length(item->'allocations') NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'One to four obligation allocations required'; END IF;
   FOR line IN SELECT x FROM jsonb_array_elements(item->'allocations') x LOOP
    SELECT * INTO obligation_row FROM sf_obligations WHERE id=(line->>'obligation_id')::uuid;
    IF obligation_row.student_id IS DISTINCT FROM stid OR obligation_row.school_id IS DISTINCT FROM t.school_id THEN RAISE EXCEPTION 'Obligation outside student or school'; END IF;
    amt:=amt+(line->>'amount')::numeric;
   END LOOP;
   total:=total+amt;
   IF total+g.allocated_amount>t.amount OR total>m.matched_amount-initial_claim_allocated THEN RAISE EXCEPTION 'Allocations exceed available matched amount'; END IF;
   cid:=sf_transfer_submit(stid,gen_random_uuid(),jsonb_build_object('method','bank','paid_at',coalesce(t.value_date,t.booking_date,_sf_today()),'ref',t.bank_ref,
    'bank_claim_id',m.claim_id,'bank_transaction_id',t.id,'notes',coalesce(_p->>'reason',''),'allocations',item->'allocations'));
   -- The existing submission records ONE collection. Mark its review only; never collect again.
   UPDATE sf_pending_transfers SET status='approved',decided_by=auth.uid(),decided_at=now(),updated_at=now() WHERE collection_id=cid AND status='pending';
   SET CONSTRAINTS sf_receipt_issue IMMEDIATE;
   SELECT id INTO rid FROM sf_receipts WHERE collection_id=cid; IF rid IS NULL THEN RAISE EXCEPTION 'Receipt issuance failed'; END IF;
   INSERT INTO bank_receipt_allocations(group_id,student_id,year_id,obligation_id,kind,amount,collection_id,receipt_id,status)
    SELECT g.id,stid,b.year_id,a.obligation_id,CASE WHEN y.status='closed' THEN 'previous' ELSE 'current' END,a.amount,cid,rid,'posted'
    FROM sf_allocations a JOIN sf_obligations b ON b.id=a.obligation_id JOIN academic_years y ON y.id=b.year_id WHERE a.collection_id=cid;
   ids:=array_append(ids,cid);
  END LOOP;
  -- Completion belongs to the whole claim across every transfer, not only this match.
  UPDATE bank_transaction_matches SET status='approved',financial_decision=CASE WHEN coalesce((SELECT sum(a.amount) FROM bank_receipt_allocations a JOIN sf_collections c ON c.id=a.collection_id
    WHERE c.payload->>'bank_claim_id'=m.claim_id::text AND a.status='posted'),0)>=(SELECT amount FROM bank_transfer_claims WHERE id=m.claim_id) THEN 'approved' ELSE 'partial' END,
   reviewed_by=auth.uid(),decided_at=now() WHERE id=m.id;
  UPDATE bank_transfer_claims SET financial_status=(SELECT financial_decision FROM bank_transaction_matches WHERE id=m.id),
   status=CASE WHEN (SELECT financial_decision FROM bank_transaction_matches WHERE id=m.id)='approved' THEN 'approved' ELSE 'pending_financial' END,
   transaction_id=t.id,approved_by=auth.uid(),approved_at=now(),revision=revision+1 WHERE id=m.claim_id;
 END IF;
 IF total<=0 THEN RAISE EXCEPTION 'Empty approval'; END IF;
 UPDATE bank_transactions SET match_status='pending_approval' WHERE id=t.id AND match_status<>'pending_approval';
 UPDATE bank_transactions SET match_status='approved' WHERE id=t.id;
 UPDATE bank_receipt_groups SET status='pending_approval' WHERE id=g.id AND status='draft';
 UPDATE bank_receipt_groups SET status='approved',approved_by=auth.uid(),approved_at=now() WHERE id=g.id;
 result:=jsonb_build_object('group_id',g.id,'collections',ids,'new_amount',CASE WHEN m.kind='previous' THEN 0 ELSE total END,'linked_amount',total,'unallocated',
  (SELECT unallocated_amount FROM bank_receipt_groups WHERE id=g.id));
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data) VALUES(t.org_id,t.school_id,'bank_receipt_groups',g.id,'financial_approve',to_jsonb(m),result);
 IF m.guardian_id IS NOT NULL THEN PERFORM _notify(gu.user_id,t.school_id,'bank_financial_approved','اعتماد التحصيل البنكي','اعتمد المحاسب توزيع الحوالة','/app/family-finance','bank-fin:'||_key)
  FROM guardians gu WHERE gu.id=m.guardian_id AND gu.user_id IS NOT NULL; END IF;
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(t.org_id,_key,t.id,'approve',payload,result);
 RETURN result;
END $$;

CREATE FUNCTION public.bank_finance_decide(_match uuid,_action text,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sch uuid; old bank_transaction_matches;
BEGIN
 SELECT * INTO old FROM bank_transaction_matches WHERE id=_match; SELECT school_id INTO sch FROM bank_transactions WHERE id=old.transaction_id;
 PERFORM _bank_fin_guard(sch,'financial_reject');
 IF _action NOT IN('rejected','review','needs_info','suspended','pending') OR length(btrim(coalesce(_reason,'')))<3 OR old.financial_decision IN('approved','partial') THEN RAISE EXCEPTION 'Decision or reason invalid'; END IF;
 UPDATE bank_transaction_matches SET financial_decision=_action WHERE id=_match;
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data)
 SELECT org_id,school_id,'bank_transaction_matches',_match,'financial_'||_action,to_jsonb(old),jsonb_build_object('reason',_reason) FROM bank_transactions WHERE id=old.transaction_id;
END $$;

CREATE FUNCTION public.bank_finance_reverse(_group uuid,_key uuid,_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g bank_receipt_groups;collection_row sf_collections;old bank_financial_operations;result jsonb;payload jsonb:=jsonb_build_object('group',_group,'reason',_reason); reversal_amount numeric; original_transaction bank_transactions;
BEGIN
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group; PERFORM _bank_fin_guard(g.school_id,'financial_reverse');
 PERFORM set_config('rikaz.bank_financial_rpc','on',true);
 PERFORM set_config('rikaz.bank_financial_action','reverse',true);
 PERFORM set_config('rikaz.bank_claim_rpc','on',true);
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||g.transaction_id,0)); SELECT * INTO g FROM bank_receipt_groups WHERE id=_group FOR UPDATE;
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=g.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.payload<>payload OR old.kind<>'reverse' THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 IF _key IS NULL OR length(btrim(coalesce(_reason,'')))<3 OR g.status NOT IN('approved','partially_cancelled') THEN RAISE EXCEPTION 'Reversal request invalid'; END IF;
 SELECT * INTO original_transaction FROM bank_transactions WHERE id=g.transaction_id FOR UPDATE;
 SELECT coalesce(sum(amount),0) INTO reversal_amount FROM bank_transactions WHERE reversal_of=g.transaction_id
 AND account_id=original_transaction.account_id AND currency=original_transaction.currency AND source='mock'
 AND direction IN('reversal','return') AND status='confirmed';
 IF reversal_amount<=0 THEN RAISE EXCEPTION 'Bank reversal evidence required'; END IF;
 IF reversal_amount>original_transaction.amount THEN RAISE EXCEPTION 'Reversal exceeds original transaction'; END IF;
 IF reversal_amount<original_transaction.amount THEN RAISE EXCEPTION 'Partial return requires separately approved partial processing'; END IF;
 -- The collection-scoped core rejects credit-backed or partially returned collections.
 -- Cancel the bank allocation while its original collection is still live;
 -- the existing allocation trigger correctly refuses linking reversed collections.
 -- All following reversals share this transaction, so any failure rolls back cancellation.
 UPDATE bank_receipt_allocations SET status='cancelled' WHERE group_id=g.id;
 FOR collection_row IN SELECT c.* FROM sf_collections c JOIN bank_collection_links l ON l.collection_id=c.id WHERE l.transaction_id=g.transaction_id ORDER BY c.id FOR UPDATE OF c LOOP
  IF collection_row.accounting_confirmed THEN RAISE EXCEPTION 'Official accounting reversal requires Wafeq confirmation'; END IF;
  -- Keep original receipt/allocations intact; use the CURRENT full reversal service.
  PERFORM _sf_reverse_core(collection_row.student_id,collection_row.id,_reason);
 END LOOP;
 UPDATE bank_receipt_groups SET status='reversed',cancel_refs=cancel_refs||jsonb_build_array(jsonb_build_object('key',_key,'reason',_reason,'at',now(),'actor',auth.uid())) WHERE id=g.id;
 UPDATE bank_transfer_claims SET financial_status='reversed',revision=revision+1 WHERE transaction_id=g.transaction_id;
 result:=jsonb_build_object('group_id',g.id,'status','reversed');
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data) VALUES(g.org_id,g.school_id,'bank_receipt_groups',g.id,'financial_reverse',to_jsonb(g),result);
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(g.org_id,_key,g.transaction_id,'reverse',payload,result);
 RETURN result;
END $$;

REVOKE EXECUTE ON FUNCTION public._bank_fin_gate(),public._bank_fin_ok(uuid,text),public._bank_fin_guard(uuid,text),public._bank_fin_revision(uuid),public._bank_step_ok(text,text,text),public._bank_step_phase6(text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_fin_gate(),public._bank_fin_ok(uuid,text),public._bank_fin_guard(uuid,text),public._bank_fin_revision(uuid),public._bank_step_ok(text,text,text),public._bank_step_phase6(text,text,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.bank_finance_queue(uuid,jsonb),public.bank_finance_detail(uuid),public.bank_finance_approve(uuid,uuid,jsonb),public.bank_finance_decide(uuid,text,text),public.bank_finance_reverse(uuid,uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.bank_finance_queue(uuid,jsonb),public.bank_finance_detail(uuid),public.bank_finance_approve(uuid,uuid,jsonb),public.bank_finance_decide(uuid,text,text),public.bank_finance_reverse(uuid,uuid,text) TO authenticated,service_role;

-- Expose the new server-enforced actions to the existing UI permission mirror.
ALTER FUNCTION public.perm_catalog() RENAME TO _perm_catalog_v_bank07_finance;
CREATE FUNCTION public.perm_catalog() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH b AS(SELECT public._perm_catalog_v_bank07_finance() c), s AS(
 SELECT jsonb_agg(CASE WHEN x.value->>'key'='bank_reconciliation' THEN jsonb_set(jsonb_set(x.value,'{actions}',coalesce(x.value->'actions','[]')||
 '["financial_view","financial_approve","financial_reject","financial_reverse","settlement_view","settlement_approve","settlement_reopen"]'::jsonb),
 '{labels}',coalesce(x.value->'labels','{}')||jsonb_build_object(
 'financial_view','عرض الاعتماد المالي وسجل العمليات','financial_approve','اعتماد الحوالة وإصدار السندات','financial_reject','رفض الاعتماد المالي',
 'financial_reverse','عكس الاعتماد المالي','settlement_view','عرض التسوية البنكية','settlement_approve','اعتماد التسوية البنكية','settlement_reopen','إعادة فتح التسوية'))
 ELSE x.value END) sections FROM b,jsonb_array_elements(b.c->'sections') x)
 SELECT jsonb_set(b.c,'{sections}',s.sections) FROM b,s $$;
REVOKE ALL ON FUNCTION public._perm_catalog_v_bank07_finance() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._perm_catalog_v_bank07_finance() TO service_role;
REVOKE ALL ON FUNCTION public.perm_catalog() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.perm_catalog() TO authenticated,service_role;
COMMIT;
