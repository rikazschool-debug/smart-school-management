do $$declare d text; begin
 d:=pg_get_functiondef('public.wf_read_approve(uuid,uuid,integer,text,text[],timestamptz,text)'::regprocedure); d:=replace(d,'public.wf_read_approve(_org uuid','public._wf_read_approve(_actor uuid, _org uuid'); d:=replace(d,'auth.uid()','_actor'); execute d;
 d:=pg_get_functiondef('public.wf_read_revoke(uuid,uuid)'::regprocedure); d:=replace(d,'public.wf_read_revoke(_org uuid','public._wf_read_revoke(_actor uuid, _org uuid'); d:=replace(d,'auth.uid()','_actor'); execute d;
 d:=pg_get_functiondef('public.wf_connection_security(uuid,uuid)'::regprocedure); d:=replace(d,'public.wf_connection_security(_org uuid','public._wf_connection_security(_actor uuid, _org uuid'); d:=replace(d,'auth.uid()','_actor'); execute d;
end$$;
drop function public.wf_read_approve(uuid,uuid,integer,text,text[],timestamptz,text),public.wf_read_revoke(uuid,uuid),public.wf_connection_security(uuid,uuid);
revoke all on function public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text),public._wf_read_revoke(uuid,uuid,uuid),public._wf_connection_security(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text),public._wf_read_revoke(uuid,uuid,uuid),public._wf_connection_security(uuid,uuid,uuid) to service_role;