begin;
create function pg_temp.assert(ok boolean,label text) returns void language plpgsql as $$begin if not coalesce(ok,false) then raise exception 'FAILED: %',label; end if; raise notice 'PASS: %',label; end$$;
create function pg_temp.terminal_refusal(op uuid) returns boolean language plpgsql as $$begin perform _wf_fin_claim('d3e704be-32b4-4cce-9b8b-7e459d143783','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','b95a27b8-6adc-4f04-b752-1b8e1d7850f5',op);return false;exception when others then return SQLERRM='operation_terminal_failure';end$$;
select set_config('request.jwt.claim.sub','d3e704be-32b4-4cce-9b8b-7e459d143783',true);
select id op from wf_operations where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and operation='payment.create' order by id limit 1 \gset
update wf_operations set state='failed',last_error='dead_letter',attempts=1 where id=:'op';
select pg_temp.assert(pg_temp.terminal_refusal(:'op'),'terminal refusal cannot be reclaimed even before general activation');
select pg_temp.assert((select attempts=1 and state='failed' from wf_operations where id=:'op'),'terminal refusal does not increment attempts');
insert into sf_pos_settlements(org_id,outlet_id,school_id,day,txn_count,gross,fee,fee_vat,net,bank_ref,fee_doc_ref,fee_vat_recoverable,created_by,diff_status) values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','2ae3f538-960c-4b96-8a8e-c342604ed678','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',current_date,2,400,3.20,0.48,396.32,'SYN-PHASE2-CURRENT-POS',null,false,'d3e704be-32b4-4cce-9b8b-7e459d143783','none') returning id ps \gset
select _sf_pos_settlement_payload(:'ps','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') p \gset
select pg_temp.assert((:'p'::jsonb)#>>'{tax_return,input_vat}'='0' and (:'p'::jsonb)#>>'{tax_return,included}'='false','new400 settlement claims no VAT without documentary evidence');
update sf_pos_settlements set fee_vat_recoverable=true,fee_doc_ref='SYN-DOCUMENT-NOT-REAL' where id=:'ps';
select _sf_pos_settlement_payload(:'ps','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') p \gset
select pg_temp.assert((:'p'::jsonb)->>'ok'='true' and ((:'p'::jsonb)#>>'{tax_return,input_vat}')::numeric=0.48,'documented new400 settlement uses approved purchase VAT of0.48');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements((:'p'::jsonb)#>'{payload,line_items}') x join wf_reference r on r.external_id=x.value->>'account' and r.connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and r.resource='accounts' where r.payload->>'account_code'='218' and (x.value->>'amount')::numeric=0.48),'account218 carries precisely0.48 input VAT');
select pg_temp.assert((select sum((x.value->>'amount')::numeric)=0 from jsonb_array_elements((:'p'::jsonb)#>'{payload,line_items}') x),'new settlement journal balances');
select pg_temp.assert((_wf_source('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','sf_pos_settlements',:'ps')->>'gross')::numeric=400,'actual worker source exposes saved settlement amounts');
select pg_temp.assert((select not financial_posting_enabled from wf_connections where id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'),'general posting remains disabled during terminal and tax checks');
select _wf_stage_preview('d3e704be-32b4-4cce-9b8b-7e459d143783','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','sf_pos_settlements',:'ps',encode(extensions.digest(_wf_source('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','sf_pos_settlements',:'ps')::text,'sha256'),'hex'),'journal.create',(:'p'::jsonb)->'payload',_wf_snapshot('b95a27b8-6adc-4f04-b752-1b8e1d7850f5',_wf_source('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','sf_pos_settlements',:'ps'))) staged_pos \gset
select pg_temp.assert((select state='blocked' and attempts=0 from wf_operations where id=:'staged_pos'),'settlement stages through actual engine without send');
select pg_temp.assert(_wf_stage_preview('d3e704be-32b4-4cce-9b8b-7e459d143783','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','sf_pos_settlements',:'ps',encode(extensions.digest(_wf_source('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','sf_pos_settlements',:'ps')::text,'sha256'),'hex'),'journal.create',(:'p'::jsonb)->'payload',_wf_snapshot('b95a27b8-6adc-4f04-b752-1b8e1d7850f5',_wf_source('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','sf_pos_settlements',:'ps')))=:'staged_pos'::uuid,'settlement replay retains the same permanent operation');
rollback;
select '10 new settlement/terminal checks passed; rolled back; no provider send' result;
