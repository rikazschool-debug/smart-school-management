-- Local financial continuation only. Never run on the shared test/production database.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
ALTER TABLE bank_transaction_matches DROP CONSTRAINT bank_match_target;
ALTER TABLE bank_transaction_matches ADD CONSTRAINT bank_match_target CHECK (
 (claim_id IS NOT NULL) <> (collection_id IS NOT NULL) OR status IN('rejected','withdrawn','cancelled')
 OR (claim_id IS NULL AND collection_id IS NULL AND guardian_id IS NULL AND kind='manual'
 AND evidence->>'origin'='accountant' AND reviewed_by IS NOT NULL AND decided_at IS NOT NULL));
CREATE TABLE public.bank_finance_selected_students(
 match_id uuid NOT NULL REFERENCES bank_transaction_matches(id), student_id uuid NOT NULL REFERENCES students(id),
 actor uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(match_id,student_id));
REVOKE ALL ON public.bank_finance_selected_students FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.bank_finance_selected_students TO service_role;
ALTER TABLE public.bank_finance_selected_students ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER bank_finance_students_sealed BEFORE UPDATE OR DELETE ON public.bank_finance_selected_students FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();
CREATE TABLE public.bank_claim_collection_evidence(
 claim_id uuid NOT NULL REFERENCES bank_transfer_claims(id), collection_id uuid PRIMARY KEY REFERENCES sf_collections(id),
 transaction_id uuid NOT NULL REFERENCES bank_transactions(id), actor uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON public.bank_claim_collection_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.bank_claim_collection_evidence TO service_role;
ALTER TABLE public.bank_claim_collection_evidence ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER bank_claim_evidence_sealed BEFORE UPDATE OR DELETE ON public.bank_claim_collection_evidence FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();

CREATE FUNCTION public.bank_finance_unmatched(_school uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 PERFORM _bank_fin_guard(_school,'financial_approve');
 RETURN (SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT t.id,t.bank_ref,t.amount FROM bank_transactions t
 JOIN bank_accounts a ON a.id=t.account_id JOIN banks b ON b.id=a.bank_id
 WHERE t.school_id=_school AND t.direction='in' AND t.status='confirmed' AND t.source='mock' AND a.is_synthetic AND a.is_active AND b.code='MOCK'
 AND NOT EXISTS(SELECT 1 FROM bank_transaction_matches m WHERE m.transaction_id=t.id AND m.status NOT IN('rejected'))
 AND NOT EXISTS(SELECT 1 FROM bank_receipt_groups g WHERE g.transaction_id=t.id AND g.status NOT IN('reversed','cancelled'))
 ORDER BY t.created_at,t.id LIMIT 100) x);
END $$;
CREATE FUNCTION public.bank_settlement_accounts(_school uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 PERFORM _bank_fin_guard(_school,'settlement_view');
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'bank_name',b.name_ar,'beneficiary',a.beneficiary_name)),'[]')
 FROM bank_accounts a JOIN banks b ON b.id=a.bank_id WHERE a.school_id=_school AND a.is_active);
END $$;

CREATE FUNCTION public.bank_finance_candidates(_txn uuid,_q text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_transactions; BEGIN
 SELECT * INTO t FROM bank_transactions WHERE id=_txn;
 PERFORM _bank_fin_guard(t.school_id,'financial_approve');
 RETURN (SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT s.id,s.full_name name FROM students s
 WHERE EXISTS(SELECT 1 FROM sf_obligations b WHERE b.student_id=s.id AND b.school_id=t.school_id AND b.status<>'void')
 AND (nullif(trim(_q),'') IS NULL OR s.full_name ILIKE '%'||left(_q,100)||'%') ORDER BY s.full_name,s.id LIMIT 50) x);
END $$;

