do $$declare d text; old text; replacement text; begin
 d:=pg_get_functiondef('public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb)'::regprocedure);
 old:=$q$src:=_wf_source(_org,_type,_id);$q$;
 replacement:=$q$src:=_wf_source(_org,_type,_id);
 if _type='pc_expenses' and coalesce(_request->>'_document_kind',split_part(_operation,'.',1)) in ('bill','expense') then
  perform pg_advisory_xact_lock(hashtextextended('wf-economic:'||_org||':'||_type||':'||_id,0));
  if exists(select 1 from wf_operations x join wf_connections c on c.id=x.connection_id where c.org_id=_org and x.source_type=_type and x.source_id=_id::text and coalesce(x.request_payload->>'_document_kind',split_part(x.operation,'.',1)) in ('bill','expense') and coalesce(x.request_payload->>'_document_kind',split_part(x.operation,'.',1))<>coalesce(_request->>'_document_kind',split_part(_operation,'.',1))) then raise exception 'economic_fact_representation_locked'; end if;
 end if;$q$;
 if position(old in d)=0 then raise exception 'stage_patch_target_missing'; end if;
 execute replace(d,old,replacement);
end$$;