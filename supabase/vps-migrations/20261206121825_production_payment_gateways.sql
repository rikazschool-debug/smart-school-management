-- VPS only: retain the cloud sandbox contract and all existing financial records.
-- No gateway, credential, school activation or collection is inserted by this migration.
alter table public.pg_school_gateways drop constraint pg_school_gateways_environment_check;
alter table public.pg_school_gateways add constraint pg_school_gateways_environment_check check(environment in ('test','production'));
alter table public.pg_gateways add column live_verified_revision integer;
alter table public.pg_events add column details jsonb not null default '{}'::jsonb;
alter table public.pg_requests add column creation_state text check(creation_state in ('new','creating','ready','unknown'));
create unique index pg_one_pending_live_obligation on public.pg_requests(obligation_id) where status='pending' and creation_state is not null;
create unique index pg_one_open_probe on public.pg_events(gateway_id,(details->>'revision')) where event='verification_probe' and details->>'status' in ('creating','ready','unknown');

create function public._pg_save_live(_actor uuid,_org uuid,_id uuid,_config jsonb,_cipher text) returns uuid
language plpgsql security definer set search_path=public as $$
declare v uuid; old_claims text:=current_setting('request.jwt.claims',true); old_sub text:=current_setting('request.jwt.claim.sub',true);
begin
perform set_config('request.jwt.claim.sub',_actor::text,true);
perform set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
if not coalesce(is_org_owner(_org),false) or not section_enabled(_org,'integrations') then raise exception 'غير مصرح' using errcode='42501';end if;
if coalesce(_config->>'environment','') not in ('test','production') or coalesce(_config->>'simulated','true')<>'false'
or coalesce(length(_config->>'name'),0) not between 2 and 100 or coalesce(_config->>'auth','') not in ('header','bearer','basic')
or length(coalesce(_cipher,''))<20 then raise exception 'إعداد إنتاج غير صالح؛ المحاكاة محظورة';end if;
if _id is null then
insert into pg_gateways(org_id,config,credential_cipher,configured_by) values(_org,_config,_cipher,_actor) returning id into v;
else
update pg_gateways set config=_config,credential_cipher=_cipher,configured_by=_actor,revision=revision+1,
last_test_ok=false,last_payment_test_at=null,last_test_at=null,last_error=null,live_verified_revision=null
where id=_id and org_id=_org returning id into v;
if v is null then raise exception 'غير مصرح' using errcode='42501';end if;
delete from pg_school_gateways where gateway_id=v;
end if;
insert into pg_events(org_id,gateway_id,actor_id,event) values(_org,v,_actor,'configuration_saved');
perform set_config('request.jwt.claims',coalesce(old_claims,''),true);perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
return v;end$$;