CREATE FUNCTION public.bank_finance_prepare(_txn uuid,_students uuid[],_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_transactions; mid uuid; BEGIN
 SELECT * INTO t FROM bank_transactions WHERE id=_txn;
 PERFORM _bank_fin_guard(t.school_id,'financial_approve');
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||t.id,0));
 SELECT * INTO t FROM bank_transactions WHERE id=_txn FOR UPDATE;
 IF t.direction<>'in' OR t.status<>'confirmed' OR t.source<>'mock' OR NOT EXISTS(SELECT 1 FROM bank_accounts a JOIN banks b ON b.id=a.bank_id WHERE a.id=t.account_id AND a.is_synthetic AND b.code='MOCK')
 OR length(trim(coalesce(_reason,''))) NOT BETWEEN 5 AND 500 OR cardinality(_students) NOT BETWEEN 1 AND 50 OR _students IS NULL
 OR EXISTS(SELECT 1 FROM unnest(_students) s GROUP BY s HAVING count(*)>1) OR array_position(_students,NULL) IS NOT NULL
 THEN RAISE EXCEPTION 'Invalid explicit student selection'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(_students) st WHERE NOT EXISTS(SELECT 1 FROM students s JOIN sf_obligations b ON b.student_id=s.id
 WHERE s.id=st AND b.school_id=t.school_id AND b.status<>'void')) THEN RAISE EXCEPTION 'Student outside transaction school'; END IF;
 IF EXISTS(SELECT 1 FROM bank_transaction_matches WHERE transaction_id=t.id AND status NOT IN('rejected'))
 OR EXISTS(SELECT 1 FROM bank_receipt_groups WHERE transaction_id=t.id AND status NOT IN('reversed','cancelled'))
 OR EXISTS(SELECT 1 FROM bank_transactions WHERE reversal_of=t.id) THEN RAISE EXCEPTION 'Transaction already matched or funded'; END IF;
 PERFORM set_config('rikaz.bank_match_rpc','on',true);
 INSERT INTO bank_transaction_matches(transaction_id,kind,confidence,evidence,status,matched_amount,classification,reviewed_by,decided_at)
 VALUES(t.id,'manual',100,jsonb_build_object('origin','accountant','reason',trim(_reason)),'confirmed',t.amount,'strong',auth.uid(),now()) RETURNING id INTO mid;
 INSERT INTO bank_finance_selected_students(match_id,student_id) SELECT mid,st FROM unnest(_students) st;
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(t.org_id,t.school_id,'bank_transaction_matches',mid,'accountant_students_selected',jsonb_build_object('students',_students));
 RETURN mid;
END $$;

