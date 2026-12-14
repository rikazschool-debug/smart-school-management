-- Verified test-only tax decisions and complete reference-sync evidence. No provider writes/posting.
alter table public.students
  add column if not exists education_tax_citizenship text,
  add column if not exists education_tax_verified_at timestamptz,
  add column if not exists education_tax_verified_by uuid;
alter table public.students drop constraint if exists students_education_tax_citizenship_check;
alter table public.students add constraint students_education_tax_citizenship_check
  check (education_tax_citizenship is null or education_tax_citizenship in ('saudi','non_saudi'));
alter table public.students drop constraint if exists students_education_tax_verification_check;
alter table public.students add constraint students_education_tax_verification_check check (
  (education_tax_verified_at is null and education_tax_verified_by is null)
  or (education_tax_citizenship is not null and education_tax_verified_at is not null and education_tax_verified_by is not null)
);

create or replace function public._student_tax_identity_reset() returns trigger
language plpgsql set search_path=public as $$begin
  if (new.education_tax_citizenship is distinct from old.education_tax_citizenship or new.education_tax_verified_at is distinct from old.education_tax_verified_at or new.education_tax_verified_by is distinct from old.education_tax_verified_by)
    and (coalesce(current_setting('rikaz.tax_identity',true),'') is distinct from new.id::text
      or current_user is distinct from (select pg_get_userbyid(proowner) from pg_proc where oid='public.wf_tax_identity_set(uuid,uuid,uuid,text,text)'::regprocedure)) then raise exception 'tax_identity_requires_owner_rpc'; end if;
  if new.national_id is distinct from old.national_id then
    new.education_tax_citizenship:=null; new.education_tax_verified_at:=null; new.education_tax_verified_by:=null;
  end if;
  return new;
end$$;
drop trigger if exists students_tax_identity_reset on public.students;
create trigger students_tax_identity_reset before update of national_id,education_tax_citizenship,education_tax_verified_at,education_tax_verified_by on public.students
for each row execute function public._student_tax_identity_reset();

create or replace function public.wf_tax_identity_set(_org uuid,_connection uuid,_student uuid,_citizenship text,_reason text)
returns void language plpgsql volatile security definer set search_path=public as $$
declare s public.students; before jsonb;
begin
  perform public._wf_connection_authorize(auth.uid(),_org,_connection,'manage');
  if not public._wf_owner(_org,auth.uid()) then raise exception 'مدير النظام فقط'; end if;
  select * into s from public.students where id=_student for update;
  if s.id is null or not exists(select 1 from public.schools sc where sc.id=s.school_id and sc.org_id=_org) then raise exception 'الطالب خارج المجموعة'; end if;
  if _citizenship not in ('saudi','non_saudi') or length(trim(coalesce(_reason,'')))<5 then raise exception 'التصنيف وسبب التوثيق مطلوبان'; end if;
  if nullif(regexp_replace(coalesce(s.national_id,''),'\D','','g'),'') is null then raise exception 'رقم الهوية أو الإقامة مطلوب قبل التوثيق'; end if;
  if _citizenship='saudi' and regexp_replace(s.national_id,'\D','','g') !~ '^1[0-9]{9}$' then raise exception 'رقم الهوية لا يطابق صيغة الهوية الوطنية السعودية'; end if;
  before:=jsonb_build_object('citizenship',s.education_tax_citizenship,'verified_at',s.education_tax_verified_at);
  perform set_config('rikaz.tax_identity',s.id::text,true);
  update public.students set education_tax_citizenship=_citizenship,education_tax_verified_at=now(),education_tax_verified_by=auth.uid() where id=s.id;
  perform set_config('rikaz.tax_identity','',true);
  perform public._wf_audit(_org,_connection,auth.uid(),'tax_identity.verify',before,jsonb_build_object('student_id',s.id,'citizenship',_citizenship),_reason);
end$$;
revoke all on function public.wf_tax_identity_set(uuid,uuid,uuid,text,text) from public,anon;
grant execute on function public.wf_tax_identity_set(uuid,uuid,uuid,text,text) to authenticated,service_role;
revoke all on function public._student_tax_identity_reset() from public,anon,authenticated;
grant execute on function public._student_tax_identity_reset() to service_role;

