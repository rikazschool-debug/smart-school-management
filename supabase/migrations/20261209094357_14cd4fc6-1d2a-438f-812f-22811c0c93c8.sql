create index if not exists bank_claims_account_normref_idx on public.bank_transfer_claims(account_id,public._bank_norm_ref(claimed_ref));
create index if not exists bank_matches_txn_status_idx on public.bank_transaction_matches(transaction_id,status) include (claim_id,collection_id,matched_amount,confidence,classification,kind);
create index if not exists bank_matches_claim_status_idx on public.bank_transaction_matches(claim_id,status) include (transaction_id,matched_amount,confidence);
create index if not exists bank_matches_collection_status_idx on public.bank_transaction_matches(collection_id,status) include (transaction_id);
analyze public.bank_transfer_claims;
analyze public.bank_transaction_matches;