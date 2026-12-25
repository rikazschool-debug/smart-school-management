-- Dedicated VPS path. Nothing is enrolled or enabled by this migration.
-- These tables contain identifiers, never credentials, payer details, signed payloads or card data.
create table public.cpay_live_checks(
 gateway_id uuid not null references public.pg_gateways(id), revision int not null,
 proof_order bigint not null check(proof_order>0), checked_at timestamptz not null default now(),
 primary key(gateway_id,revision),unique(gateway_id,proof_order));
create table public.cpay_live_customers(
 gateway_id uuid not null references public.pg_gateways(id), guardian_id uuid not null,
 customer_no bigint generated always as identity unique, primary key(gateway_id,guardian_id));
create table public.cpay_live_orders(
 request_id uuid primary key references public.pg_requests(id), gateway_id uuid not null references public.pg_gateways(id),
 revision int not null, guid uuid not null unique default gen_random_uuid(), invoice text not null unique
 default upper(left(replace(gen_random_uuid()::text,'-',''),25)),
 order_id bigint check(order_id>0),transaction_id bigint check(transaction_id>0),
 unique(gateway_id,order_id),unique(gateway_id,transaction_id));
create table public.cpay_live_notices(
 gateway_id uuid not null references public.pg_gateways(id),guid uuid not null,
 request_id uuid not null references public.cpay_live_orders(request_id),
 body_hash text not null check(body_hash ~ '^[a-f0-9]{64}$'),result jsonb not null,
 created_at timestamptz not null default now(),primary key(gateway_id,guid));
alter table public.cpay_live_checks enable row level security;
alter table public.cpay_live_customers enable row level security;
alter table public.cpay_live_orders enable row level security;
alter table public.cpay_live_notices enable row level security;
revoke all on public.cpay_live_checks,public.cpay_live_customers,public.cpay_live_orders,public.cpay_live_notices from public,anon,authenticated,service_role;
revoke all on sequence public.cpay_live_customers_customer_no_seq from public,anon,authenticated,service_role;

-- Generic verifier remains unsupported. Only a signed provider inquiry recorded for this exact
-- credential revision by the private service can attest the profile for the dedicated adapter.
create or replace function public._cpay_profile_guard() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.org_id is distinct from old.org_id or new.config->>'provider' is distinct from 'cpay'
   or new.config->>'profile' is distinct from 'setup-v1' or new.config->>'environment' is distinct from 'production'
   or new.config->>'schoolId' is distinct from old.config->>'schoolId'
   or new.config->>'verification' is distinct from 'unsupported' or new.config->>'simulated' is distinct from 'false'
 then raise exception 'cpay_profile_locked'; end if;
 if new.config is distinct from old.config or new.credential_cipher is distinct from old.credential_cipher then
   if new.revision<=old.revision then raise exception 'cpay_stale'; end if;
   new.live_verified_revision:=null;new.last_payment_test_at:=null;new.last_test_ok:=false;
 end if;
 if (new.live_verified_revision is not null or new.last_payment_test_at is not null)
   and not exists(select 1 from public.cpay_live_checks a where a.gateway_id=new.id and a.revision=new.revision
     and new.live_verified_revision=a.revision and new.last_payment_test_at=a.checked_at)
 then raise exception 'cpay_profile_locked'; end if;
 return new;
end $$;

