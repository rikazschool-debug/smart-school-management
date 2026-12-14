alter table public.wf_connections
  add column archived_at timestamptz,
  add column archive_reason text;
alter table public.wf_connections drop constraint wf_connections_status_check;
alter table public.wf_connections add constraint wf_connections_status_check
  check(status in ('disconnected','pending','connected','invalid','insufficient','disabled','archived'));
alter table public.wf_connections add constraint wf_connections_archive_consistency
  check((status='archived' and archived_at is not null) or (status<>'archived' and archived_at is null));

-- Audit is immutable history, not an operational dependency. Retain its connection UUID
-- after an unused connection is permanently deleted; all other references still block deletion.
alter table public.wf_audit drop constraint wf_audit_connection_id_fkey;

create or replace function public._wf_connection_deletable(_connection uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select not exists(
    select 1 from public.wf_operations where connection_id=_connection
    union all select 1 from public.wf_webhook_events where connection_id=_connection
    union all select 1 from public.wf_alt_documents where connection_id=_connection
    union all select 1 from public.wf_alt_faults where connection_id=_connection
    union all select 1 from public.wf_alt_replays where connection_id=_connection
    union all select 1 from public.wf_journey_pairs where left_connection=_connection or right_connection=_connection
    union all select 1 from public.wf_pair_approvals where connection_id=_connection or other_connection=_connection
    union all select 1 from public.wf_school_links where connection_id=_connection
    union all select 1 from public.wf_reference where connection_id=_connection
    union all select 1 from public.wf_mappings where connection_id=_connection
    union all select 1 from public.wf_checkpoints where connection_id=_connection
    union all select 1 from public.wf_findings where connection_id=_connection
    union all select 1 from public.wf_sync_queue where connection_id=_connection
  )
$$;

create or replace function public._wf_connection_authorize(_actor uuid,_org uuid,_connection uuid,_action text)
returns void language plpgsql stable security definer set search_path=public as $$
begin
  perform public._wf_guard(_org,_actor,_action);
  if not exists(select 1 from public.wf_connections c join public.organizations o on o.id=c.org_id where c.id=_connection and c.org_id=_org and o.is_active and public.section_enabled(_org,'wafeq')) then raise exception 'الاتصال خارج المجموعة أو غير متاح' using errcode='42501'; end if;
  if _action in ('manage','sync') and exists(select 1 from public.wf_connections where id=_connection and org_id=_org and status='archived') then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط' using errcode='42501'; end if;
  if _action='sync' and not public._wf_owner(_org,_actor) and public.perm_scope(_org,_actor,'wafeq','sync') is distinct from 'org' then raise exception 'مزامنة مراجع المنشأة تتطلب تفويض المجموعة' using errcode='42501'; end if;
end
$$;

create or replace function public._wf_connection_save(_actor uuid,_org uuid,_id uuid,_p jsonb,_api_key text default null,_client_secret text default null,_webhook_secret text default null)
returns uuid language plpgsql volatile security definer set search_path=public as $$
declare v uuid; old public.wf_connections; env text; method text;
begin
  perform public._wf_guard(_org,_actor,'manage'); env:=coalesce(_p->>'environment','test'); method:=coalesce(_p->>'auth_method','api_key');
  if env not in ('demo','test','live') or method not in ('api_key','oauth') or length(trim(coalesce(_p->>'name','')))<2 then raise exception 'إعداد اتصال غير صالح'; end if;
  if _id is not null then select * into old from public.wf_connections where id=_id and org_id=_org for update; if old.id is null then raise exception 'الاتصال غير موجود'; end if; end if;
  if old.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  if old.id is null and method='api_key' and coalesce(_api_key,'')='' then raise exception 'مفتاح وافق مطلوب'; end if;
  if old.id is null and method='oauth' and (coalesce(_p->>'oauth_client_id','')='' or coalesce(_client_secret,'')='') then raise exception 'بيانات OAuth مطلوبة'; end if;
  if old.id is not null and old.auth_method is distinct from method and ((method='api_key' and coalesce(_api_key,'')='') or (method='oauth' and (coalesce(_p->>'oauth_client_id','')='' or coalesce(_client_secret,'')=''))) then raise exception 'بيانات المصادقة الجديدة مطلوبة'; end if;
  if old.id is null then
    insert into public.wf_connections(org_id,name,environment,auth_method,oauth_client_id,api_key_cipher,oauth_client_secret_cipher,webhook_cipher,created_by)
    values(_org,trim(_p->>'name'),env,method,nullif(_p->>'oauth_client_id',''),public._wf_crypt(_api_key),public._wf_crypt(_client_secret),public._wf_crypt(_webhook_secret),_actor) returning id into v;
  else
    update public.wf_connections set name=trim(_p->>'name'),environment=env,auth_method=method,
      oauth_client_id=case when nullif(_p->>'oauth_client_id','') is not null then nullif(_p->>'oauth_client_id','') when old.auth_method=method then old.oauth_client_id else null end,
      api_key_cipher=case when _api_key is not null then public._wf_crypt(_api_key) else api_key_cipher end,
      oauth_client_secret_cipher=case when _client_secret is not null then public._wf_crypt(_client_secret) else oauth_client_secret_cipher end,
      webhook_cipher=case when _webhook_secret is not null then public._wf_crypt(_webhook_secret) else webhook_cipher end,
      status='pending',last_test_at=null,last_test_ok=null,last_test_error=null,revision=revision+1,updated_at=now(),disabled_reason=null,
      wafeq_organization_id=case when environment is distinct from env or auth_method is distinct from method then null else wafeq_organization_id end,
      wafeq_organization_name=case when environment is distinct from env or auth_method is distinct from method then null else wafeq_organization_name end
    where id=_id returning id into v;
  end if;
  perform public._wf_audit(_org,v,_actor,'connection.save',to_jsonb(old)-'api_key_cipher'-'oauth_client_secret_cipher'-'oauth_access_cipher'-'oauth_refresh_cipher'-'webhook_cipher',jsonb_build_object('name',trim(_p->>'name'),'environment',env,'auth_method',method,'credentials_changed',_api_key is not null or _client_secret is not null),null);
  return v;
end
$$;

create or replace function public._wf_connection_disabled(_actor uuid,_connection uuid,_disabled boolean,_reason text)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  update public.wf_connections set status=case when _disabled then 'disabled' else 'pending' end,disabled_reason=case when _disabled then nullif(_reason,'') else null end,sync_enabled=false,last_test_ok=case when _disabled then false else null end,updated_at=now() where id=c.id;
  perform public._wf_audit(c.org_id,c.id,_actor,case when _disabled then 'connection.disable' else 'connection.enable' end,null,jsonb_build_object('disabled',_disabled),_reason);
end
$$;

create or replace function public._wf_clear_credentials(_actor uuid,_connection uuid)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  update public.wf_connections set api_key_cipher=null,oauth_client_secret_cipher=null,oauth_access_cipher=null,oauth_refresh_cipher=null,webhook_cipher=null,token_expires_at=null,refresh_expires_at=null,status='disabled',sync_enabled=false,revision=revision+1,updated_at=now() where id=c.id;
  perform public._wf_audit(c.org_id,c.id,_actor,'credentials.revoke',null,jsonb_build_object('cleared',true),'إبطال ومسح الاعتمادات');
end
$$;

create or replace function public._wf_record_test(_actor uuid,_connection uuid,_revision integer,_ok boolean,_state text,_error text,_organization jsonb default null)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections; ext text;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null or c.status in ('disabled','archived') or c.revision is distinct from _revision then raise exception 'تغير إعداد الاتصال؛ أعد الاختبار'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  if _state not in ('pending','connected','invalid','insufficient','disabled') then raise exception 'حالة غير صالحة'; end if;
  ext:=nullif(_organization->>'id','');
  if _ok and (ext is null or _state<>'connected') then raise exception 'هوية المنشأة غير مثبتة'; end if;
  if _ok and exists(select 1 from public.wf_connections x where x.environment=c.environment and x.wafeq_organization_id=ext and x.id<>c.id) then _ok:=false; _state:='invalid'; _error:='منشأة وافق مرتبطة بمجموعة أخرى أو اتصال آخر'; ext:=null; end if;
  update public.wf_connections set status=_state,last_test_at=now(),last_test_ok=_ok,last_test_error=nullif(left(coalesce(_error,''),300),''),wafeq_organization_id=case when _ok then ext else wafeq_organization_id end,wafeq_organization_name=case when _ok then nullif(_organization->>'name','') else wafeq_organization_name end,updated_at=now() where id=c.id;
  perform public._wf_audit(c.org_id,c.id,_actor,'connection.test',jsonb_build_object('revision',_revision),jsonb_build_object('ok',_ok,'status',_state,'organization_id',ext),_error);
end
$$;

create or replace function public._wf_operation_create(_actor uuid,_connection uuid,_p jsonb)
returns uuid language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections; v uuid;
begin
  select * into c from public.wf_connections where id=_connection;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  if coalesce(_p->>'state','blocked')<>'blocked' then raise exception 'عامل الترحيل المالي معطل في المرحلة الثانية'; end if;
  insert into public.wf_operations(connection_id,school_id,outbox_event_id,source_type,source_id,source_revision,operation,external_id,idempotency_key,request_hash,state,request_payload,created_by)
  values(c.id,nullif(_p->>'school_id','')::uuid,nullif(_p->>'outbox_event_id','')::uuid,_p->>'source_type',_p->>'source_id',coalesce((_p->>'source_revision')::integer,1),_p->>'operation',_p->>'external_id',coalesce(nullif(_p->>'idempotency_key','')::uuid,gen_random_uuid()),_p->>'request_hash','blocked',_p->'request_payload',_actor) returning id into v;
  perform public._wf_audit(c.org_id,c.id,_actor,'operation.blocked',null,jsonb_build_object('operation',_p->>'operation','external_id',_p->>'external_id'),null);
  return v;
end
$$;

create or replace function public._wf_oauth_consume(_state_hash text)
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare s public.wf_oauth_states; c public.wf_connections;
begin
  update public.wf_oauth_states set used_at=now() where state_hash=_state_hash and used_at is null and expires_at>now() returning * into s;
  select * into c from public.wf_connections where id=s.connection_id;
  if s.state_hash is null or s.actor is null or c.id is null or c.status in ('disabled','archived') or c.revision<>s.connection_revision then raise exception 'حالة OAuth منتهية أو تغيرت'; end if;
  perform public._wf_connection_authorize(s.actor,c.org_id,c.id,'manage');
  return jsonb_build_object('actor',s.actor,'generation',c.token_generation,'approval_id',c.read_approval->>'id','connection_id',c.id,'org_id',c.org_id,'revision',c.revision,'oauth_client_id',c.oauth_client_id,'client_secret',public._wf_decrypt(c.oauth_client_secret_cipher),'code_verifier',public._wf_decrypt(s.verifier_cipher));
end
$$;

create or replace function public._wf_webhook_receive(_connection uuid,_event_id text,_organization_id text,_event_type text,_occurred_at timestamptz,_payload jsonb,_payload_hash text)
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections; old public.wf_webhook_events; pk uuid;
begin
  select * into c from public.wf_connections where id=_connection and status not in ('disabled','archived');
  if c.id is null or c.wafeq_organization_id<>_organization_id or c.wafeq_organization_id is null then raise exception 'منشأة غير مطابقة'; end if;
  perform 1 from public.wf_connections where id=c.id for update;
  select * into old from public.wf_webhook_events where connection_id=c.id and event_id=_event_id;
  if old.id is not null and old.payload_hash<>_payload_hash then raise exception 'تعارض هوية التنبيه'; end if;
  insert into public.wf_webhook_events(connection_id,event_id,organization_id,event_type,occurred_at,payload,payload_hash) values(c.id,_event_id,_organization_id,_event_type,_occurred_at,_payload,_payload_hash) on conflict(connection_id,event_id) do nothing returning id into pk;
  return jsonb_build_object('stored',true,'duplicate',pk is null);
end
$$;

create or replace function public._wf_connection_archive(_actor uuid,_connection uuid,_reason text)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  if c.status='archived' then raise exception 'الاتصال مؤرشف بالفعل'; end if;
  update public.wf_connections set
    status='archived',archived_at=now(),archive_reason=nullif(left(coalesce(_reason,''),500),''),
    api_key_cipher=null,oauth_client_secret_cipher=null,oauth_access_cipher=null,oauth_refresh_cipher=null,webhook_cipher=null,
    token_expires_at=null,refresh_expires_at=null,scopes='{}',read_approval=null,refresh_lease=null,refresh_lease_until=null,
    sync_enabled=false,disabled_reason=null,last_test_ok=false,revision=revision+1,updated_at=now()
  where id=c.id;
  perform public._wf_audit(c.org_id,c.id,_actor,'connection.archive',jsonb_build_object('status',c.status,'revision',c.revision),jsonb_build_object('status','archived','credentials_cleared',true,'records_preserved',true),_reason);
end
$$;

create or replace function public._wf_connection_delete(_actor uuid,_connection uuid,_reason text)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  perform public._wf_guard(c.org_id,_actor,'manage');
  if c.status='archived' then raise exception 'الاتصال المؤرشف محفوظ ولا يُحذف'; end if;
  if not public._wf_connection_deletable(c.id) then raise exception 'الاتصال مرتبط بسجلات أو إعدادات؛ استخدم الأرشفة بدلًا من الحذف'; end if;
  delete from public.wf_oauth_states where connection_id=c.id;
  perform public._wf_audit(c.org_id,c.id,_actor,'connection.delete',jsonb_build_object('name',c.name,'environment',c.environment,'auth_method',c.auth_method,'status',c.status),jsonb_build_object('deleted',true,'audit_preserved',true),_reason);
  delete from public.wf_connections where id=c.id;
end
$$;

create or replace function public.wf_overview(_org uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare cs jsonb;
begin
  perform public._wf_guard(_org,auth.uid(),'view');
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.name,'environment',c.environment,'auth_method',c.auth_method,'status',c.status,
    'wafeq_organization_id',c.wafeq_organization_id,'wafeq_organization_name',c.wafeq_organization_name,
    'oauth_client_id',case when public._wf_owner(_org,auth.uid()) then c.oauth_client_id end,
    'credentials_saved',c.api_key_cipher is not null or c.oauth_access_cipher is not null,
    'webhook_saved',c.webhook_cipher is not null,'revision',c.revision,'financial_posting_enabled',false,
    'sync_enabled',c.sync_enabled,'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,
    'last_sync_at',c.last_sync_at,'last_sync_ok',c.last_sync_ok,'archived_at',c.archived_at,
    'archive_reason',case when public._wf_owner(_org,auth.uid()) then c.archive_reason end,
    'can_delete',case when public._wf_owner(_org,auth.uid()) then public._wf_connection_deletable(c.id) else false end
  ) order by c.created_at),'[]') into cs from public.wf_connections c where c.org_id=_org;
  return jsonb_build_object(
    'connections',cs,
    'schools',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind)) from public.schools s where public._wf_school_allowed(_org,auth.uid(),s.id,'view')),'[]'),
    'counts',jsonb_build_object('operations',(select count(*) from public.wf_operations x join public.wf_connections c on c.id=x.connection_id where c.org_id=_org and (public._wf_owner(_org,auth.uid()) or x.school_id in(select school_id from public._wf_read_schools(_org,auth.uid(),'view'))))),
    'sf_mode',coalesce((select mode from public.sf_settings where org_id=_org),'disabled'),
    'worker',jsonb_build_object('enabled',false,'processed',0)
  );
