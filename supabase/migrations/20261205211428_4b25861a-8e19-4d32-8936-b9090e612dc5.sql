create table public.pg_gateways(id uuid primary key default gen_random_uuid(),org_id uuid not null references organizations(id),config jsonb not null,credential_cipher text not null,configured_by uuid not null,revision int not null default 1,last_test_at timestamptz,last_test_ok boolean not null default false,last_payment_test_at timestamptz,last_error text,last_operation_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
grant all on public.pg_gateways to service_role;
alter table public.pg_gateways enable row level security;
create table public.pg_school_gateways(school_id uuid not null references schools(id),gateway_id uuid not null references pg_gateways(id),org_id uuid not null references organizations(id),environment text not null check(environment='test'),is_default boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(school_id,gateway_id));
grant all on public.pg_school_gateways to service_role;
alter table public.pg_school_gateways enable row level security;
create unique index pg_one_default on public.pg_school_gateways(school_id,environment) where is_default;
create table public.pg_requests(id uuid primary key default gen_random_uuid(),org_id uuid not null references organizations(id),school_id uuid not null references schools(id),student_id uuid not null references students(id),obligation_id uuid not null references sf_obligations(id),gateway_id uuid not null references pg_gateways(id),gateway_revision int not null,guardian_id uuid not null,amount numeric(14,2) not null check(amount>0),currency text not null default 'SAR' check(currency='SAR'),status text not null default 'pending' check(status in('pending','paid','failed','cancelled')),transaction_id text,checkout_url text,collection_id uuid references sf_collections(id),request_key uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(guardian_id,request_key),unique(gateway_id,transaction_id));
grant all on public.pg_requests to service_role;
alter table public.pg_requests enable row level security;
create table public.pg_events(id uuid primary key default gen_random_uuid(),org_id uuid not null references organizations(id),gateway_id uuid references pg_gateways(id),request_id uuid references pg_requests(id),actor_id uuid,event text not null,created_at timestamptz not null default now());
grant all on public.pg_events to service_role;
alter table public.pg_events enable row level security;
create function public._pg_touch() returns trigger language plpgsql set search_path=public as $$begin new.updated_at=now();return new;end$$;
create trigger pg_gateway_touch before update on pg_gateways for each row execute function _pg_touch();
create trigger pg_school_touch before update on pg_school_gateways for each row execute function _pg_touch();
create trigger pg_request_touch before update on pg_requests for each row execute function _pg_touch();
create function public.pg_list(_org uuid) returns jsonb language plpgsql security definer set search_path=public as $$begin
if not coalesce(is_org_owner(_org),false) or not section_enabled(_org,'integrations') then raise exception 'غير مصرح' using errcode='42501'; end if;
return coalesce((select jsonb_agg(to_jsonb(g)-'credential_cipher'||jsonb_build_object('credentials_saved',true,'schools',coalesce((select jsonb_agg(jsonb_build_object('id',s.school_id,'is_default',s.is_default)) from pg_school_gateways s where s.gateway_id=g.id),'[]')) order by g.created_at desc) from pg_gateways g where g.org_id=_org),'[]');end$$;
create function public._pg_save(_actor uuid,_org uuid,_id uuid,_config jsonb,_cipher text) returns uuid language plpgsql security definer set search_path=public as $$declare v uuid; old_claims text:=current_setting('request.jwt.claims',true);old_sub text:=current_setting('request.jwt.claim.sub',true);begin
perform set_config('request.jwt.claim.sub',_actor::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
if not coalesce(is_org_owner(_org),false) or not section_enabled(_org,'integrations') then raise exception 'غير مصرح' using errcode='42501';end if;
if _config->>'environment'<>'test' or length(_config->>'name') not between 2 and 100 or _config->>'auth' not in ('header','bearer','basic') or length(coalesce(_cipher,''))<20 then raise exception 'إعداد غير صالح أو بيئة غير مسموحة';end if;
if _id is null then insert into pg_gateways(org_id,config,credential_cipher,configured_by) values(_org,_config,_cipher,_actor) returning id into v;
else update pg_gateways set config=_config,credential_cipher=_cipher,configured_by=_actor,revision=revision+1,last_test_ok=false,last_payment_test_at=null,last_test_at=null,last_error=null where id=_id and org_id=_org returning id into v;if v is null then raise exception 'غير مصرح';end if;delete from pg_school_gateways where gateway_id=v;end if;
insert into pg_events(org_id,gateway_id,actor_id,event) values(_org,v,_actor,'configuration_saved');
perform set_config('request.jwt.claims',coalesce(old_claims,''),true);perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);return v;end$$;
create function public.pg_school_set(_org uuid,_gateway uuid,_schools uuid[],_defaults uuid[]) returns void language plpgsql security definer set search_path=public as $$declare g pg_gateways;s uuid;begin
if not coalesce(is_org_owner(_org),false) or not section_enabled(_org,'integrations') then raise exception 'غير مصرح' using errcode='42501';end if;
select * into g from pg_gateways where id=_gateway and org_id=_org for update;
if g.id is null or not g.last_test_ok or g.last_payment_test_at is null or g.config->>'verification' not in ('query','hmac-sha256') or g.config->>'environment'<>'test' then raise exception 'يلزم اختبار الاتصال ودفعة متحقق منها قبل التفعيل';end if;
if _schools is null or _defaults is null or not (_defaults <@ _schools) or exists(select 1 from unnest(_schools) x where not exists(select 1 from schools where id=x and org_id=_org and is_active)) then raise exception 'مدرسة خارج النطاق';end if;
perform 1 from schools where id=any(_schools) order by id for update;
delete from pg_school_gateways where gateway_id=g.id;
foreach s in array _schools loop
if s=any(_defaults) then update pg_school_gateways set is_default=false where school_id=s and environment='test';end if;
if not s=any(_defaults) and not exists(select 1 from pg_school_gateways where school_id=s and is_default) then raise exception 'اختر بوابة افتراضية واحدة للمدرسة';end if;
insert into pg_school_gateways(school_id,gateway_id,org_id,environment,is_default) values(s,g.id,_org,'test',s=any(_defaults));end loop;
if exists(select 1 from pg_school_gateways a where a.org_id=_org and not exists(select 1 from pg_school_gateways b where b.school_id=a.school_id and b.is_default)) then raise exception 'اختر بوابة افتراضية للمدرسة';end if;
insert into pg_events(org_id,gateway_id,actor_id,event) values(_org,g.id,auth.uid(),'school_activation');end$$;
create function public.pg_begin(_student uuid,_obligation uuid,_amount numeric,_key uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare b sf_obligations;g pg_gateways;r pg_requests;begin
if auth.uid() is null or not coalesce(is_guardian_of(_student),false) then raise exception 'غير مصرح' using errcode='42501';end if;
select * into b from sf_obligations where id=_obligation and student_id=_student for update;
if b.id is null or b.status<>'pending' or not exists(select 1 from students st join schools s on s.id=st.school_id where st.id=_student and st.school_id=b.school_id and s.is_active and section_enabled(s.org_id,'finance')) then raise exception 'مستحق غير متاح';end if;
select * into r from pg_requests where guardian_id=auth.uid() and request_key=_key;
if r.id is not null then if r.student_id<>_student or r.obligation_id<>_obligation or r.amount<>_amount then raise exception 'إعادة محاولة مختلفة';end if;return jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end if;
if _key is null or _amount is null or _amount<=0 or _amount='NaN'::numeric or _amount<>round(_amount,2) or _amount>(_sf_balance(b.id)->>'remaining')::numeric then raise exception 'مبلغ غير صالح أو أكبر من المستحق';end if;
select gg.* into g from pg_gateways gg join pg_school_gateways s on s.gateway_id=gg.id and s.school_id=b.school_id and s.is_default where gg.last_test_ok and gg.last_payment_test_at is not null and gg.config->>'environment'='test';
if g.id is null then raise exception 'لا توجد بوابة دفع مفعّلة لهذه المدرسة';end if;
insert into pg_requests(org_id,school_id,student_id,obligation_id,gateway_id,gateway_revision,guardian_id,amount,request_key) values(b.org_id,b.school_id,_student,b.id,g.id,g.revision,auth.uid(),_amount,_key) returning * into r;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(b.org_id,g.id,r.id,auth.uid(),'payment_requested');
return jsonb_build_object('id',r.id,'gateway_id',g.id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end$$;
create function public.pg_request_get(_request uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare r pg_requests;begin select * into r from pg_requests where id=_request;if r.id is null or auth.uid() is null or not (r.guardian_id=auth.uid() and is_guardian_of(r.student_id) or is_org_owner(r.org_id)) then raise exception 'غير مصرح' using errcode='42501';end if;return to_jsonb(r);end$$;
create function public._pg_confirm(_request uuid,_status text,_transaction text,_reference text,_amount numeric,_currency text) returns jsonb language plpgsql security definer set search_path=public as $$declare r pg_requests;g pg_gateways;cid uuid;old_claims text:=current_setting('request.jwt.claims',true);old_sub text:=current_setting('request.jwt.claim.sub',true);begin
select * into r from pg_requests where id=_request for update;select * into g from pg_gateways where id=r.gateway_id;
if r.id is null or _reference is distinct from r.id::text or _transaction is distinct from r.transaction_id or _amount is distinct from r.amount or _currency is distinct from r.currency then raise exception 'بيانات التأكيد لا تطابق طلب الدفع';end if;
if r.status='paid' then return jsonb_build_object('status','paid','collection_id',r.collection_id,'duplicate',true);end if;
if r.status in ('failed','cancelled') then return jsonb_build_object('status',r.status);end if;
if _status not in ('pending','paid','failed','cancelled') then raise exception 'حالة غير صالحة';end if;
if _status='paid' then
perform set_config('request.jwt.claim.sub',g.configured_by::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g.configured_by,'role','authenticated')::text,true);
if not coalesce(is_org_owner(r.org_id),false) then raise exception 'مسؤول البوابة غير مخوّل';end if;
cid:=sf_collect(r.student_id,r.id,jsonb_build_object('method','electronic','paid_at',(now() at time zone 'Asia/Riyadh')::date,'ref',r.transaction_id,'notes','بوابة دفع اختبار — تحقق خادمي؛ ولي الأمر '||r.guardian_id::text,'allocations',jsonb_build_array(jsonb_build_object('obligation_id',r.obligation_id,'amount',r.amount))));
perform set_config('request.jwt.claims',coalesce(old_claims,''),true);perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
end if;
update pg_requests set status=_status,collection_id=cid where id=r.id;update pg_gateways set last_operation_at=now() where id=g.id;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(r.org_id,g.id,r.id,r.guardian_id,'verification_'||_status);
return jsonb_build_object('status',_status,'collection_id',cid,'duplicate',false);end$$;
revoke all on function public._pg_touch(),public._pg_save(uuid,uuid,uuid,jsonb,text),public._pg_confirm(uuid,text,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public._pg_touch(),public._pg_save(uuid,uuid,uuid,jsonb,text),public._pg_confirm(uuid,text,text,text,numeric,text) to service_role;
revoke all on function public.pg_list(uuid),public.pg_school_set(uuid,uuid,uuid[],uuid[]),public.pg_begin(uuid,uuid,numeric,uuid),public.pg_request_get(uuid) from public,anon;
grant execute on function public.pg_list(uuid),public.pg_school_set(uuid,uuid,uuid[],uuid[]),public.pg_begin(uuid,uuid,numeric,uuid),public.pg_request_get(uuid) to authenticated,service_role;