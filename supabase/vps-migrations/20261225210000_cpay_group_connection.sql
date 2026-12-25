-- Production overlay only. No secrets from the shared schema. No initial rows or activation.
create table public.cpay_group_connections(
 org_id uuid primary key references public.organizations(id),
 product_id bigint not null check(product_id between 1 and 9007199254740991),
 credential_cipher text not null check(length(credential_cipher) between 40 and 250000),
 revision integer not null check(revision>0),
 tested_at timestamptz, test_ok boolean not null default false,
 probe uuid, probe_at timestamptz, probe_actor uuid
);
alter table public.cpay_group_connections enable row level security;
revoke all on public.cpay_group_connections from public,anon,authenticated,service_role;

-- Server-only. Owner, section, stale revision and actor-bound probe checks are repeated here.
create function public._cpay_group_admin(_actor uuid,_org uuid,_action text,_revision int,
 _product bigint default null,_cipher text default null,_probe uuid default null,
 _school uuid default null,_merchant bigint default null,_school_revision int default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 c public.cpay_group_connections;
 g public.pg_gateways;
 previous_sub text:=current_setting('request.jwt.claim.sub',true);
 previous_claims text:=current_setting('request.jwt.claims',true);
 result jsonb;
begin
 if _actor is null or _org is null or _action is null or _action not in ('read','save','start','success','failure','bind') then raise exception 'cpay_invalid'; end if;
 perform set_config('request.jwt.claim.sub',_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
 if public.is_org_owner(_org) is not true or public.section_enabled(_org,'integrations') is not true then
   raise exception 'cpay_access' using errcode='42501'; end if;
 perform set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
 perform set_config('request.jwt.claims',coalesce(previous_claims,''),true);
 if _action='read' then
   return jsonb_build_object('connection',(select jsonb_build_object('productId',product_id,'revision',revision,
     'cipher',credential_cipher,'testedAt',tested_at,'ok',test_ok) from public.cpay_group_connections where org_id=_org),
     'events',coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select e.id,e.event,e.created_at,coalesce(p.full_name,'—') as actor from public.pg_events e left join public.profiles p on p.id=e.actor_id where e.org_id=_org and e.gateway_id is null
         and e.event in ('cpay_group_save','cpay_group_start','cpay_group_success','cpay_group_failure')
        order by e.created_at desc limit 100) x),'[]'::jsonb));
 end if;
 perform pg_advisory_xact_lock(hashtextextended('cpay-group:'||_org::text,0));
 select * into c from public.cpay_group_connections where org_id=_org for update;
 if coalesce(c.revision,0) is distinct from _revision or (c.org_id is null and _action<>'save') then raise exception 'cpay_stale'; end if;
 if _action='save' then
   if c.org_id is not null and c.product_id is distinct from _product then raise exception 'cpay_product_locked';end if;
   for g in select * from public.pg_gateways where org_id=_org and config->>'provider'='cpay'
    and config->>'profile'='setup-v1' and config->>'environment'='production' order by id for update loop
     if c.org_id is null or (g.config->>'productId')::bigint is distinct from _product then raise exception 'cpay_existing_profiles';end if;
     if exists(select 1 from public.pg_school_gateways where gateway_id=g.id)
       or exists(select 1 from public.pg_requests where gateway_id=g.id and status='pending') then raise exception 'cpay_in_use';end if;
     update public.pg_gateways set revision=revision+1,last_test_at=null,last_test_ok=false,last_error=null,
       live_verified_revision=null,last_payment_test_at=null where id=g.id;
   end loop;
   insert into public.cpay_group_connections(org_id,product_id,credential_cipher,revision)
    values(_org,_product,_cipher,1) on conflict(org_id) do update set credential_cipher=excluded.credential_cipher,
    revision=cpay_group_connections.revision+1,test_ok=false,tested_at=null,probe=null,probe_at=null,probe_actor=null returning * into c;
 elsif _action='bind' then
   if _product is distinct from c.product_id then raise exception 'cpay_product_locked';end if;
   perform 1 from public.schools where id=_school and org_id=_org and is_active for update;
   if not found then raise exception 'cpay_scope' using errcode='42501'; end if;
   select * into g from public.pg_gateways where org_id=_org and config->>'schoolId'=_school::text
    and config->>'provider'='cpay' and config->>'profile'='setup-v1' and config->>'environment'='production' for update;
   if g.id is not null then
     if exists(select 1 from public.pg_school_gateways where gateway_id=g.id)
       or exists(select 1 from public.pg_requests where gateway_id=g.id and status='pending') then raise exception 'cpay_in_use';end if;
     update public.pg_gateways set live_verified_revision=null,last_payment_test_at=null where id=g.id;
   end if;
   result:=public._cpay_merchant_setup(_actor,_org,_school,_school_revision,'save',_merchant,_product,_cipher);
   -- Product authentication is shared. Each gateway still requires its own signed payment proof.
   update public.pg_gateways set last_test_ok=c.test_ok,last_test_at=c.tested_at where id=(result->>'id')::uuid;
   return result;
 elsif _action='start' then
   if c.probe_at>clock_timestamp()-interval '60 seconds' then raise exception 'cpay_wait';end if;
   update public.cpay_group_connections set probe=gen_random_uuid(),probe_at=clock_timestamp(),probe_actor=_actor
    where org_id=_org returning * into c;
 else
   if _probe is null or _probe is distinct from c.probe or _actor is distinct from c.probe_actor
     or c.probe_at is null or c.probe_at<clock_timestamp()-interval '45 seconds' then raise exception 'cpay_stale';end if;
   update public.cpay_group_connections set test_ok=(_action='success'),tested_at=clock_timestamp(),probe=null,probe_actor=null
     where org_id=_org returning * into c;
   update public.pg_gateways set last_test_ok=c.test_ok,last_test_at=c.tested_at,
     last_error=case when c.test_ok then null else 'authentication_failed' end
     where org_id=_org and config->>'provider'='cpay' and config->>'profile'='setup-v1'
     and config->>'environment'='production' and config->>'productId'=c.product_id::text;
 end if;
 insert into public.pg_events(org_id,actor_id,event,details) values(_org,_actor,'cpay_group_'||_action,
  jsonb_build_object('revision',c.revision));
 return jsonb_build_object('revision',c.revision,'probe',c.probe);
end $$;
-- No browser access. Only the server's verified merchant path can retrieve a bound product.
create function public._cpay_group_runtime(_org uuid,_gateway uuid,_revision integer)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('productId',c.product_id,'revision',c.revision,'cipher',c.credential_cipher,
 'testedAt',c.tested_at,'ok',c.test_ok)
 from public.cpay_group_connections c join public.pg_gateways g on g.org_id=c.org_id
 where c.org_id=_org and g.id=_gateway and g.revision=_revision and g.live_verified_revision=g.revision
 and g.last_payment_test_at is not null and g.config->>'provider'='cpay' and g.config->>'profile'='setup-v1'
 and g.config->>'environment'='production' and g.config->>'productId'=c.product_id::text
$$;
revoke all on function public._cpay_group_admin(uuid,uuid,text,int,bigint,text,uuid,uuid,bigint,int),
 public._cpay_group_runtime(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public._cpay_group_admin(uuid,uuid,text,int,bigint,text,uuid,uuid,bigint,int),
 public._cpay_group_runtime(uuid,uuid,int) to service_role;