create function public._cpay_live_manage(_actor uuid,_gateway uuid,_org uuid,_school uuid,_revision int,_action text,_proof bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare g public.pg_gateways; pre text:=current_setting('request.jwt.claim.sub',true); claims text:=current_setting('request.jwt.claims',true); checked timestamptz;
begin
 perform set_config('request.jwt.claim.sub',_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
 if _actor is null or public.is_org_owner(_org) is not true or public.section_enabled(_org,'integrations') is not true then raise exception 'cpay_access';end if;
 perform set_config('request.jwt.claim.sub',coalesce(pre,''),true);
 perform set_config('request.jwt.claims',coalesce(claims,''),true);
 perform 1 from public.schools where id=_school and org_id=_org and (is_active or _action='disable') for update;
 if not found then raise exception 'cpay_scope';end if;
 select * into g from public.pg_gateways where id=_gateway and org_id=_org and revision=_revision and config->>'schoolId'=_school::text
   and config->>'profile'='setup-v1' and config->>'provider'='cpay' and config->>'environment'='production' for update;
 if not found then raise exception 'cpay_stale';end if;
 if _action='disable' then
   delete from public.pg_school_gateways where gateway_id=g.id and school_id=_school and org_id=_org and environment='production';
 elsif g.last_test_ok is not true or public.section_enabled(_org,'finance') is not true then raise exception 'cpay_unverified';
 elsif _action='attest' then
   if _proof is null or _proof<=0 or exists(select 1 from public.cpay_live_orders where gateway_id=g.id and order_id=_proof)
      or exists(select 1 from public.pg_school_gateways where gateway_id=g.id) then raise exception 'cpay_invalid_proof';end if;
   insert into public.cpay_live_checks(gateway_id,revision,proof_order) values(g.id,g.revision,_proof) returning checked_at into checked;
   update public.pg_gateways set live_verified_revision=g.revision,last_payment_test_at=checked where id=g.id;
 elsif _action='enable' then
   if g.live_verified_revision is distinct from g.revision or g.last_payment_test_at is null or not exists(
       select 1 from public.cpay_live_checks where gateway_id=g.id and revision=g.revision and checked_at=g.last_payment_test_at)
       or exists(select 1 from public.pg_school_gateways where school_id=_school and environment='production' and is_default)
     then raise exception 'cpay_activation_refused';end if;
   insert into public.pg_school_gateways(org_id,gateway_id,school_id,environment,is_default) values(_org,g.id,_school,'production',true);
 else raise exception 'cpay_invalid';end if;
 insert into public.pg_events(org_id,gateway_id,actor_id,event) values(_org,g.id,_actor,'cpay_live_'||_action);
 return true;
end$$;

-- Claim before any network I/O. A lost reply can never start a second PSP order.
create function public._cpay_live_checkout(_request uuid,_actor uuid,_step text,_guid uuid,_order bigint,_link text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.pg_requests; g public.pg_gateways; b public.cpay_live_orders; p public.guardians; n bigint;
begin
 select * into r from public.pg_requests where id=_request and guardian_id=_actor and status='pending' and currency='SAR' for update;
 if not found then raise exception 'cpay_request';end if;
 select * into g from public.pg_gateways where id=r.gateway_id and org_id=r.org_id and revision=r.gateway_revision
   and config->>'provider'='cpay' and config->>'profile'='setup-v1' and config->>'environment'='production'
   and config->>'schoolId'=r.school_id::text and last_test_ok and live_verified_revision=revision and last_payment_test_at is not null for update;
 if g.id is null or not exists(select 1 from public.pg_school_gateways l join public.schools s on s.id=l.school_id and s.org_id=l.org_id
    where l.org_id=r.org_id and l.school_id=r.school_id and l.gateway_id=g.id and l.is_default and l.environment='production' and s.is_active)
    or public.section_enabled(r.org_id,'integrations') is not true or public.section_enabled(r.org_id,'finance') is not true
    or not exists(select 1 from public.sf_obligations o where o.id=r.obligation_id and o.student_id=r.student_id and o.school_id=r.school_id
    and o.status='pending' and round((public._sf_balance(o.id)->>'remaining')::numeric,2)=r.amount)
    then raise exception 'cpay_scope'; end if;
 select a.* into p from public.guardians a join public.student_guardians sg on sg.guardian_id=a.id
    where a.user_id=_actor and sg.student_id=r.student_id and sg.can_follow and sg.verified and a.school_id=r.school_id and sg.school_id=r.school_id order by a.id limit 1;
 if p.id is null then raise exception 'cpay_guardian';end if;
 if _step='claim' and r.creation_state='new' and r.transaction_id is null then
    if nullif(btrim(p.email),'') is null or nullif(btrim(p.phone),'') is null then raise exception 'cpay_guardian_details';end if;
    insert into public.cpay_live_customers(gateway_id,guardian_id) values(g.id,r.guardian_id) on conflict do nothing;
    select customer_no into strict n from public.cpay_live_customers where gateway_id=g.id and guardian_id=r.guardian_id;
    insert into public.cpay_live_orders(request_id,gateway_id,revision) values(r.id,g.id,g.revision) returning * into b;
    update public.pg_requests set creation_state='creating' where id=r.id;
    insert into public.pg_events(org_id,gateway_id,request_id,actor_id,event) values(r.org_id,g.id,r.id,_actor,'cpay_checkout_claimed');
    return jsonb_build_object('guid',b.guid,'invoice',b.invoice,'userId',n,'email',p.email,'phone',p.phone,'name',p.full_name);
 end if;
 select * into b from public.cpay_live_orders where request_id=r.id and (guid=_guid or _step='existing') and gateway_id=g.id and revision=g.revision for update;
 if b.request_id is null then raise exception 'cpay_stale';end if;
 if _step='existing' and r.creation_state='ready' and r.transaction_id=b.order_id::text then return to_jsonb(r.checkout_url); end if;
 if r.creation_state is distinct from 'creating' or b.order_id is not null or r.transaction_id is not null then raise exception 'cpay_replay';end if;
 if _step='check' then return 'true'::jsonb;end if;
 if _step is distinct from 'commit' or _order is null or _order<=0 or _link is null or _link!~'^https://' or length(_link)>2048
   or exists(select 1 from public.cpay_live_checks where gateway_id=g.id and proof_order=_order) then raise exception 'cpay_binding';end if;
 update public.cpay_live_orders set order_id=_order where request_id=r.id;
 update public.pg_requests set transaction_id=_order::text,checkout_url=_link,creation_state='ready' where id=r.id;
 insert into public.pg_events(org_id,gateway_id,request_id,actor_id,event) values(r.org_id,g.id,r.id,_actor,'cpay_checkout_bound');
 return 'true'::jsonb;
end$$;

-- A redirect is never an accounting authority. Only matched signed Inquiry data reaches settlement.
create function public._cpay_live_result(_gateway uuid,_revision int,_merchant bigint,_product bigint,_invoice text,
 _guid uuid,_hash text,_order bigint,_transaction bigint,_status int,_due numeric,_paid numeric)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare b public.cpay_live_orders; r public.pg_requests; n public.cpay_live_notices; result jsonb; label text;
begin
 perform pg_advisory_xact_lock(hashtextextended(_gateway::text||':'||_guid::text,0));
 select * into b from public.cpay_live_orders where gateway_id=_gateway and revision=_revision and invoice=_invoice;
 if b.order_id is null or _guid is null or _hash is null or _hash!~'^[a-f0-9]{64}$' then raise exception 'cpay_binding';end if;
 select * into r from public.pg_requests where id=b.request_id and gateway_id=_gateway and gateway_revision=_revision
   and transaction_id=b.order_id::text and creation_state='ready' and currency='SAR' for update;
 if r.id is null or not exists(select 1 from public.pg_gateways g join public.schools s on s.org_id=g.org_id
    where g.id=_gateway and g.org_id=r.org_id and g.revision=_revision and g.live_verified_revision=g.revision
      and g.config->>'provider'='cpay' and g.config->>'profile'='setup-v1' and g.config->>'environment'='production'
      and s.id=r.school_id and g.config->>'schoolId'=r.school_id::text and g.config->>'merchantId'=_merchant::text
      and g.config->>'productId'=_product::text and s.is_active)
    or r.amount is distinct from _due or public.section_enabled(r.org_id,'finance') is not true
    or public.section_enabled(r.org_id,'integrations') is not true then raise exception 'cpay_scope';end if;
 select * into n from public.cpay_live_notices where gateway_id=_gateway and guid=_guid;
 if n.guid is not null then
   if n.body_hash is distinct from _hash or n.request_id<>r.id then raise exception 'cpay_conflicting_replay';end if;
   return jsonb_build_object('replay',n.result||jsonb_build_object('duplicate',true));
 end if;
 if _order is null then return jsonb_build_object('order',b.order_id);end if;
 if _order is distinct from b.order_id or _transaction is null or _transaction<=0 or _paid is null or _paid<0 or _paid>_due
    or (_status=10 and _paid is distinct from _due) then raise exception 'cpay_mismatch';end if;
 label:=case _status when 3 then 'approved' when 4 then 'rejected' when 7 then 'refunded' when 10 then 'paid' when 13 then 'partially_refunded' when 14 then 'not_paid' end;
 if label is null then raise exception 'cpay_status';end if;
 if label='paid' then
   if b.transaction_id is not null and b.transaction_id is distinct from _transaction then raise exception 'cpay_duplicate_payment';end if;
   if r.status<>'paid' and not exists(select 1 from public.sf_obligations o where o.id=r.obligation_id and o.school_id=r.school_id
     and o.student_id=r.student_id and o.status='pending' and round((public._sf_balance(o.id)->>'remaining')::numeric,2)=r.amount for update)
     then raise exception 'cpay_balance_changed';end if;
   update public.cpay_live_orders set transaction_id=_transaction where request_id=r.id;
   result:=public._pg_confirm_live(r.id,'paid',b.order_id::text,r.id::text,r.amount,'SAR');
   if result->>'status' is distinct from 'paid' or nullif(result->>'collection_id','') is null then raise exception 'cpay_receipt_missing';end if;
 else
   -- Refunds, partial payments and ambiguous results are recorded for accountant review. Never reverse automatically.
   result:=jsonb_build_object('status',label,'review',true);
 end if;
 insert into public.cpay_live_notices(gateway_id,guid,request_id,body_hash,result) values(_gateway,_guid,r.id,_hash,result);
 insert into public.pg_events(org_id,gateway_id,request_id,event) values(r.org_id,_gateway,r.id,'cpay_inquiry_'||label);
 return jsonb_build_object('replay',result);
end$$;
revoke all on function public._cpay_live_manage(uuid,uuid,uuid,uuid,int,text,bigint), public._cpay_live_checkout(uuid,uuid,text,uuid,bigint,text),
 public._cpay_live_result(uuid,int,bigint,bigint,text,uuid,text,bigint,bigint,int,numeric,numeric) from public,anon,authenticated;
grant execute on function public._cpay_live_manage(uuid,uuid,uuid,uuid,int,text,bigint), public._cpay_live_checkout(uuid,uuid,text,uuid,bigint,text),
 public._cpay_live_result(uuid,int,bigint,bigint,text,uuid,text,bigint,bigint,int,numeric,numeric) to service_role;

-- Only private live profiles for this owner. Never return checkout links or encrypted fields.
CREATE OR REPLACE FUNCTION public._cpay_workspace_read(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(is_org_owner(_org),false) OR NOT section_enabled(_org,'integrations') THEN
    RAISE EXCEPTION 'غير مصرح' USING errcode='42501';
  END IF;
  RETURN jsonb_build_object(
    'gateways',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',g.id,'config',jsonb_build_object('name',g.config->>'name','environment',g.config->>'environment',
        'baseUrl','','signatureProfile',g.config->>'signatureProfile','receiverOrigin',g.config->>'receiverOrigin'),
      'revision',g.revision,'last_test_at',g.last_test_at,'last_test_ok',g.last_test_ok,
      'last_payment_test_at',g.last_payment_test_at,'last_error',g.last_error,'last_operation_at',g.last_operation_at,
      'created_at',g.created_at,
      'merchants',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'merchant_id',(g.config->>'merchantId')::bigint,'product_id',(g.config->>'productId')::bigint,'school_id',s.id,
        'school_name',s.name,'school_kind',s.kind,'merchant_name',null,'merchant_email',null,'merchant_phone',null,'updated_at',g.updated_at,
        'active',coalesce(p.is_default,false),'default',coalesce(p.is_default,false)))
        FROM schools s LEFT JOIN pg_school_gateways p ON p.org_id=s.org_id AND p.gateway_id=g.id AND p.school_id=s.id AND p.environment='production'
        WHERE s.org_id=g.org_id AND s.id::text=g.config->>'schoolId'),'[]')
    ) ORDER BY g.created_at DESC) FROM pg_gateways g WHERE g.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' ),'[]'),
    'schools',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind) ORDER BY s.name)
      FROM schools s WHERE s.org_id=_org AND s.is_active),'[]'),
    'counts',jsonb_build_object(
      'total',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1'),
      'paid',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' AND r.status='paid'),
      'pending',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' AND r.status='pending'),
      'failed',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' AND r.status IN('failed','cancelled')),
      'matched',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' AND r.status='paid' AND r.collection_id IS NOT NULL)
    ),
    'operations',coalesce((SELECT jsonb_agg(q.x ORDER BY q.created_at DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'school_id',r.school_id,'school_name',sc.name,
        'student_id',st.id,'student_name',st.full_name,'student_number',coalesce(st.csmart_no,st.student_no),
        'obligation_id',r.obligation_id,'fee_kind',f.kind,'amount',r.amount,'currency',r.currency,'status',r.status,
        'provider_status',cn.provider_status,
        'transaction_id',r.transaction_id,'checkout_url',null,'collection_id',r.collection_id,
        'created_at',r.created_at,'updated_at',r.updated_at,'invoice_no',o.invoice,'order_id',o.order_id,
        'merchant_id',(g.config->>'merchantId')::bigint,'cpay_transaction_id',o.transaction_id) AS x, r.created_at
      FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id JOIN schools sc ON sc.id=r.school_id AND sc.org_id=r.org_id
      JOIN students st ON st.id=r.student_id AND st.school_id=r.school_id JOIN sf_obligations f ON f.id=r.obligation_id AND f.student_id=st.id AND f.school_id=r.school_id
      LEFT JOIN cpay_live_orders o ON o.request_id=r.id AND o.gateway_id=r.gateway_id
      LEFT JOIN LATERAL (SELECT n.result->>'status' AS provider_status FROM cpay_live_notices n WHERE n.request_id=r.id AND n.gateway_id=g.id ORDER BY n.created_at DESC LIMIT 1) cn ON true
      WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' ORDER BY r.created_at DESC LIMIT 500
    ) q),'[]'),
    'notifications',coalesce((SELECT jsonb_agg(jsonb_build_object('guid',n.guid,'request_id',n.request_id,
      'gateway_id',n.gateway_id,'status',n.result->>'status','duplicate',coalesce((n.result->>'duplicate')::boolean,false),
      'created_at',n.created_at) ORDER BY n.created_at DESC) FROM (SELECT i.* FROM public.cpay_live_notices i
      JOIN pg_gateways g ON g.id=i.gateway_id WHERE g.org_id=_org AND g.config->>'provider'='cpay' AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' ORDER BY i.created_at DESC LIMIT 500) n),'[]'),
    'events',coalesce((SELECT jsonb_agg(q.x ORDER BY q.created_at DESC) FROM (
      SELECT jsonb_build_object('id',e.id,'event',e.event,'request_id',e.request_id,'gateway_id',e.gateway_id,
        'actor',coalesce(p.full_name,'النظام'),'created_at',e.created_at) AS x, e.created_at
      FROM pg_events e JOIN pg_gateways g ON g.id=e.gateway_id LEFT JOIN profiles p ON p.id=e.actor_id
      WHERE e.org_id=_org AND g.config->>'provider'='cpay' AND g.org_id=_org AND g.config->>'environment'='production' AND g.config->>'profile'='setup-v1' ORDER BY e.created_at DESC LIMIT 500
    ) q),'[]')
  );
END $$;
