do $mig$
declare def text;
  old constant text := $$or (_from in ('previous_payment','not_student','special') and _to in ('unmatched','possible','review','conflict'))$$;
  new constant text := $$or (_from in ('previous_payment','not_student','special') and _to in ('unmatched','possible','review','conflict','special'))$$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='_bank_step_ok' and p.pronamespace='public'::regnamespace;
  if position(old in def)=0 then raise exception 'migration guard: previous-payment reversal transition not found'; end if;
  execute replace(def,old,new);
end $mig$;
revoke all on function public._bank_step_ok(text,text,text) from public,anon;
grant execute on function public._bank_step_ok(text,text,text) to authenticated,service_role;