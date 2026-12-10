-- Development-only MOCK coverage. No bank adapter or user-entered balance is trusted.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Synthetic database required'; END IF; END $$;
CREATE TABLE private.bank_mock_statement_coverage(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES public.bank_accounts(id),
 period_start date NOT NULL,period_end date NOT NULL,currency text NOT NULL CHECK(currency='SAR'),
 opening_halalas bigint NOT NULL,closing_halalas bigint NOT NULL,
 source_id text NOT NULL,source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 balance_evidence text NOT NULL CHECK(balance_evidence='isolated_mock_fixture'),complete boolean NOT NULL,
 manifest jsonb NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),
 CHECK(period_start<=period_end),UNIQUE(account_id,source_id));
REVOKE ALL ON private.bank_mock_statement_coverage FROM public,anon,authenticated,service_role;
ALTER TABLE private.bank_mock_statement_coverage ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER bank_mock_coverage_sealed BEFORE UPDATE OR DELETE ON private.bank_mock_statement_coverage
 FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();

CREATE FUNCTION private.bank_statement_manifest(_account uuid,_from date,_to date) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'amount_halalas',(t.amount*100)::bigint,
 'direction',t.direction,'date',_bank_txn_date(t),'currency',t.currency,'source',t.source)
 ORDER BY t.id),'[]') FROM bank_transactions t WHERE t.account_id=_account AND _bank_txn_date(t) BETWEEN _from AND _to $$;

-- Only the local fixture operator can register independently known MOCK balances.
-- The application roles have no EXECUTE grant, and no HTTP endpoint calls this function.
CREATE FUNCTION private.bank_mock_statement_register(_account uuid,_from date,_to date,
 _opening bigint,_closing bigint,_source text,_complete boolean) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE manifest jsonb; sid uuid; BEGIN
 PERFORM _bank_fin_gate();
 IF NOT EXISTS(SELECT 1 FROM bank_accounts a JOIN banks b ON b.id=a.bank_id WHERE a.id=_account AND b.code='MOCK' AND a.is_active)
 OR _from IS NULL OR _to IS NULL OR _from>_to OR nullif(btrim(_source),'') IS NULL OR _opening IS NULL OR _closing IS NULL OR _complete IS NULL
 THEN RAISE EXCEPTION 'Invalid MOCK statement contract'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-coverage:'||_account,0));
 -- A late statement for the SAME exact period is a new immutable source version.
 -- Different overlapping periods remain invalid; no historical coverage row is changed.
 IF EXISTS(SELECT 1 FROM private.bank_mock_statement_coverage WHERE account_id=_account AND complete
 AND daterange(period_start,period_end,'[]') && daterange(_from,_to,'[]')
 AND (period_start,period_end) IS DISTINCT FROM (_from,_to)) THEN RAISE EXCEPTION 'Overlapping complete statement'; END IF;
 manifest:=private.bank_statement_manifest(_account,_from,_to);
 IF EXISTS(SELECT 1 FROM bank_transactions WHERE account_id=_account AND _bank_txn_date(bank_transactions) BETWEEN _from AND _to
 AND (source<>'mock' OR currency<>'SAR')) THEN RAISE EXCEPTION 'Non-MOCK source rejected'; END IF;
 INSERT INTO private.bank_mock_statement_coverage(account_id,period_start,period_end,currency,opening_halalas,closing_halalas,
 source_id,source_sha256,balance_evidence,complete,manifest)
 VALUES(_account,_from,_to,'SAR',_opening,_closing,_source,
 encode(extensions.digest(convert_to(jsonb_build_object('account',_account,'from',_from,'to',_to,'opening',_opening,'closing',_closing,
 'source',_source,'complete',_complete,'manifest',manifest)::text,'UTF8'),'sha256'),'hex'),'isolated_mock_fixture',_complete,manifest) RETURNING id INTO sid;
 RETURN sid;
END $$;
REVOKE EXECUTE ON FUNCTION private.bank_statement_manifest(uuid,date,date),private.bank_mock_statement_register(uuid,date,date,bigint,bigint,text,boolean)
 FROM public,anon,authenticated,service_role;

ALTER FUNCTION public.bank_settlement_preview(uuid,date,date) RENAME TO _bank_settlement_uncovered_preview;
REVOKE EXECUTE ON FUNCTION public._bank_settlement_uncovered_preview(uuid,date,date) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_settlement_uncovered_preview(uuid,date,date) TO service_role;
CREATE FUNCTION public.bank_settlement_preview(_account uuid,_from date,_to date) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb;c private.bank_mock_statement_coverage; signed_halalas bigint;valid boolean:=false; r bank_reconciliations;
BEGIN
 snapshot:=_bank_settlement_uncovered_preview(_account,_from,_to);
 SELECT * INTO c FROM private.bank_mock_statement_coverage WHERE account_id=_account AND period_start=_from AND period_end=_to
 ORDER BY complete DESC,received_at DESC,id LIMIT 1;
 SELECT coalesce(sum(CASE WHEN direction='in' THEN (amount*100)::bigint ELSE -(amount*100)::bigint END),0)
 INTO signed_halalas FROM bank_transactions WHERE account_id=_account AND _bank_txn_date(bank_transactions) BETWEEN _from AND _to;
 IF c.id IS NOT NULL THEN
  valid:=c.complete AND c.manifest=private.bank_statement_manifest(_account,_from,_to)
   AND c.closing_halalas=c.opening_halalas+signed_halalas;
  snapshot:=snapshot||jsonb_build_object('statement_id',c.id,'source_sha256',c.source_sha256,'currency',c.currency,
   'opening_balance',c.opening_halalas::numeric/100,'closing_balance',c.closing_halalas::numeric/100,
   'balance_source',c.balance_evidence,'source_id',c.source_id,'received_at',c.received_at,
   'coverage_status',CASE WHEN NOT c.complete THEN 'incomplete' WHEN c.manifest<>private.bank_statement_manifest(_account,_from,_to) THEN 'late_or_missing_movements'
    WHEN c.closing_halalas<>c.opening_halalas+signed_halalas THEN 'balance_difference' ELSE 'complete' END);
 ELSE snapshot:=snapshot||jsonb_build_object('coverage_status','missing'); END IF;
 SELECT * INTO r FROM bank_reconciliations WHERE account_id=_account AND day=_from;
 RETURN snapshot||jsonb_build_object('coverage_verified',valid,'can_approve',valid AND (snapshot->>'unresolved')::integer=0
 AND coalesce(r.status,'open')<>'approved' AND _bank_fin_ok((snapshot->>'school_id')::uuid,'settlement_approve'),
 'settlement',CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object('id',r.id,'status',r.status,'version',r.version,'period_end',r.period_end) END,
 'can_reopen',r.status='approved' AND _bank_fin_ok((snapshot->>'school_id')::uuid,'settlement_reopen'),
 'versions',(SELECT coalesce(jsonb_agg(jsonb_build_object('version',v.version,'action',v.action,'at',v.created_at,'reason',v.reason,
 'bank_in',v.snapshot->'bank_in','student_collected',v.snapshot->'student_collected','difference',v.snapshot->'difference',
 'opening_balance',v.snapshot->'opening_balance','closing_balance',v.snapshot->'closing_balance') ORDER BY v.version DESC),'[]')
 FROM bank_reconciliation_versions v WHERE v.reconciliation_id=r.id));
END $$;
REVOKE EXECUTE ON FUNCTION public.bank_settlement_preview(uuid,date,date) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.bank_settlement_preview(uuid,date,date) TO authenticated,service_role;
COMMIT;