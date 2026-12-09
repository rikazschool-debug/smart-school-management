-- Isolated-only optimization: keep authoritative scoring and conflict classification unchanged.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
CREATE INDEX IF NOT EXISTS bank_p7_claim_candidate_ref ON public.bank_transfer_claims(school_id,account_id,public._bank_norm_ref(claimed_ref)) WHERE status IN('submitted','under_review','awaiting_txn','needs_info','matched');
CREATE INDEX IF NOT EXISTS bank_p7_claim_candidate_amount ON public.bank_transfer_claims(school_id,account_id,amount,transfer_date) WHERE status IN('submitted','under_review','awaiting_txn','needs_info','matched');
CREATE INDEX IF NOT EXISTS bank_p7_match_txn_status ON public.bank_transaction_matches(transaction_id,status,claim_id);
CREATE INDEX IF NOT EXISTS bank_p7_match_claim_status ON public.bank_transaction_matches(claim_id,status,transaction_id);
CREATE INDEX IF NOT EXISTS bank_p7_previous_candidates ON public.sf_collections(school_id,public._bank_norm_ref(ref),amount) WHERE status<>'reversed' AND method IN('bank','electronic');
CREATE FUNCTION public._bank_match_candidate(t public.bank_transactions,c public.bank_transfer_claims,s public.bank_match_settings) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT
  (_bank_norm_ref(c.claimed_ref) IS NOT NULL AND
   (_bank_norm_ref(c.claimed_ref) IN(_bank_norm_ref(t.bank_ref),_bank_norm_ref(t.bank_txn_id)) OR EXISTS
    (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(t.extra_refs)='array' THEN t.extra_refs ELSE '[]' END) x WHERE _bank_norm_ref(x)=_bank_norm_ref(c.claimed_ref))))
  OR (t.payer_account_hash IS NOT NULL AND (c.payer_account_hash=t.payer_account_hash OR EXISTS
   (SELECT 1 FROM bank_payer_accounts p WHERE p.guardian_id=c.guardian_id AND p.payer_account_hash=t.payer_account_hash AND p.status='verified')))
  OR (
   CASE WHEN c.amount=t.amount THEN s.w_amount ELSE 0 END +
   CASE WHEN abs(_bank_txn_date(t)-c.transfer_date)<=1 THEN s.w_date WHEN abs(_bank_txn_date(t)-c.transfer_date)<=s.date_window_days THEN s.w_date/2 ELSE 0 END +
   CASE WHEN _bank_norm_name(t.payer_name)=_bank_norm_name(c.payer_name)
    OR (length(_bank_norm_name(c.payer_name))>=6 AND position(_bank_norm_name(c.payer_name) in _bank_norm_name(t.payer_name))>0)
    OR (length(_bank_norm_name(t.payer_name))>=6 AND position(_bank_norm_name(t.payer_name) in _bank_norm_name(c.payer_name))>0) THEN s.w_name ELSE 0 END +
   CASE WHEN _bank_norm_name(c.sender_bank)=_bank_norm_name(t.raw->>'sender_bank') THEN s.w_bank ELSE 0 END >=s.weak_min
  ) $$;
REVOKE EXECUTE ON FUNCTION public._bank_match_candidate(public.bank_transactions,public.bank_transfer_claims,public.bank_match_settings) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_match_candidate(public.bank_transactions,public.bank_transfer_claims,public.bank_match_settings) TO service_role;
DO $patch$
DECLARE def text; old text := $old$and ((public._bank_norm_ref(c4.claimed_ref) is not null and public._bank_norm_ref(c4.claimed_ref) in (public._bank_norm_ref(t.bank_ref), public._bank_norm_ref(t.bank_txn_id)))
        or (t.payer_account_hash is not null and (c4.payer_account_hash=t.payer_account_hash or exists(select 1 from bank_payer_accounts pa where pa.guardian_id=c4.guardian_id and pa.payer_account_hash=t.payer_account_hash and pa.status='verified')))
        or (jsonb_typeof(t.extra_refs)='array' and jsonb_array_length(t.extra_refs)>0)
        or (c4.amount=t.amount and c4.payer_name is not null and t.payer_name is not null))$old$;
BEGIN
 SELECT pg_get_functiondef('public._bank_match_engine(uuid,uuid,jsonb,text,uuid)'::regprocedure) INTO def;
 IF position(old in def)=0 THEN RAISE EXCEPTION 'Candidate source changed; refusing unsafe patch'; END IF;
 EXECUTE replace(def,old,'and public._bank_match_candidate(t,c4,s)');
END $patch$;
COMMIT;