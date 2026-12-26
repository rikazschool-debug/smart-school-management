-- Rehearsal only. Owner-controlled exception. No grant to client or change to row policy.
do $narrow$
begin
  if not exists (select 1 from pg_class c where c.oid='public.user_blocks'::regclass and c.relowner='supabase_admin'::regrole and c.relkind='r' and c.relrowsecurity) then
    raise exception 'unexpected_user_blocks_baseline';
  end if;
  if current_user <> 'supabase_admin' then raise exception 'owner_session_required'; end if;
  revoke truncate, references, trigger on table public.user_blocks from anon, authenticated restrict;
  if has_table_privilege('anon','public.user_blocks','TRUNCATE,REFERENCES,TRIGGER')
     or has_table_privilege('authenticated','public.user_blocks','TRUNCATE,REFERENCES,TRIGGER') then
    raise exception 'unexpected_inherited_grant';
  end if;
end $narrow$;
