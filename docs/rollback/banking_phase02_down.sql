-- Rollback for Banking Phase 02 foundation. Touches only bank_* objects; existing finance tables are untouched.
drop function if exists public.bank_account_save(jsonb), public.bank_accounts_list(uuid), public._bank_txn_ingest(uuid,jsonb);
drop table if exists public.bank_reconciliation_items, public.bank_reconciliations, public.verified_payer_accounts, public.bank_collection_links,
  public.bank_receipt_allocations, public.bank_receipt_groups, public.bank_transaction_matches, public.bank_transfer_claim_students, public.bank_transfer_claims,
  public.bank_transaction_sources, public.bank_transactions, public.bank_import_batches, public.bank_connection_accounts, public.bank_connections,
  public.bank_accounts, public.banks, public.bank_events cascade;
drop function if exists public._bank_scope_trg(), public._bank_claim_scope_trg(), public._bank_claim_student_trg(), public._bank_txn_guard_trg(), public._bank_status_trg(),
  public._bank_alloc_trg(), public._bank_link_trg(), public._bank_audit_trg(), public._bank_nodelete_trg(), public._bank_events_ro_trg(),
  public._bank_step_ok(text,text,text), public._bank_mask(text), public._bank_iban_ok(text);
