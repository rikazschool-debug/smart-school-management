create or replace function public.bank_import_begin(_account uuid,_p jsonb,_token text) returns jsonb language plpgsql security definer set search_path=public as $$
declare s uuid; o uuid; v jsonb; v_id uuid; begin
  select school_id,org_id into s,o from bank_accounts where id=_account; perform public._bank_recon_guard(s,'import'); v:=public._bank_import_check(_account,_p,_token);
  if _p->>'source'='mock' then raise exception 'bank: simulator is preview-only' using errcode='42501'; end if;
  if exists(select 1 from bank_import_batches where account_id=_account and file_sha256=_p->>'file_sha256') then raise exception 'bank: file already imported' using errcode='23505'; end if;
  perform set_config('rikaz.bank_action','import_begin',true);
  insert into bank_import_batches(account_id,source,file_name,file_sha256,imported_by,status,template_id,sheet_name,mapping,date_format,encoding)
  values(_account,_p->>'source',left(coalesce(_p->>'file_name','statement'),255),_p->>'file_sha256',auth.uid(),'processing',nullif(_p->>'template_id','')::uuid,nullif(_p->>'sheet_name',''),coalesce(_p->'mapping','{}'),nullif(_p->>'date_format',''),nullif(_p->>'encoding','')) returning id into v_id;
  return jsonb_build_object('id',v_id,'org_id',o,'school_id',s);
end $$;

create or replace function public.bank_import_template_save(_account uuid,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare s uuid; o uuid; b uuid; v_id uuid; ver int; scope text:=coalesce(_p->>'scope','org'); begin
  select school_id,org_id,bank_id into s,o,b from bank_accounts where id=_account; perform public._bank_recon_guard(s,'import');
  if length(trim(coalesce(_p->>'name','')))<2 or coalesce(_p->'mapping','{}')='{}' then raise exception 'bank: template name and mapping required' using errcode='22023'; end if;
  if scope='global' then if not public.is_platform_admin() then raise exception 'not allowed' using errcode='42501'; end if; o:=null; elsif scope<>'org' then raise exception 'bank: invalid template scope'; end if;
  select coalesce(max(version),0)+1 into ver from bank_import_templates where bank_id=b and org_id is not distinct from o and name=trim(_p->>'name');
  insert into bank_import_templates(org_id,bank_id,name,version,file_kind,header_row,data_start_row,mapping,date_format,amount_format,direction_mode,encoding,is_active,created_by)
  values(o,b,trim(_p->>'name'),ver,_p->>'file_kind',coalesce((_p->>'header_row')::int,1),coalesce((_p->>'data_start_row')::int,2),_p->'mapping',coalesce(_p->>'date_format','YMD'),
    coalesce(_p->>'amount_format','auto'),coalesce(_p->>'direction_mode','column'),coalesce(_p->>'encoding','utf-8'),coalesce((_p->>'active')::boolean,true),auth.uid()) returning id into v_id;
  perform set_config('rikaz.bank_action','template_save',true); update bank_import_templates set updated_at=now() where id=v_id; return v_id;
end $$;

create or replace function public._bank_simulator_run(_account uuid,_p jsonb,_actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a record; v jsonb; v_id uuid; begin
  select * into a from bank_accounts where id=_account and is_active; if a.id is null or _actor is null then raise exception 'bank: simulator account unavailable' using errcode='42501'; end if;
  v:=public._bank_import_validate(_account,(_p||'{"source":"mock"}')); insert into bank_simulator_runs(account_id,actor,scenarios,result) values(_account,_actor,coalesce(_p->'scenarios','[]'),v) returning id into v_id;
  return v||jsonb_build_object('run_id',v_id,'dry_run',true,'source','mock');
end $$;