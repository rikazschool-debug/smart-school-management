do $migration$
declare d text;
begin
  d:=pg_get_functiondef('public.wf_setup_sources(uuid,uuid,text,uuid,uuid)'::regprocedure);
  d:=replace(d,'CREATE OR REPLACE FUNCTION public.wf_setup_sources(_org uuid,','CREATE OR REPLACE FUNCTION public._wf_setup_sources(_actor uuid,_org uuid,');
  d:=replace(d,'auth.uid()','_actor');
  execute d;
  d:=pg_get_functiondef('public.wf_mapping_state(uuid,uuid,text,text)'::regprocedure);
  d:=replace(d,'CREATE OR REPLACE FUNCTION public.wf_mapping_state(_org uuid,','CREATE OR REPLACE FUNCTION public._wf_mapping_state(_actor uuid,_org uuid,');
  d:=replace(d,'auth.uid()','_actor');
  execute d;
  d:=pg_get_functiondef('public.wf_school_link_cancel(uuid,uuid,text)'::regprocedure);
  d:=replace(d,'CREATE OR REPLACE FUNCTION public.wf_school_link_cancel(_org uuid,','CREATE OR REPLACE FUNCTION public._wf_school_link_cancel(_actor uuid,_org uuid,');
  d:=replace(d,'auth.uid()','_actor');
  execute d;

  d:=pg_get_functiondef('public.wf_mapping_save(uuid,uuid,jsonb)'::regprocedure);
  d:=replace(d,'public.wf_setup_sources(_org,','public._wf_setup_sources(auth.uid(),_org,');
  if position('public._wf_setup_sources(auth.uid(),_org,' in d)=0 then raise exception 'mapping catalog call preflight failed'; end if;
  execute d;
  d:=pg_get_functiondef('public.wf_readiness(uuid,uuid)'::regprocedure);
  d:=replace(d,'public.wf_setup_sources(_org,','public._wf_setup_sources(auth.uid(),_org,');
  if position('public._wf_setup_sources(auth.uid(),_org,' in d)=0 then raise exception 'readiness catalog call preflight failed'; end if;
  execute d;
end $migration$;

drop function public.wf_setup_sources(uuid,uuid,text,uuid,uuid);
drop function public.wf_mapping_state(uuid,uuid,text,text);
drop function public.wf_school_link_cancel(uuid,uuid,text);
revoke all on function public._wf_setup_sources(uuid,uuid,uuid,text,uuid,uuid),public._wf_mapping_state(uuid,uuid,uuid,text,text),public._wf_school_link_cancel(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public._wf_setup_sources(uuid,uuid,uuid,text,uuid,uuid),public._wf_mapping_state(uuid,uuid,uuid,text,text),public._wf_school_link_cancel(uuid,uuid,uuid,text) to service_role;