create function public._pg_probe_confirm(_probe uuid,_status text,_transaction text,_reference text,_amount numeric,_currency text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare e pg_events;g pg_gateways;
begin
select * into e from pg_events where id=_probe and event='verification_probe' for update;
select * into g from pg_gateways where id=e.gateway_id for update;
if e.id is null or g.id is null or e.org_id<>g.org_id or g.config->>'environment'<>'production' or coalesce(g.config->>'simulated','true')<>'false'
or not g.last_test_ok or e.details->>'revision' is distinct from g.revision::text
or _reference is distinct from e.id::text or nullif(_transaction,'') is null or _transaction is distinct from e.details->>'transaction'
or _amount is distinct from 1::numeric or _currency is distinct from 'SAR' then raise exception 'بيانات اختبار التحقق غير مطابقة';end if;
if e.details->>'status'='verified' then return jsonb_build_object('status','paid','duplicate',true);end if;
if e.details->>'status' is distinct from 'ready' or coalesce((e.details->>'expires')::timestamptz,'-infinity')<now() then raise exception 'اختبار منتهي أو غير مكتمل؛ راجع المزوّد';end if;
if _status is distinct from 'paid' then return jsonb_build_object('status',coalesce(_status,'pending'));end if;
update pg_events set details=details||jsonb_build_object('status','verified','verified_at',now()) where id=e.id;
update pg_gateways set last_payment_test_at=now(),live_verified_revision=revision,last_error=null where id=g.id;
insert into pg_events(org_id,gateway_id,actor_id,event,details) values(g.org_id,g.id,e.actor_id,'production_verification_passed',jsonb_build_object('probe',e.id,'revision',g.revision));
return jsonb_build_object('status','paid','duplicate',false);end$$;

create function public.pg_school_set_live(_org uuid,_gateway uuid,_schools uuid[],_defaults uuid[]) returns void
language plpgsql security definer set search_path=public as $$
declare g pg_gateways;s uuid;
begin
if not coalesce(is_org_owner(_org),false) or not section_enabled(_org,'integrations') then raise exception 'غير مصرح' using errcode='42501';end if;
select * into g from pg_gateways where id=_gateway and org_id=_org for update;
if g.id is null then raise exception 'غير مصرح' using errcode='42501';end if;
if _schools is null or _defaults is null or not (_defaults <@ _schools) or exists(select 1 from unnest(_schools) x where not exists(select 1 from schools where id=x and org_id=_org and is_active)) then raise exception 'مدرسة خارج النطاق';end if;
if cardinality(_schools)>0 and (not g.last_test_ok or g.last_payment_test_at is null or g.live_verified_revision is distinct from g.revision
or g.config->>'verification' not in ('query','hmac-sha256') or g.config->>'environment'<>'production' or coalesce(g.config->>'simulated','true')<>'false') then raise exception 'يلزم اختبار الاتصال والتحقق من عملية المزوّد لنفس نسخة الإعداد قبل التفعيل';end if;
perform 1 from schools where id=any(_schools) order by id for update;
delete from pg_school_gateways where gateway_id=g.id;
foreach s in array _schools loop
if s=any(_defaults) then update pg_school_gateways set is_default=false where school_id=s and environment='production';end if;
if not s=any(_defaults) and not exists(select 1 from pg_school_gateways where school_id=s and environment='production' and is_default) then raise exception 'اختر بوابة افتراضية واحدة للمدرسة';end if;
insert into pg_school_gateways(school_id,gateway_id,org_id,environment,is_default) values(s,g.id,_org,'production',s=any(_defaults));
end loop;
if exists(select 1 from pg_school_gateways a where a.org_id=_org and a.environment='production' and not exists(select 1 from pg_school_gateways b where b.school_id=a.school_id and b.environment='production' and b.is_default)) then raise exception 'اختر بوابة افتراضية للمدرسة';end if;
insert into pg_events(org_id,gateway_id,actor_id,event) values(_org,g.id,auth.uid(),case when cardinality(_schools)=0 then 'production_disabled' else 'production_school_activation' end);
end$$;

create function public.pg_live_available(_student uuid) returns boolean
language plpgsql stable security definer set search_path=public as $$begin
if auth.uid() is null or not coalesce(is_guardian_of(_student),false) then return false;end if;
return exists(select 1 from students st join schools sc on sc.id=st.school_id join pg_school_gateways s on s.school_id=sc.id and s.org_id=sc.org_id
join pg_gateways g on g.id=s.gateway_id and g.org_id=s.org_id
where st.id=_student and sc.is_active and section_enabled(sc.org_id,'finance') and section_enabled(sc.org_id,'integrations')
and s.environment='production' and s.is_default and g.last_test_ok and g.last_payment_test_at is not null and g.live_verified_revision=g.revision
and g.config->>'environment'='production' and g.config->>'simulated'='false');end$$;

create function public.pg_begin_live(_student uuid,_obligation uuid,_amount numeric,_key uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare b sf_obligations;g pg_gateways;r pg_requests;
begin
if auth.uid() is null or not coalesce(is_guardian_of(_student),false) then raise exception 'غير مصرح' using errcode='42501';end if;
select * into b from sf_obligations where id=_obligation and student_id=_student for update;
if b.id is null or b.status<>'pending' or not exists(select 1 from students st join schools s on s.id=st.school_id where st.id=_student and st.school_id=b.school_id and s.is_active and section_enabled(s.org_id,'finance')) then raise exception 'مستحق غير متاح';end if;
select * into r from pg_requests where guardian_id=auth.uid() and request_key=_key;
if r.id is not null then
if r.creation_state is null or r.student_id<>_student or r.obligation_id<>_obligation or r.amount<>_amount then raise exception 'إعادة محاولة مختلفة';end if;
return jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end if;
if _key is null or _amount is null or _amount<=0 or _amount='NaN'::numeric or _amount<>round(_amount,2) or _amount>(_sf_balance(b.id)->>'remaining')::numeric then raise exception 'مبلغ غير صالح أو أكبر من المستحق';end if;
select * into r from pg_requests where obligation_id=b.id and status='pending' and creation_state is not null;
if r.id is not null then
if r.guardian_id=auth.uid() and r.amount=_amount then return jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end if;
raise exception 'يوجد طلب دفع قيد التحقق لهذا المستحق؛ لا تكرر الإرسال';end if;
select gg.* into g from pg_gateways gg join pg_school_gateways s on s.gateway_id=gg.id and s.org_id=gg.org_id and s.school_id=b.school_id and s.is_default
where s.environment='production' and gg.org_id=(select org_id from schools where id=b.school_id) and gg.last_test_ok and gg.last_payment_test_at is not null and gg.live_verified_revision=gg.revision
and gg.config->>'environment'='production' and gg.config->>'simulated'='false' and section_enabled(gg.org_id,'integrations');
if g.id is null then raise exception 'لا توجد بوابة إنتاج مفعّلة ومتحقق منها لهذه المدرسة';end if;
insert into pg_requests(org_id,school_id,student_id,obligation_id,gateway_id,gateway_revision,guardian_id,amount,request_key,creation_state)
values(g.org_id,b.school_id,_student,b.id,g.id,g.revision,auth.uid(),_amount,_key,'new') returning * into r;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(g.org_id,g.id,r.id,auth.uid(),'payment_requested');
return jsonb_build_object('id',r.id,'gateway_id',g.id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end$$;

create function public.pg_live_state(_student uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
if auth.uid() is null or not coalesce(is_guardian_of(_student),false) then return jsonb_build_object('available',false,'pending','[]'::jsonb);end if;
return jsonb_build_object('available',pg_live_available(_student),'pending',coalesce((select jsonb_agg(jsonb_build_object('id',id,'amount',amount,'checkout_url',checkout_url,'creation_state',creation_state)order by created_at)
from pg_requests where student_id=_student and guardian_id=auth.uid() and status='pending' and creation_state is not null),'[]'::jsonb));end$$;

create function public._pg_confirm_live(_request uuid,_status text,_transaction text,_reference text,_amount numeric,_currency text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r pg_requests;g pg_gateways;
begin
select * into r from pg_requests where id=_request for update;select * into g from pg_gateways where id=r.gateway_id for update;
if r.id is null or nullif(_transaction,'') is null or r.creation_state is distinct from 'ready' or _transaction is distinct from r.transaction_id
or _reference is distinct from r.id::text or _amount is distinct from r.amount or _currency is distinct from r.currency then raise exception 'تأكيد غير مطابق';end if;
if r.status<>'paid' and (g.id is null or g.org_id<>r.org_id or g.revision<>r.gateway_revision or g.live_verified_revision is distinct from g.revision
or g.config->>'environment'<>'production' or coalesce(g.config->>'simulated','true')<>'false' or not section_enabled(g.org_id,'integrations')) then raise exception 'تغيّر إعداد البوابة؛ التأكيد يحتاج مراجعة';end if;
return _pg_confirm(_request,_status,_transaction,_reference,_amount,_currency);end$$;

-- Preserve the established financial transaction, metadata and receipt implementation exactly;
-- only correct its test-only note now that the validated production wrapper can delegate to it.
do $$declare d text;begin
d:=pg_get_functiondef('public._pg_confirm(uuid,text,text,text,numeric,text)'::regprocedure);
if position('تأكيد خادمي من بوابة دفع اختبار' in d)=0 then raise exception 'Unexpected _pg_confirm body; review required';end if;
execute replace(d,'تأكيد خادمي من بوابة دفع اختبار','تأكيد خادمي موثّق من بوابة دفع');
end$$;

revoke all on function public._pg_save_live(uuid,uuid,uuid,jsonb,text),public._pg_probe_confirm(uuid,text,text,text,numeric,text),public._pg_confirm_live(uuid,text,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public._pg_save_live(uuid,uuid,uuid,jsonb,text),public._pg_probe_confirm(uuid,text,text,text,numeric,text),public._pg_confirm_live(uuid,text,text,text,numeric,text) to service_role;
revoke all on function public.pg_school_set_live(uuid,uuid,uuid[],uuid[]),public.pg_live_available(uuid),public.pg_begin_live(uuid,uuid,numeric,uuid) from public,anon;
grant execute on function public.pg_school_set_live(uuid,uuid,uuid[],uuid[]),public.pg_live_available(uuid),public.pg_begin_live(uuid,uuid,numeric,uuid) to authenticated,service_role;
revoke all on function public.pg_live_state(uuid) from public,anon;
grant execute on function public.pg_live_state(uuid) to authenticated,service_role;
comment on function public.pg_school_set_live(uuid,uuid,uuid[],uuid[]) is 'Owner-only, integrations switch and same-revision verified production probe; never sends a payment.';
comment on function public.pg_live_available(uuid) is 'Minimal boolean for the linked guardian; no gateway credentials or other families.';
comment on function public.pg_begin_live(uuid,uuid,numeric,uuid) is 'Linked guardian intent only; no collect permission, one unresolved production request per obligation.';
