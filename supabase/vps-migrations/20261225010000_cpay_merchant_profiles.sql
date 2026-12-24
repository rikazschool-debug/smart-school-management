-- VPS only. Profile metadata stays on the existing gateway. No enrollment, collection or outbound job.
create unique index pg_cpay_setup_by_school on public.pg_gateways(org_id,(config->>'schoolId'))
where config->>'provider'='cpay' and config->>'environment'='production' and config->>'profile'='setup-v1';
create unique index pg_cpay_setup_by_merchant on public.pg_gateways((config->>'merchantId'))
where config->>'provider'='cpay' and config->>'environment'='production' and config->>'profile'='setup-v1';


-- Keep a dedicated profile out of the editable generic gateway path, including stale clients.
create function public._cpay_profile_guard() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.org_id is distinct from old.org_id or new.config->>'provider' is distinct from 'cpay'
   or new.config->>'profile' is distinct from 'setup-v1' or new.config->>'environment' is distinct from 'production'
   or new.config->>'schoolId' is distinct from old.config->>'schoolId'
   or new.config->>'verification' is distinct from 'unsupported'
   or new.live_verified_revision is not null or new.last_payment_test_at is not null
 then raise exception 'cpay_profile_locked'; end if;
 return new;
end $$;
revoke all on function public._cpay_profile_guard() from public,anon,authenticated;
create trigger cpay_profile_guard before update on public.pg_gateways for each row
when(old.config->>'provider'='cpay' and old.config->>'profile'='setup-v1' and old.config->>'environment'='production')
execute function public._cpay_profile_guard();
create function public._cpay_merchant_setup(_actor uuid,_org uuid,_school uuid,_revision integer,
 _action text,_merchant bigint,_product bigint,_cipher text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 g public.pg_gateways;
 v_config jsonb;
 v_event text;
 prior_sub text:=current_setting('request.jwt.claim.sub',true);
 prior_claims text:=current_setting('request.jwt.claims',true);
begin
 if _actor is null or _org is null or _school is null or _revision is null or _revision<0
 or _action is null or _action not in ('save','probe','passed','failed') then raise exception 'cpay_invalid'; end if;
 perform set_config('request.jwt.claim.sub',_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
 if public.is_org_owner(_org) is not true or public.section_enabled(_org,'integrations') is not true
 then raise exception 'cpay_access' using errcode='42501'; end if;
 perform 1 from public.schools where org_id=_org and id=_school and is_active for share;
 if not found then raise exception 'cpay_scope' using errcode='42501'; end if;
 perform set_config('request.jwt.claims',coalesce(prior_claims,''),true);
 perform set_config('request.jwt.claim.sub',coalesce(prior_sub,''),true);
 select * into g from public.pg_gateways where org_id=_org and config->>'schoolId'=_school::text
 and config->>'environment'='production' and config->>'provider'='cpay' and config->>'profile'='setup-v1' for update;
 if coalesce(g.revision,0)<>_revision or (g.id is null and _action<>'save') then raise exception 'cpay_stale'; end if;
 if g.id is not null and (g.config->>'verification' is distinct from 'unsupported' or g.live_verified_revision is not null
 or exists(select 1 from public.pg_school_gateways where gateway_id=g.id)
 or exists(select 1 from public.pg_requests where gateway_id=g.id and status='pending')) then raise exception 'cpay_in_use'; end if;
 if _action='save' then
   if _merchant is null or _product is null or _merchant not between 1 and 9007199254740991 or _product not between 1 and 9007199254740991
   or coalesce(length(_cipher),0) not between 40 and 250000 then raise exception 'cpay_invalid';end if;
   v_config:=jsonb_build_object('name','C-Pay','provider','cpay','environment','production','profile','setup-v1',
      'verification','unsupported','simulated',false,'schoolId',_school,'merchantId',_merchant,'productId',_product);
   if g.id is null then
     insert into public.pg_gateways(org_id,config,credential_cipher,configured_by)
       values(_org,v_config,_cipher,_actor) returning * into g;
   else
     update public.pg_gateways set config=v_config,credential_cipher=_cipher,configured_by=_actor,
       revision=revision+1,last_test_ok=false,last_test_at=null,last_error=null,last_payment_test_at=null
       where id=g.id returning * into g;
   end if;
   v_event:='cpay_profile_saved';
 elsif _action='probe' then
   if exists(select 1 from public.pg_events where gateway_id=g.id and event='cpay_probe_started'
       and created_at>now()-interval '60 seconds') then raise exception 'cpay_wait'; end if;
   v_event:='cpay_probe_started';
 else
   if (select event from public.pg_events where gateway_id=g.id and created_at>now()-interval '45 seconds'
      order by created_at desc limit 1) is distinct from 'cpay_probe_started' then raise exception 'cpay_stale'; end if;
   update public.pg_gateways set last_test_at=now(),last_test_ok=(_action='passed'),
    last_error=case when _action='failed' then 'authentication_failed' end where id=g.id returning * into g;
   v_event:=case when _action='passed' then 'cpay_probe_passed' else 'cpay_probe_failed' end;
 end if;
 insert into public.pg_events(org_id,gateway_id,actor_id,event,details)
   values(_org,g.id,_actor,v_event,jsonb_build_object('school',_school,'revision',g.revision));
 return jsonb_build_object('id',g.id,'revision',g.revision);
end $$;
revoke all on function public._cpay_merchant_setup(uuid,uuid,uuid,integer,text,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public._cpay_merchant_setup(uuid,uuid,uuid,integer,text,bigint,bigint,text) to service_role;
