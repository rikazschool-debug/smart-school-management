-- Forward-only phase03 completion; existing tables and posting prohibition retained.
create or replace function public._wf_sim_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare o wf_operations; c wf_connections; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage'); select * into c from wf_connections where id=_connection;
 if c.environment not in ('demo','test') or c.status='disabled' then raise exception 'المحاكاة غير متاحة'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.simulation_state not in ('ready','retry') or (o.next_retry_at is not null and o.next_retry_at>now()) or o.wafeq_id is not null then raise exception 'لا إعادة إرسال للنتيجة الحالية'; end if;
 if o.source_hash is distinct from encode(extensions.digest(_wf_source(_org,o.source_type,o.source_id::uuid)::text,'sha256'),'hex') then raise exception 'تغير المصدر؛ لا تنفذ النسخة القديمة'; end if;
 if exists(select 1 from unnest(o.dependency_ids) d where not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.simulation_state='succeeded')) then raise exception 'الاعتماديات غير مكتملة'; end if;
 update wf_operations set simulation_state='processing',fence=fence+1,attempts=attempts+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'fence',o.fence,'request',o.request_payload,'source',o.source_snapshot,'simulation_only',true,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization_id',coalesce(c.wafeq_organization_id,'synthetic:'||c.id::text),'attempts',o.attempts);
end$$;
-- Fixed public facade: the failed work is a subtransaction; the refusal audit survives it.
create or replace function public.wf_checked_call(_org uuid,_connection uuid,_call text,_args jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public as $$declare result jsonb; code text; begin
 if auth.uid() is null then return jsonb_build_object('ok',false); end if;
 if _call not in ('wf_preview_source','wf_operations_list','wf_sim_recover','wf_operation_review','wf_reconcile_cached') then return jsonb_build_object('ok',false); end if;
 begin
  case _call
  when 'wf_preview_source' then result:=wf_preview_source(_org,_connection,_args->>'_type',(_args->>'_id')::uuid);
  when 'wf_operations_list' then result:=wf_operations_list(_org,_connection,(_args->>'_school')::uuid,(_args->>'_from')::date,(_args->>'_to')::date,_args->>'_operation',coalesce((_args->>'_offset')::int,0));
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
end$$;
revoke all on function public.wf_checked_call(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.wf_checked_call(uuid,uuid,text,jsonb) to authenticated,service_role;
-- Signed stored events only: event body never mutates financial sources.
create or replace function public._wf_event_review(_connection uuid,_event_id text) returns jsonb language plpgsql security definer set search_path=public as $$declare e wf_webhook_events; c wf_connections; o wf_operations; r wf_reference; doc text; resource_key text; result_state text; begin
 select * into c from wf_connections where id=_connection and status<>'disabled';
 select * into e from wf_webhook_events where connection_id=_connection and event_id=_event_id for update;
 if c.id is null or e.id is null or e.organization_id is distinct from c.wafeq_organization_id then raise exception 'حدث خارج الاتصال'; end if;
 if e.state<>'received' then return jsonb_build_object('duplicate',true,'state',e.state); end if;
 doc:=e.payload->'payload'->>'id';
 resource_key:=case split_part(e.event_type,'.',1) when 'invoice' then 'invoices' when 'simplified_invoice' then 'simplified_invoices' when 'payment' then 'payments' when 'credit_note' then 'credit_notes' when 'debit_note' then 'debit_notes' when 'bill' then 'bills' when 'expense' then 'expenses' when 'purchase_order' then 'purchase_orders' when 'manual_journal' then 'manual_journals' when 'contact' then 'customers' when 'item' then 'items' end;
 result_state:='needs_review';
 if e.event_type='webhook.test' then result_state:='ignored';
 elsif resource_key is not null and doc is not null then
  select * into r from wf_reference where connection_id=_connection and resource=resource_key and external_id=doc;
  select * into o from wf_operations where connection_id=_connection and wafeq_id=doc order by created_at desc limit 1;
  if r.id is not null and o.id is not null then
   -- Cached information alone does not prove current external state; record a finding, not confirmation.
   insert into wf_findings(connection_id,school_id,kind,source_id,wafeq_id,difference) values(_connection,o.school_id,'needs_review',o.id::text,doc,jsonb_build_object('signed_event',true,'current_document_required',true,'no_balance_changes',true)) on conflict do nothing;
  end if;
 end if;
 update wf_webhook_events set state=result_state,attempts=attempts+1,processed_at=now(),last_error=case when result_state='needs_review' then 'current_document_verification_required' end where id=e.id;
 perform _wf_audit(c.org_id,c.id,null,'webhook.'||result_state,null,jsonb_build_object('event_id',e.event_id,'no_balance_changes',true),null);
 return jsonb_build_object('state',result_state,'no_balance_changes',true);
end$$;
revoke all on function public._wf_event_review(uuid,text) from public,anon,authenticated;
grant execute on function public._wf_event_review(uuid,text) to service_role;
-- Synthetic recovery resolves an unknown operation under its existing fence only.
create or replace function public._wf_sim_resolve(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_document jsonb) returns boolean language plpgsql security definer set search_path=public as $$declare o wf_operations; c wf_connections; expected jsonb; actual jsonb; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into c from wf_connections where id=_connection;
 if c.environment not in('demo','test') or c.status='disabled' then raise exception 'المحاكاة غير متاحة'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.fence<>_fence or o.simulation_state<>'unknown' then raise exception 'تغيرت العملية'; end if;
 select coalesce(jsonb_object_agg(key,value),'{}') into expected from jsonb_each(o.request_payload) where left(key,1)<>'_';
 select coalesce(jsonb_object_agg(key,_document->key),'{}') into actual from jsonb_each(expected);
 if coalesce(_document->>'id','') not like 'synthetic-%' or _document->>'organization_id' is distinct from coalesce(c.wafeq_organization_id,'synthetic:'||c.id::text) or _document->>'_kind' is distinct from coalesce(o.request_payload->>'_document_kind',split_part(o.operation,'.',1)) or expected<>actual then
  update wf_operations set simulation_state='needs_review',simulation_result=jsonb_build_object('synthetic',true,'recovery_proven',false),updated_at=now() where id=o.id;
  perform _wf_audit(_org,_connection,_actor,'recovery.needs_review',null,jsonb_build_object('operation_id',o.id),null);return false;
 end if;
 update wf_operations set simulation_state='succeeded',simulation_result=jsonb_build_object('synthetic',true,'recovery_proven',true,'document_id',_document->>'id','provider_acceptance',false),updated_at=now() where id=o.id;
 perform _wf_audit(_org,_connection,_actor,'recovery.synthetic_link',null,jsonb_build_object('operation_id',o.id,'no_balance_changes',true),null);return true;
end$$;
revoke all on function public._wf_sim_resolve(uuid,uuid,uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public._wf_sim_resolve(uuid,uuid,uuid,uuid,bigint,jsonb) to service_role;
