ALTER FUNCTION public.wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz) RENAME TO _wf_operations_search;
REVOKE ALL ON FUNCTION public._wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public.wf_checked_call(_org uuid,_connection uuid,_call text,_args jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
declare result jsonb; code text; begin
 if auth.uid() is null then return jsonb_build_object('ok',false); end if;
 if _call not in ('wf_preview_source','wf_operations_list','wf_operations_search','wf_sim_recover','wf_operation_review','wf_reconcile_cached') then return jsonb_build_object('ok',false); end if;
 begin
 case _call
 when 'wf_preview_source' then result:=wf_preview_source(_org,_connection,_args->>'_type',(_args->>'_id')::uuid);
 when 'wf_operations_list' then result:=wf_operations_list(_org,_connection,(_args->>'_school')::uuid,(_args->>'_from')::date,(_args->>'_to')::date,_args->>'_operation',coalesce((_args->>'_offset')::int,0));
 when 'wf_operations_search' then result:=_wf_operations_search(_org,_connection,(_args->>'_school')::uuid,(_args->>'_from')::date,(_args->>'_to')::date,_args->>'_operation',coalesce((_args->>'_offset')::int,0),nullif(_args->>'_q',''),nullif(_args->>'_state',''),(_args->>'_until')::timestamptz);
 when 'wf_sim_recover' then result:=to_jsonb(wf_sim_recover(_org,_connection));
 when 'wf_operation_review' then perform wf_operation_review(_org,_connection,(_args->>'_id')::uuid,_args->>'_reason'); result:='null'::jsonb;
 when 'wf_reconcile_cached' then result:=to_jsonb(wf_reconcile_cached(_org,_connection));
 end case;
 return jsonb_build_object('ok',true,'data',result);
 exception when others then get stacked diagnostics code=returned_sqlstate; end;
 if exists(select 1 from wf_connections where id=_connection and org_id=_org) then
 perform _wf_audit(_org,_connection,auth.uid(),'request.denied',null,jsonb_build_object('call',_call,'code',code),null);
 end if;
 return jsonb_build_object('ok',false);
end$function$;
CREATE FUNCTION public.wf_operations_search(_org uuid,_connection uuid,_school uuid default null,_from date default null,_to date default null,_operation text default null,_offset integer default 0,_q text default null,_state text default null,_until timestamptz default null) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $function$
declare response jsonb; begin
 response:=wf_checked_call(_org,_connection,'wf_operations_search',jsonb_build_object('_school',_school,'_from',_from,'_to',_to,'_operation',_operation,'_offset',_offset,'_q',_q,'_state',_state,'_until',_until));
 if response->>'ok' is distinct from 'true' then raise exception 'غير مصرح بالإجراء أو غير متاح' using errcode='42501'; end if;
 return response->'data';
end$function$;
REVOKE ALL ON FUNCTION public.wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';