create or replace function public._wf_event_read_finish(_actor uuid,_org uuid,_connection uuid,_revision integer,_approval_id uuid,_resource text,_event_id text,_matched boolean) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; e wf_webhook_events; a jsonb; begin
 select * into c from wf_connections where id=_connection for update; a:=_wf_read_check(_actor,_connection,_revision,c.wafeq_organization_id,_resource,'manage');
 if a->>'id' is distinct from _approval_id::text or _approval_id is null then raise exception 'event_read_approval_changed'; end if;
 select * into e from wf_webhook_events where connection_id=_connection and event_id=_event_id for update;
 if e.id is null or e.organization_id is distinct from c.wafeq_organization_id then raise exception 'event_identity_changed'; end if;
 update wf_webhook_events set state=case when _matched then 'processed' else 'needs_review' end,attempts=attempts+1,processed_at=now(),last_error=case when _matched then null else 'current_document_differs' end where id=e.id;
 perform _wf_audit(_org,c.id,_actor,'webhook.current_read',null,jsonb_build_object('event_id',e.event_id,'matched',_matched,'no_balance_changes',true),null);
end$$;
create or replace function public._wf_fin_recovery_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if c.financial_posting_enabled is not true or c.status<>'connected' or c.environment<>'demo' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state<>'unknown' then raise exception 'recovery_not_claimable'; end if;
 update wf_operations set state='processing',fence=fence+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts,'recovery',true);
end$$;
revoke all on function public._wf_event_read_finish(uuid,uuid,uuid,integer,uuid,text,text,boolean),public._wf_fin_recovery_claim(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public._wf_event_read_finish(uuid,uuid,uuid,integer,uuid,text,text,boolean),public._wf_fin_recovery_claim(uuid,uuid,uuid,uuid) to service_role;