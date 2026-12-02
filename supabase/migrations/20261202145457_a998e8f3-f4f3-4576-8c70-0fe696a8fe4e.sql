do $$ declare d text; begin
d := pg_get_functiondef('public.pc_request_save(uuid,uuid,jsonb,integer,uuid)'::regprocedure);
d := replace(d, '    if not (me = c.holder_id or _pc_ok(_org, me, ''create'', c.school_id, c.holder_id, null)) or perm_scope(_org, me, ''procurement'', ''create'') is null then',
 '    if k not in (''topup'',''adjust'',''transfer'') and (not (me = c.holder_id or _pc_ok(_org, me, ''create'', c.school_id, c.holder_id, null)) or perm_scope(_org, me, ''procurement'', ''create'') is null) then');
if position('k not in (''topup'',''adjust'',''transfer'') and' in d)=0 then raise exception 'no match'; end if;
execute d; end $$;