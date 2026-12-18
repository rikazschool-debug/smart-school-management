-- A queued sync row whose organization, section or read approval is no longer valid is deferred alone;
-- it must not block valid connections behind it.
CREATE OR REPLACE FUNCTION public._wf_sync_claim()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  q public.wf_sync_queue;
  c public.wf_connections;
  a jsonb;
  l uuid;
  resources text[];
begin
  for q in
    select q0.*
    from public.wf_sync_queue q0
    join public.wf_connections c0 on c0.id=q0.connection_id
    where q0.next_attempt_at<=now()
      and q0.attempts<8
      and (q0.lease_until is null or q0.lease_until<now())
      and c0.status='connected'
    order by q0.requested_at
    for update of q0 skip locked
  loop
    select * into c from public.wf_connections where id=q.connection_id for update;
    begin
      a:=public._wf_read_check((c.read_approval->>'approvedBy')::uuid,c.id,c.revision,c.wafeq_organization_id,'organization','manage');
    exception when others then
      update public.wf_sync_queue
      set lease=null,
          lease_until=null,
          attempts=least(8,attempts+1),
          last_error='read_authority_unavailable',
          next_attempt_at=case when attempts+1>=8 then 'infinity'::timestamptz else now()+make_interval(secs=>least(3600,60*(attempts+1))) end
      where connection_id=q.connection_id;
      continue;
    end;
    select coalesce(array_agg(x),'{}') into resources
    from jsonb_array_elements_text(a->'resources') x
    where x in ('organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals');
    l:=gen_random_uuid();
    update public.wf_sync_queue
    set lease=l,lease_until=now()+interval '2 minutes',attempts=attempts+1,last_run_at=now(),actor=(a->>'approvedBy')::uuid
    where connection_id=q.connection_id;
    return jsonb_build_object('connection',c.id,'org',c.org_id,'actor',(a->>'approvedBy')::uuid,'revision',c.revision,'approval',a->>'id','resources',to_jsonb(resources),'lease',l,'attempts',q.attempts+1);
  end loop;
  return null;
end
$function$;

REVOKE ALL ON FUNCTION public._wf_sync_claim() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._wf_sync_claim() TO service_role;