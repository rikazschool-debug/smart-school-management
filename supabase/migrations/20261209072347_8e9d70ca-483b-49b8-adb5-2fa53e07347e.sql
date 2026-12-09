create or replace function public.bank_claim_finish_debug(_draft uuid,_paths jsonb) returns jsonb language plpgsql security definer set search_path=public as $$ declare ctx text; begin
  return public.bank_claim_finish(_draft,_paths);
exception when others then get stacked diagnostics ctx=PG_EXCEPTION_CONTEXT; raise exception 'bank finish: % | %',SQLERRM,ctx;
end $$;
revoke all on function public.bank_claim_finish_debug(uuid,jsonb) from public,anon; grant execute on function public.bank_claim_finish_debug(uuid,jsonb) to authenticated,service_role;