-- Keep the existing claim validation. Add a separate explicitly selected accountant origin.
DO $patch$ DECLARE source text; needle text; BEGIN
 SELECT pg_get_functiondef('public._bank_fin_revision(uuid)'::regprocedure) INTO source;
 needle:='OR b.student_id=(SELECT student_id FROM sf_collections WHERE id=m.collection_id)';
 IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected revision function'; END IF;
 EXECUTE replace(source,needle,needle||' OR b.student_id IN(SELECT student_id FROM bank_finance_selected_students WHERE match_id=m.id)');
 SELECT pg_get_functiondef('public.bank_finance_detail(uuid)'::regprocedure) INTO source;
 needle:='OR s.id=(SELECT student_id FROM sf_collections WHERE id=m.collection_id)';
 IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected detail function'; END IF;
 EXECUTE replace(source,needle,needle||' OR s.id IN(SELECT student_id FROM bank_finance_selected_students WHERE match_id=m.id)');
 SELECT pg_get_functiondef('public.bank_finance_approve(uuid,uuid,jsonb)'::regprocedure) INTO source;
 needle:='IF NOT EXISTS(SELECT 1 FROM bank_transfer_claim_students cs JOIN student_guardians sg ON sg.student_id=cs.student_id AND sg.guardian_id=m.guardian_id AND sg.verified AND sg.can_follow
    WHERE cs.claim_id=m.claim_id AND cs.student_id=stid) THEN RAISE EXCEPTION ''Student is not a verified claim child''; END IF;';
 IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected approval validation'; END IF;
 source:=replace(source,needle,'IF m.claim_id IS NULL THEN
 IF m.kind<>''manual'' OR m.evidence->>''origin'' IS DISTINCT FROM ''accountant'' OR NOT EXISTS(SELECT 1 FROM bank_finance_selected_students WHERE match_id=m.id AND student_id=stid) THEN RAISE EXCEPTION ''Student not explicitly selected''; END IF;
 ELSE '||needle||' END IF;');
 source:=replace(source,'c.payload->>''bank_claim_id''=m.claim_id::text','(c.payload->>''bank_claim_id''=m.claim_id::text OR (m.claim_id IS NULL AND c.payload->>''bank_transaction_id''=t.id::text))');
 source:=replace(source,'>=(SELECT amount FROM bank_transfer_claims WHERE id=m.claim_id)','>=coalesce((SELECT amount FROM bank_transfer_claims WHERE id=m.claim_id),m.matched_amount)');
 EXECUTE source;
 SELECT pg_get_functiondef('public.bank_operation_detail(uuid)'::regprocedure) INTO source;
 needle:='SELECT claim_id FROM bank_transaction_matches WHERE transaction_id=t.id';
 IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected operation detail'; END IF;
 EXECUTE replace(source,needle,needle||' UNION SELECT claim_id FROM bank_claim_collection_evidence WHERE transaction_id=t.id');
END $patch$;

CREATE FUNCTION public.bank_finance_late_claims(_txn uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_transactions; BEGIN
 SELECT * INTO t FROM bank_transactions WHERE id=_txn; PERFORM _bank_fin_guard(t.school_id,'financial_approve');
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'claim_no',c.claim_no,'amount',c.amount)),'[]') FROM bank_transfer_claims c
 WHERE c.account_id=t.account_id AND c.school_id=t.school_id AND c.org_id=t.org_id AND c.status NOT IN('rejected','cancelled')
 AND EXISTS(SELECT 1 FROM bank_transfer_claim_attachments a WHERE a.claim_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM bank_claim_collection_evidence WHERE claim_id=c.id));
END $$;