-- Extend the trusted projection without exposing the national ID itself.
do $$declare d text; begin
  d:=pg_get_functiondef('public._wf_source(uuid,text,uuid)'::regprocedure);
  if position('tax_rules_required' in d)>0 then raise exception 'tax_projection_already_installed'; end if;
  d:=replace(d,'''student_id'',o.student_id,''year_id''','''student_id'',o.student_id,''tax_citizenship'',st.education_tax_citizenship,''tax_identity_verified'',st.education_tax_verified_at is not null and st.education_tax_verified_by is not null,''tax_identity_verified_at'',st.education_tax_verified_at,''tax_rules_required'',true,''year_id''');
  d:=replace(d,'from sf_obligations o join schools s on s.id=o.school_id','from sf_obligations o join students st on st.id=o.student_id join schools s on s.id=o.school_id');
  d:=replace(d,'jsonb_build_object(''amount'',a.amount,''snapshot'',a.snapshot)','jsonb_build_object(''discount_id'',a.discount_id,''amount'',a.amount,''snapshot'',a.snapshot)');
  if position('tax_rules_required' in d)=0 or position('discount_id' in d)=0 then raise exception 'source_projection_shape_changed'; end if;
  execute d;
end$$;

-- Version-2 revenue mappings carry independent general and citizen-education treatment.
do $$declare d text; addition text; begin
  d:=pg_get_functiondef('public._wf_mapping_validate()'::regprocedure);
  if position('citizen_education_tax_mapping_required' in d)>0 then raise exception 'tax_mapping_validation_already_installed'; end if;
  d:=replace(d,'r.external_id=','r.removed_at is null and r.external_id=');
  addition:= $x$
  if new.category='revenue' and new.key like 'revenue.%' and new.value->>'tax_schema_version'='2' then
    if new.approved and (nullif(new.value->>'account_id','') is null or nullif(new.value->>'tax_rate_id','') is null) then
      raise exception 'general_tax_mapping_required';
    end if;
    if new.key='revenue.tuition' and new.approved and (nullif(new.value->>'citizen_tax_rate_id','') is null or new.value->>'citizen_exemption_reason' is distinct from 'VATEX-SA-EDU') then
      raise exception 'citizen_education_tax_mapping_required';
    end if;
    if new.key<>'revenue.tuition' and (new.value ? 'citizen_tax_rate_id' or new.value ? 'citizen_exemption_reason') then
      raise exception 'citizen_education_only_for_tuition';
    end if;
    if nullif(new.value->>'citizen_tax_rate_id','') is not null and not exists(
      select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.removed_at is null
        and r.external_id=new.value->>'citizen_tax_rate_id' and r.payload->>'name'='Zero-Rated Domestic Sales'
        and r.payload->>'tax_type'='SALES' and coalesce((r.payload->>'rate')::numeric,-1)=0
    ) then raise exception 'citizen_education_tax_mapping_required'; end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and coalesce((r.payload->>'rate')::numeric,0)=0) and length(trim(coalesce(new.value->>'general_exemption_reason','')))<3 then
      raise exception 'general_tax_exemption_reason_required';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='VAT on Sales') and nullif(new.value->>'general_exemption_reason','') is not null then
      raise exception 'standard_tax_takes_no_exemption_reason';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='Exempt') and new.value->>'general_exemption_reason' not in ('VATEX-SA-29','VATEX-SA-29-7','VATEX-SA-30') then
      raise exception 'invalid_exemption_reason_for_rate';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='Zero-Rated Exports') and new.value->>'general_exemption_reason' not in ('VATEX-SA-32','VATEX-SA-33') then
      raise exception 'invalid_exemption_reason_for_rate';
    end if;
  end if;
  $x$;
  d:=replace(d,'  return new;',addition||'  return new;');
  if position('citizen_education_tax_mapping_required' in d)=0 then raise exception 'mapping_validation_shape_changed'; end if;
  execute d;
