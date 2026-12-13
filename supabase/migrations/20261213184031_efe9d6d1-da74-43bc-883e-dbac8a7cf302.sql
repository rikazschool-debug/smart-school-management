create or replace function public._wf_source_projection(_actor uuid,_org uuid,_connection uuid,_type text,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare src jsonb; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage'); src:=_wf_source(_org,_type,_id);
 if src is null or not _wf_school_allowed(_org,_actor,(src->>'school_id')::uuid,'view') then raise exception 'source_outside_scope'; end if;
 return jsonb_build_object('source',src,'mapping_snapshot',_wf_snapshot(_connection,src),'source_hash',encode(extensions.digest(src::text,'sha256'),'hex'),'real_posting_enabled',false);
end$$;
revoke all on function public._wf_source_projection(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public._wf_source_projection(uuid,uuid,uuid,text,uuid) to service_role;