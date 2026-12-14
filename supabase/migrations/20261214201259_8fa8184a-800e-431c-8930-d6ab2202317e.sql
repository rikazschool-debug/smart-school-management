DO $patch$
DECLARE d text; old text;
BEGIN
 d:=pg_get_functiondef('public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb)'::regprocedure);
 old:='if old.id is not null then if old.source_hash is distinct from _source_hash then'; if strpos(d,old)=0 then raise exception 'stage changed'; end if;
 execute replace(d,old,$part$if old.id is not null then
 if old.fence=0 and old.attempts=0 and old.simulation_state='ready' and old.state='blocked' and _type in ('sf_collections','sf_obligations')
 and src->>'school_id'='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' and coalesce((src->>'synthetic')::boolean,false)
 and exists(select 1 from wf_connections c where c.id=_connection and c.name='اختبار' and c.environment='demo' and not c.financial_posting_enabled)
 and (old.source_hash is distinct from _source_hash or old.request_payload is distinct from _request or old.mapping_snapshot is distinct from _mapping) then
 update wf_operations set source_snapshot=src,source_hash=_source_hash,request_payload=_request,request_hash=encode(extensions.digest(_request::text,'sha256'),'hex'),mapping_snapshot=_mapping,updated_at=now() where id=old.id;
 perform _wf_audit(_org,_connection,_actor,'preview.refreshed',null,jsonb_build_object('operation_id',old.id,'never_executed',true,'synthetic_only',true),null);return old.id;
 end if;
 if old.source_hash is distinct from _source_hash then$part$);
END $patch$;