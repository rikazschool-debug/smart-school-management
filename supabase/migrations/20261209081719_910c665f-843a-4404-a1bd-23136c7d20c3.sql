revoke execute on function public._bank_iban_school_guard() from public, anon, authenticated;
create index bank_iban_conflicts_org_idx on public.bank_iban_conflicts(org_id);
create index bank_iban_conflicts_account_idx on public.bank_iban_conflicts(conflicting_account);