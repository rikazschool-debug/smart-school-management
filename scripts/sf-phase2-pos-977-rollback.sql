-- One isolated 1000/20/3/977 POS acceptance cycle. Every fixture rolls back; no provider operation is staged or sent.
begin;
do $$
declare
  actor uuid;
  student uuid;
  school uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  org uuid := 'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074';
  connection uuid := 'b95a27b8-6adc-4f04-b752-1b8e1d7850f5';
  outlet uuid := '2ae3f538-960c-4b96-8a8e-c342604ed678';
  method uuid := '6e43a38e-b75b-4f05-aea1-89d68e22ed9b';
  year uuid;
  obligation uuid;
  collection uuid;
  settlement uuid;
  repeated jsonb;
  payload jsonb;
  operations_before bigint;
  balance_before jsonb;
  balance_after jsonb;
  line_count integer;
  account_amount numeric;
begin
  select m.user_id into actor from public.memberships m where m.org_id=org and m.role='org_owner' and m.is_active order by m.created_at limit 1;
  select s.id into student from public.students s where s.school_id=school and s.is_synthetic order by s.full_name limit 1;
  select f.year_id into year from public.sf_extra_fees f where f.id='d705a876-1d6b-4265-96ee-0052e4d3cb33';
  if actor is null or student is null or year is null then raise exception 'isolated fixture source missing'; end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor)::text,true);
  select count(*) into operations_before from public.wf_operations where connection_id=connection;

  insert into public.sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot,due_date)
  values(student,school,year,2,'extra:d705a876-1d6b-4265-96ee-0052e4d3cb33',1000,1000,'pending','{"synthetic_acceptance":"POS-977"}','2099-01-03')
  returning id into obligation;
  insert into public.sf_pos_tariffs(org_id,outlet_id,method_id,fee_pct,fee_fixed,vat_pct,starts,created_by)
  values(org,outlet,method,0,20,15,'2099-01-03',actor);
  collection := public.sf_collect(student,gen_random_uuid(),jsonb_build_object('method','mada','paid_at','2099-01-03','outlet_id',outlet,'method_id',method,'allocations',jsonb_build_array(jsonb_build_object('obligation_id',obligation,'amount',1000))));
  balance_before := public._sf_balance(obligation);
  if (balance_before->>'recorded')::numeric <> 1000 or (balance_before->>'remaining')::numeric <> 0 or (balance_before->>'credit')::numeric <> 0 then
    raise exception 'student was not paid exactly 1000: %',balance_before;
  end if;

  settlement := (public.sf_pos_settle(outlet,'2099-01-03','SYN-POS-977','SYN-VAT-977',true,null,null,null,true)->>'id')::uuid;
  repeated := public.sf_pos_settle(outlet,'2099-01-03',_save=>true);
  if repeated->>'existing' <> 'true' or (repeated->>'id')::uuid <> settlement then raise exception 'settlement replay changed identity'; end if;
  payload := public._sf_pos_settlement_payload(settlement,connection);
  if payload->>'ok' <> 'true' then raise exception 'settlement payload blocked: %',payload->'issues'; end if;
  if (select count(*) from public.sf_pos_settlements where outlet_id=outlet and day='2099-01-03') <> 1 then raise exception 'duplicate settlement'; end if;
  if (select gross<>1000 or fee<>20 or fee_vat<>3 or net<>977 or diff_status<>'none' from public.sf_pos_settlements where id=settlement) then raise exception '1000/20/3/977 not retained: %',(select to_jsonb(s) from public.sf_pos_settlements s where s.id=settlement); end if;
  if payload#>>'{payload,_pos_settlement,gross}' <> '1000.00' or payload#>>'{payload,_pos_settlement,net}' <> '977.00' then raise exception 'settlement amounts missing from worker payload'; end if;
  if payload#>>'{tax_return,input_vat}' <> '3.00' or payload#>>'{tax_return,included}' <> 'true' then raise exception 'documented input VAT not preserved'; end if;

  select count(*) into line_count from jsonb_array_elements(payload#>'{payload,line_items}') x join public.wf_reference r on r.connection_id=connection and r.resource='accounts' and r.external_id=x.value->>'account' and r.removed_at is null where r.payload->>'account_code'='116' and (x.value->>'amount')::numeric=-23;
  if line_count<>1 then raise exception 'account116 does not carry exactly -23'; end if;
  select count(*) into line_count from jsonb_array_elements(payload#>'{payload,line_items}') x join public.wf_reference r on r.connection_id=connection and r.resource='accounts' and r.external_id=x.value->>'account' and r.removed_at is null where r.payload->>'account_code'='525' and (x.value->>'amount')::numeric=20;
  if line_count<>1 then raise exception 'account525 does not carry exactly +20'; end if;
  select count(*) into line_count from jsonb_array_elements(payload#>'{payload,line_items}') x join public.wf_reference r on r.connection_id=connection and r.resource='accounts' and r.external_id=x.value->>'account' and r.removed_at is null where r.payload->>'account_code'='218' and (x.value->>'amount')::numeric=3;
  if line_count<>1 then raise exception 'account218 does not carry exactly +3'; end if;
  select coalesce(sum((x.value->>'amount')::numeric),999) into account_amount from jsonb_array_elements(payload#>'{payload,line_items}') x;
  if account_amount<>0 then raise exception 'unbalanced settlement journal'; end if;

  balance_after := public._sf_balance(obligation);
  if balance_after<>balance_before then raise exception 'settlement changed student balance'; end if;
  if (select count(*) from public.sf_collections where id=collection)<>1 or (select count(*) from public.sf_receipts where collection_id=collection)<>1 then raise exception 'collection/receipt duplicated'; end if;
  if (select count(*) from public.wf_operations where connection_id=connection)<>operations_before then raise exception 'provider operation was staged'; end if;
  if (select financial_posting_enabled from public.wf_connections where id=connection) then raise exception 'general posting enabled'; end if;

  drop table if exists pg_temp.qa977_result;
  create temporary table qa977_result as
  select 'PASS'::text status,collection,obligation,settlement,balance_after->>'recorded' student_paid,balance_after->>'remaining' student_remaining,
    (select gross from public.sf_pos_settlements where id=settlement) gross,
    (select fee from public.sf_pos_settlements where id=settlement) commission,
    (select fee_vat from public.sf_pos_settlements where id=settlement) commission_vat,
    (select net from public.sf_pos_settlements where id=settlement) bank_settlement,
    payload#>'{payload,line_items}' journal_lines,0 provider_writes;
end $$;
select * from qa977_result;
rollback;
