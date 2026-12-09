create or replace function public._bank_step_ok(_kind text,_from text,_to text) returns boolean language sql stable security invoker set search_path=public as $$
  select case when _kind='claim' then _from is not distinct from _to or (_from,_to) in (
    ('submitted','under_review'),('submitted','cancelled'),('submitted','rejected'),
    ('under_review','awaiting_txn'),('under_review','needs_info'),('under_review','rejected'),('under_review','cancelled'),
    ('awaiting_txn','under_review'),('awaiting_txn','needs_info'),('awaiting_txn','rejected'),('awaiting_txn','cancelled'),
    ('needs_info','under_review'),('needs_info','rejected'),('needs_info','cancelled'))
    else public._bank_step_ok_pre05(_kind,_from,_to) end
$$;
revoke all on function public._bank_step_ok(text,text,text) from public,anon; grant execute on function public._bank_step_ok(text,text,text) to authenticated,service_role;
create index bank_claim_drafts_claim_idx on public.bank_claim_drafts(claim_id);
create index bank_claim_allocations_obligation_idx on public.bank_transfer_claim_allocations(obligation_id);
create index bank_claim_allocations_student_idx on public.bank_transfer_claim_allocations(student_id);
create index bank_claim_allocations_year_idx on public.bank_transfer_claim_allocations(year_id);
create index bank_claims_related_idx on public.bank_transfer_claims(related_claim_id);
create index bank_claims_remainder_student_idx on public.bank_transfer_claims(remainder_student_id);