end$$;

-- Compare full stored content as well as modified timestamps.
create or replace function public._wf_reference_snapshot(_connection uuid,_resource text)
returns jsonb language sql stable security definer set search_path=public as $$
 select coalesce(jsonb_object_agg(external_id,jsonb_build_object('m',source_modified_at,'p',payload,'r',removed_at is not null)),'{}'::jsonb)
 from public.wf_reference where connection_id=_connection and resource=_resource
$$;

-- Removal is historical, never deletion; linked mappings alert the accountable owner once.
create or replace function public._wf_reference_mark_removed(_connection uuid,_resource text,_ids text[])
returns integer language plpgsql security definer set search_path=public as $$
declare n integer; removed record; owner uuid; c public.wf_connections;
begin
  if _ids is null then raise exception 'ids_required'; end if;
  select * into c from public.wf_connections where id=_connection;
  update public.wf_reference set removed_at=now() where connection_id=_connection and resource=_resource and removed_at is null and not(external_id=any(_ids));
  get diagnostics n=row_count;
  for removed in select * from public.wf_reference where connection_id=_connection and resource=_resource and removed_at is not null and not(external_id=any(_ids)) loop
    if exists(select 1 from public.wf_mappings m where m.connection_id=_connection and m.cancelled_at is null and exists(select 1 from jsonb_each_text(m.value) x where x.value=removed.external_id))
      or exists(select 1 from public.wf_school_links l where l.connection_id=_connection and l.cancelled_at is null and (l.branch_id=removed.external_id or l.cost_center_id=removed.external_id)) then
      for owner in select m.user_id from public.memberships m where m.org_id=c.org_id and m.role='org_owner' and m.is_active loop
        perform public._notify(owner,null,'wafeq','مرجع وافق المرتبط بتعيين لم يعد متاحًا','أزيل مرجع مستخدم من نتائج وافق. راجع التعيين؛ بقيت السجلات واللقطات السابقة محفوظة.','/app/finance?v=wafeq&wf_tab=sync','wf-reference-removed-'||removed.id);
      end loop;
    end if;
  end loop;
  return n;
end$$;