end
$$;

-- Keep the existing mapping and school-link validators, adding only the archived guard.
do $$
declare d text;
begin
  d:=pg_get_functiondef('public.wf_mapping_save(uuid,uuid,jsonb)'::regprocedure);
  d:=replace(d,$q$if c.id is null then raise exception 'الاتصال غير موجود'; end if; cat:=$q$,$q$if c.id is null then raise exception 'الاتصال غير موجود'; end if; if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if; cat:=$q$);
  if d not like '%if c.status=''archived'' then raise exception%' then raise exception 'wf_mapping_archive_guard_failed'; end if;
  execute d;
  d:=pg_get_functiondef('public.wf_school_link_save(uuid,uuid,jsonb)'::regprocedure);
  d:=replace(d,$q$if c.id is null then raise exception 'الاتصال غير موجود'; end if; select * into s$q$,$q$if c.id is null then raise exception 'الاتصال غير موجود'; end if; if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if; select * into s$q$);
  if d not like '%if c.status=''archived'' then raise exception%' then raise exception 'wf_school_link_archive_guard_failed'; end if;
  execute d;
end
$$;

revoke all on function public._wf_connection_deletable(uuid),public._wf_connection_archive(uuid,uuid,text),public._wf_connection_delete(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public._wf_connection_deletable(uuid),public._wf_connection_archive(uuid,uuid,text),public._wf_connection_delete(uuid,uuid,text) to service_role;
