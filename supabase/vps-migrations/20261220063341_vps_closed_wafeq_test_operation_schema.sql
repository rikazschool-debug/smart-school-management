DO $$ BEGIN IF current_database()<>'postgres' OR to_regprocedure('public._bank_fin_gate()') IS NULL OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready) OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled) THEN RAISE EXCEPTION 'Closed bank schema installation required'; END IF; END $$;
CREATE FUNCTION public._wf_test_operation_allowed(_actor uuid,_org uuid,_connection uuid,_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT _actor IS NOT NULL AND current_database()='postgres'
 AND EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd')
 AND public._wf_owner(_org,_actor)
 AND EXISTS(
  SELECT 1 FROM public.wf_connections c
  JOIN public.wf_operations w ON w.connection_id=c.id AND w.id=_id
  JOIN public.schools s ON s.id=w.school_id AND s.org_id=_org AND s.is_active
  JOIN public.organizations o ON o.id=_org AND o.is_active
  JOIN private.bank_finance_test_scopes x ON x.org_id=_org AND x.school_id=s.id AND x.enabled AND x.owner_authorized AND x.execution_enabled
  JOIN public.bank_accounts a ON a.id=x.account_id AND a.org_id=_org AND a.school_id=s.id AND a.is_active AND a.is_synthetic
  JOIN public.banks b ON b.id=a.bank_id AND b.code='MOCK'
  WHERE c.id=_connection AND c.org_id=_org AND c.name='اختبار' AND c.environment='demo' AND c.status='connected' AND c.financial_posting_enabled IS NOT TRUE AND c.wafeq_organization_id IS NOT NULL
  AND public.section_enabled(_org,'wafeq') AND public.section_enabled(_org,'finance')
  AND ((w.source_type='sf_obligations' AND w.operation='invoice.create' AND EXISTS(SELECT 1 FROM public.sf_obligations src JOIN public.students st ON st.id=src.student_id AND st.is_synthetic WHERE src.id::text=w.source_id AND src.school_id=s.id))
    OR (w.source_type='sf_collections' AND w.operation='payment.create' AND EXISTS(SELECT 1 FROM public.sf_collections src JOIN public.students st ON st.id=src.student_id AND st.is_synthetic WHERE src.id::text=w.source_id AND src.school_id=s.id)))
 )
$$;
REVOKE ALL ON FUNCTION public._wf_test_operation_allowed(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_test_operation_allowed(uuid,uuid,uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public._wf_fin_claim(_actor uuid, _org uuid, _connection uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; src jsonb; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if exists(select 1 from wf_operations x where x.id=_id and x.connection_id=_connection and x.last_error='dead_letter') then raise exception 'operation_terminal_failure'; end if;
 if (c.financial_posting_enabled is not true and not _wf_test_operation_allowed(_actor,_org,_connection,_id)) or c.environment<>'demo' or c.status<>'connected' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.last_error='dead_letter' or o.attempts>=5 or o.id is null or o.state not in ('pending','failed') or o.wafeq_id is not null or (o.next_retry_at is not null and o.next_retry_at>now()) then raise exception 'operation_not_claimable'; end if;
 src:=_wf_source(_org,o.source_type,o.source_id::uuid);
 if o.source_hash is distinct from encode(extensions.digest(src::text,'sha256'),'hex') or o.mapping_snapshot is distinct from _wf_snapshot(_connection,src) then raise exception 'source_or_mapping_changed'; end if;
 if jsonb_array_length(coalesce(o.request_payload->'_simulation_blockers','["unverified"]'::jsonb))<>0 then raise exception 'policy_or_dependency_missing'; end if;
 if exists(select 1 from unnest(o.dependency_ids) d where not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.state='succeeded' and x.wafeq_id is not null)) then raise exception 'dependencies_incomplete'; end if;
 update wf_operations set state='processing',fence=fence+1,attempts=attempts+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 perform _wf_audit(_org,c.id,_actor,'worker.claim',null,jsonb_build_object('operation_id',o.id,'fence',o.fence,'revision',c.revision,'scoped_test',not c.financial_posting_enabled),null);
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts);
end$function$;
CREATE OR REPLACE FUNCTION public._wf_fin_recovery_claim(_actor uuid, _org uuid, _connection uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if (c.financial_posting_enabled is not true and not _wf_test_operation_allowed(_actor,_org,_connection,_id)) or c.status<>'connected' or c.environment<>'demo' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state<>'unknown' then raise exception 'recovery_not_claimable'; end if;
 update wf_operations set state='processing',fence=fence+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts,'recovery',true);
end$function$;
CREATE OR REPLACE FUNCTION public._wf_fin_finish(_actor uuid, _org uuid, _connection uuid, _id uuid, _revision integer, _fence bigint, _outcome text, _document text, _retry_seconds integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.fence is distinct from _fence or o.state<>'processing' or o.lease_owner is distinct from _actor::text or o.lease_until<clock_timestamp() then raise exception 'worker_fence_changed'; end if;
 if c.revision is distinct from _revision or c.status<>'connected' or (c.financial_posting_enabled is not true and not _wf_test_operation_allowed(_actor,_org,_connection,_id)) then _outcome:='unknown'; end if;
 if _outcome not in ('succeeded','retry','unknown','needs_review','dead_letter') or (_outcome='succeeded' and nullif(_document,'') is null) then raise exception 'invalid_worker_outcome'; end if;
 update wf_operations set state=case when _outcome in ('retry','dead_letter') then 'failed' else _outcome end,wafeq_id=case when _outcome='succeeded' then _document else wafeq_id end,next_retry_at=case when _outcome='retry' and attempts<5 then now()+make_interval(secs=>greatest(1,_retry_seconds)) end,last_error=case when _outcome<>'succeeded' then _outcome end,lease_owner=null,lease_until=null,updated_at=now() where id=o.id;
 perform _wf_audit(_org,c.id,_actor,'worker.'||_outcome,null,jsonb_build_object('operation_id',o.id,'fence',_fence,'document',case when _outcome='succeeded' then _document end,'scoped_test',not c.financial_posting_enabled),null);
end$function$;
NOTIFY pgrst,'reload schema';