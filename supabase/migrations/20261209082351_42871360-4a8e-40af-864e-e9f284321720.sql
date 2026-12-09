create or replace function public._bank_iban_school_guard() returns trigger language plpgsql security definer set search_path=public as $$ begin
  if new.is_active and not new.is_synthetic then
    perform pg_advisory_xact_lock(hashtextextended('bank-iban:'||new.org_id::text||':'||public._bank_iban_norm(new.iban),0));
    if exists(select 1 from bank_accounts a where a.id<>new.id and a.org_id=new.org_id and a.school_id<>new.school_id and a.is_active and not a.is_synthetic and public._bank_iban_norm(a.iban)=public._bank_iban_norm(new.iban)) then
      raise exception 'bank: iban already approved for another school' using errcode='23505';
    end if;
  end if; return new; end $$;
revoke execute on function public._bank_iban_school_guard() from public, anon, authenticated;