-- Preserve provider Retry-After for read-only queue retries.
create or replace function public._wf_sync_finish(_connection uuid,_lease uuid,_ok boolean,_error text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.wf_sync_queue; c public.wf_connections; wait_seconds integer;
begin
  select * into q from public.wf_sync_queue where connection_id=_connection for update;
  select * into c from public.wf_connections where id=_connection;
  if q.connection_id is null or q.lease is distinct from _lease then raise exception 'sync_fence_changed'; end if;
  wait_seconds:=case when _error ~ '^retry_after:[0-9]+$' then least(86400,greatest(1,substring(_error from 13)::integer)) else least(3600,60*greatest(1,q.attempts)) end;
  if _ok and c.sync_enabled then
    update public.wf_sync_queue set lease=null,lease_until=null,last_success_at=now(),last_error=null,next_attempt_at=now()+interval '10 minutes',attempts=0 where connection_id=_connection;
  elsif _ok then delete from public.wf_sync_queue where connection_id=_connection;
  else update public.wf_sync_queue set lease=null,lease_until=null,last_error=left(coalesce(_error,'sync_failed'),250),next_attempt_at=case when attempts>=8 and _error !~ '^retry_after:' then 'infinity'::timestamptz else now()+make_interval(secs=>wait_seconds) end where connection_id=_connection;
  end if;
  perform public._wf_audit(c.org_id,c.id,q.actor,case when _ok then 'sync.completed' else 'sync.deferred' end,null,jsonb_build_object('reason',q.reason,'attempts',q.attempts,'error',case when not _ok then left(coalesce(_error,'sync_failed'),250) end),null);
end$$;

-- The owner sees verification state, never the identity number, in the existing authorized catalog.
do $$declare d text; begin
  d:=pg_get_functiondef('public._wf_setup_sources(uuid,uuid,uuid,text,uuid,uuid)'::regprocedure);
  if position('tax_identity_verified' in d)=0 then
    d:=replace(d,'''source_type'',''students'',''school_id'',_school) item','''source_type'',''students'',''school_id'',_school,''tax_citizenship'',s.education_tax_citizenship,''tax_identity_verified'',s.education_tax_verified_at is not null and s.education_tax_verified_by is not null) item');
    if position('tax_identity_verified' in d)=0 then raise exception 'setup_sources_shape_changed'; end if;
    execute d;
  end if;
end$$;

revoke all on function public._wf_reference_snapshot(uuid,text),public._wf_reference_mark_removed(uuid,text,text[]),public._wf_sync_finish(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public._wf_reference_snapshot(uuid,text),public._wf_reference_mark_removed(uuid,text,text[]),public._wf_sync_finish(uuid,uuid,boolean,text) to service_role;

-- Readiness counts educational schools, version-2 service mappings and identity gaps explicitly.
do $$declare d text; marker text; begin
  d:=pg_get_functiondef('public.wf_readiness(uuid,uuid)'::regprocedure);
  d:=replace(d,'where s.org_id=_org and s.is_active','where s.org_id=_org and s.is_active and s.kind=''school''');
  d:=replace(d,'and m.effective_from<=current_date','and (kind<>''revenue'' or m.value->>''tax_schema_version''=''2'') and m.effective_from<=current_date');
  marker:='    select count(*) into n from (';
  if position(marker in d)=0 then raise exception 'readiness_shape_changed'; end if;
  d:=replace(d,marker,'    select count(*) into n from public.students st where st.school_id=sch.id and st.status<>''withdrawn'' and st.education_tax_verified_at is null and exists(select 1 from public.sf_obligations o where o.student_id=st.id);
    if n>0 then required:=required+1; missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object(''code'',''tax_identity'',''school_id'',sch.id,''count'',n,''label'',''توثيق الأهلية الضريبية للطلاب — ''||n||'' سجلًا في ''||sch.name)); end if;
'||marker);
  execute d;
end$$;

-- Keep failure/expiry notifications functional with the actual membership activity column.
do $$declare d text; begin
  d:=pg_get_functiondef('public._wf_sync_run_finish(uuid,boolean,jsonb,text)'::regprocedure);
  execute replace(d,'m.active','m.is_active');
  d:=pg_get_functiondef('public._wf_sync_schedule()'::regprocedure);
  execute replace(d,'m.active','m.is_active');
end$$;

-- Same mapping authority for authenticated UI and verified server-side acceptance tooling.
do $$declare d text; begin
  if to_regprocedure('public._wf_mapping_save(uuid,uuid,uuid,jsonb)') is not null then raise exception 'mapping_server_facade_already_installed'; end if;
  d:=pg_get_functiondef('public.wf_mapping_save(uuid,uuid,jsonb)'::regprocedure);
  d:=replace(d,'CREATE OR REPLACE FUNCTION public.wf_mapping_save(_org uuid,','CREATE OR REPLACE FUNCTION public._wf_mapping_save(_actor uuid,_org uuid,');
  d:=replace(d,'public._wf_setup_sources(auth.uid(),_org,','public._wf_setup_sources(_actor,_org,');
  d:=replace(d,'auth.uid()','_actor');
  if position('public._wf_mapping_save(_actor uuid' in d)=0 or position('public._wf_setup_sources(_actor,_org,' in d)=0 then raise exception 'mapping_server_facade_shape_changed'; end if;
  execute d;
end$$;
create or replace function public.wf_mapping_save(_org uuid,_id uuid,_p jsonb) returns uuid
language plpgsql volatile security definer set search_path=public as $$begin
  return public._wf_mapping_save(auth.uid(),_org,_id,_p);
end$$;
revoke all on function public._wf_mapping_save(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public._wf_mapping_save(uuid,uuid,uuid,jsonb) to service_role;
revoke all on function public.wf_mapping_save(uuid,uuid,jsonb) from public,anon;
grant execute on function public.wf_mapping_save(uuid,uuid,jsonb) to authenticated,service_role;