CREATE FUNCTION public.bank_claim_attach(_txn uuid,_claim uuid,_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_transactions; c bank_transfer_claims; old bank_financial_operations; payload jsonb; result jsonb; ids uuid[]; amount numeric;
BEGIN
 SELECT * INTO t FROM bank_transactions WHERE id=_txn; PERFORM _bank_fin_guard(t.school_id,'financial_approve');
 IF _key IS NULL THEN RAISE EXCEPTION 'Idempotency key required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||t.id,0));
 SELECT * INTO t FROM bank_transactions WHERE id=_txn FOR UPDATE;
 SELECT * INTO c FROM bank_transfer_claims WHERE id=_claim FOR UPDATE;
 IF c.id IS NULL OR c.org_id IS DISTINCT FROM t.org_id OR c.school_id IS DISTINCT FROM t.school_id OR c.account_id IS DISTINCT FROM t.account_id
 OR c.status IN('rejected','cancelled') OR (c.transaction_id IS NOT NULL AND c.transaction_id<>t.id) THEN RAISE EXCEPTION 'Claim outside funded transaction'; END IF;
 payload:=jsonb_build_object('claim',_claim);
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=t.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.kind<>'attach' OR old.transaction_id<>t.id OR old.payload<>payload THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 IF t.status<>'confirmed' OR t.direction<>'in' OR NOT EXISTS(SELECT 1 FROM bank_receipt_groups WHERE transaction_id=t.id AND status='approved')
 OR NOT EXISTS(SELECT 1 FROM bank_transfer_claim_attachments WHERE claim_id=c.id) THEN RAISE EXCEPTION 'Funded transaction and proof required'; END IF;
 IF EXISTS(SELECT 1 FROM bank_claim_collection_evidence WHERE claim_id=c.id) OR EXISTS(SELECT 1 FROM sf_collections existing WHERE existing.payload->>'bank_claim_id'=c.id::text) THEN RAISE EXCEPTION 'Claim already linked'; END IF;
 SELECT array_agg(co.id ORDER BY co.id),sum(co.amount) INTO ids,amount FROM bank_collection_links l JOIN sf_collections co ON co.id=l.collection_id
 WHERE l.transaction_id=t.id AND co.status<>'reversed' AND co.school_id=c.school_id AND co.payload->>'bank_claim_id' IS NULL
 AND EXISTS(SELECT 1 FROM bank_transfer_claim_students cs JOIN student_guardians sg ON sg.student_id=cs.student_id AND sg.guardian_id=c.guardian_id AND sg.verified AND sg.can_follow
 WHERE cs.claim_id=c.id AND cs.student_id=co.student_id);
 IF ids IS NULL OR amount IS DISTINCT FROM c.amount OR EXISTS(SELECT 1 FROM bank_transfer_claim_students cs WHERE cs.claim_id=c.id AND cs.amount IS DISTINCT FROM
 (SELECT sum(co.amount) FROM sf_collections co WHERE co.id=ANY(ids) AND co.student_id=cs.student_id))
 OR EXISTS(SELECT 1 FROM bank_claim_collection_evidence WHERE collection_id=ANY(ids)) THEN RAISE EXCEPTION 'Claim funding or entitlement mismatch'; END IF;
 INSERT INTO bank_claim_collection_evidence(claim_id,collection_id,transaction_id) SELECT c.id,id,t.id FROM unnest(ids) id;
 -- Evidence association only: no sf_* mutation, receipt rewriting, or second collection.
 result:=jsonb_build_object('claim_id',c.id,'transaction_id',t.id,'collections',ids,'amount',amount,'new_amount',0);
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(t.org_id,_key,t.id,'attach',payload,result);
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(t.org_id,t.school_id,'bank_transfer_claims',c.id,'late_proof_attached',result);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.bank_family_collection_summary(_claim uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c bank_transfer_claims; BEGIN
 SELECT cl.* INTO c FROM bank_transfer_claims cl JOIN guardians g ON g.id=cl.guardian_id AND g.user_id=auth.uid()
 JOIN schools s ON s.id=cl.school_id AND s.is_active JOIN organizations o ON o.id=cl.org_id AND o.is_active WHERE cl.id=_claim;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Family operation unavailable' USING ERRCODE='42501'; END IF;
 RETURN (WITH entitled AS (
 SELECT co.* FROM sf_collections co WHERE co.school_id=c.school_id AND
 (co.payload->>'bank_claim_id'=c.id::text OR EXISTS(SELECT 1 FROM bank_claim_collection_evidence e WHERE e.claim_id=c.id AND e.collection_id=co.id))
 AND EXISTS(SELECT 1 FROM bank_transfer_claim_students cs JOIN student_guardians sg ON sg.student_id=cs.student_id
 WHERE cs.claim_id=c.id AND cs.student_id=co.student_id AND sg.guardian_id=c.guardian_id AND sg.verified AND sg.can_follow))
 SELECT jsonb_build_object('status',CASE WHEN EXISTS(SELECT 1 FROM bank_claim_collection_evidence WHERE claim_id=c.id) THEN 'approved' ELSE c.financial_status END,'claim_no',c.claim_no,
 'groups',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT g.id,g.internal_ref ref,sum(co.amount) total,sum(co.amount) allocated,0 unallocated,g.status,g.approved_at
 FROM bank_receipt_groups g JOIN bank_collection_links l ON l.transaction_id=g.transaction_id JOIN entitled co ON co.id=l.collection_id
 GROUP BY g.id,g.internal_ref,g.status,g.approved_at) x),
 'receipts',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY co.created_at),'[]') FROM sf_receipts r JOIN entitled co ON co.id=r.collection_id)));
END $$;
REVOKE ALL ON FUNCTION public.bank_finance_candidates(uuid,text),public.bank_finance_prepare(uuid,uuid[],text),public.bank_finance_late_claims(uuid),public.bank_claim_attach(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bank_finance_candidates(uuid,text),public.bank_finance_prepare(uuid,uuid[],text),public.bank_finance_late_claims(uuid),public.bank_claim_attach(uuid,uuid,uuid) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.bank_finance_unmatched(uuid),public.bank_settlement_accounts(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bank_finance_unmatched(uuid),public.bank_settlement_accounts(uuid) TO authenticated,service_role;
COMMIT;