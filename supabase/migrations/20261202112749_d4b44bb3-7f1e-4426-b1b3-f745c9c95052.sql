drop function public._pc_bal(uuid);
create or replace function public._pc_bal_sum(_custody uuid) returns numeric
language sql stable security definer set search_path = public as $$ select coalesce(sum(amount),0) from pc_moves where custody_id=_custody $$;
revoke all on function public._pc_bal_sum(uuid) from public, anon, authenticated;
grant execute on function public._pc_bal_sum(uuid) to service_role;
do $$ declare f text; begin
  foreach f in array array['public.pc_custody_topup(uuid,numeric,text,uuid)','public.pc_custody_history(uuid)'] loop
    execute replace(pg_get_functiondef(f::regprocedure), '_pc_bal(_id)', '_pc_bal_sum(_id)');
  end loop;
end $$;