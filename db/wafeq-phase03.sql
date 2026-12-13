-- Phase 03: forward, test-only foundation. Real outbound financial/tax gate stays closed.
alter table public.wf_operations add column simulation_state text not null default 'ready' check(simulation_state in ('ready','processing','succeeded','retry','unknown','needs_review','dead_letter')),
 add column mapping_snapshot jsonb not null default '{}', add column source_snapshot jsonb not null default '{}',
 add column source_hash text, add column simulation_result jsonb, add column fence bigint not null default 0,
 add column dependency_ids uuid[] not null default '{}';
create index wf_simulation_queue on public.wf_operations(connection_id,simulation_state,next_retry_at);
-- A revision never authorizes a second CREATE for the same financial fact.
create unique index wf_create_fact_unique on public.wf_operations(connection_id,source_type,source_id,operation) where operation like '%.create';
create unique index wf_finding_identity on public.wf_findings(connection_id,kind,source_id,coalesce(wafeq_id,''));
create or replace function public._wf_school_allowed(_org uuid,_actor uuid,_school uuid,_action text) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from schools s join organizations o on o.id=s.org_id where s.id=_school and s.org_id=_org and s.is_active and o.is_active and section_enabled(_org,'wafeq') and (_wf_owner(_org,_actor) or _perm_allows_user(s.id,_actor,'wafeq',_action))) $$;
create or replace function public._wf_read_schools(_org uuid,_actor uuid,_action text) returns table(school_id uuid) language sql stable security definer set search_path=public as $$select s.id from schools s where s.org_id=_org and _wf_school_allowed(_org,_actor,s.id,_action)$$;
revoke all on function public._wf_read_schools(uuid,uuid,text) from public,anon,authenticated;grant execute on function public._wf_read_schools(uuid,uuid,text) to service_role;
create or replace function public._wf_connection_authorize(_actor uuid,_org uuid,_connection uuid,_action text) returns void language plpgsql stable security definer set search_path=public as $$begin
 perform _wf_guard(_org,_actor,_action);
 if not exists(select 1 from wf_connections c join organizations o on o.id=c.org_id where c.id=_connection and c.org_id=_org and o.is_active and section_enabled(_org,'wafeq')) then raise exception 'الاتصال خارج المجموعة أو غير متاح' using errcode='42501'; end if;
 -- shared reference imports contain all contacts; branch grants must not fetch siblings' PII.
 if _action='sync' and not _wf_owner(_org,_actor) and perm_scope(_org,_actor,'wafeq','sync') is distinct from 'org' then raise exception 'مزامنة مراجع المنشأة تتطلب تفويض المجموعة' using errcode='42501'; end if;
end$$;
create or replace function public._wf_allowed(_org uuid,_actor uuid,_action text) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from organizations o where o.id=_org and o.is_active and section_enabled(_org,'wafeq')) and (_wf_owner(_org,_actor) or (_action in ('view','sync','reconcile') and perm_scope(_org,_actor,'wafeq',_action) is not null)) $$;
-- This is a connection read, never a way to obtain decrypted credentials.
create or replace function public.wf_overview(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare cs jsonb; begin
 perform _wf_guard(_org,auth.uid(),'view');
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'environment',c.environment,'auth_method',c.auth_method,'status',c.status,'wafeq_organization_id',c.wafeq_organization_id,'wafeq_organization_name',c.wafeq_organization_name,'oauth_client_id',case when _wf_owner(_org,auth.uid()) then c.oauth_client_id end,'credentials_saved',c.api_key_cipher is not null or c.oauth_access_cipher is not null,'webhook_saved',c.webhook_cipher is not null,'revision',c.revision,'financial_posting_enabled',false,'sync_enabled',c.sync_enabled,'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,'last_sync_at',c.last_sync_at,'last_sync_ok',c.last_sync_ok) order by c.created_at),'[]') into cs from wf_connections c where c.org_id=_org;
 return jsonb_build_object('connections',cs,'schools',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind)) from schools s where _wf_school_allowed(_org,auth.uid(),s.id,'view')),'[]'),'counts',jsonb_build_object('operations',(select count(*) from wf_operations x join wf_connections c on c.id=x.connection_id where c.org_id=_org and ((select _wf_owner(_org,auth.uid())) or x.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))))),'sf_mode',coalesce((select mode from sf_settings where org_id=_org),'disabled'),'worker',jsonb_build_object('enabled',false,'processed',0));
end$$;
create or replace function public.wf_details(_org uuid,_connection uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare c wf_connections; own boolean:=_wf_owner(_org,auth.uid()); begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'view'); select * into c from wf_connections where id=_connection;
 return jsonb_build_object(
 'links',coalesce((select jsonb_agg(to_jsonb(l) order by l.id) from wf_school_links l where l.connection_id=c.id and (own or _wf_school_allowed(_org,auth.uid(),l.school_id,'view'))),'[]'),
 'mappings',coalesce((select jsonb_agg(to_jsonb(m)) from wf_mappings m where m.connection_id=c.id and (own or m.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view')))),'[]'),
 'reference',case when own then coalesce((select jsonb_agg(jsonb_build_object('resource',r.resource,'external_id',r.external_id,'payload',r.payload,'synced_at',r.synced_at)) from (select * from wf_reference where connection_id=c.id order by synced_at desc limit 500) r),'[]') else '[]'::jsonb end,
 'operations',coalesce((select jsonb_agg(to_jsonb(x)-'request_payload'-'source_snapshot'-'simulation_result') from (select * from wf_operations o where o.connection_id=c.id and (own or o.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))) order by created_at desc limit 200) x),'[]'),
 'checkpoints',case when own then coalesce((select jsonb_agg(to_jsonb(p)) from wf_checkpoints p where p.connection_id=c.id),'[]') else '[]'::jsonb end,
 'events',case when own then coalesce((select jsonb_agg(to_jsonb(e)-'payload') from (select * from wf_webhook_events where connection_id=c.id order by received_at desc limit 100) e),'[]') else '[]'::jsonb end,
 'findings',coalesce((select jsonb_agg(to_jsonb(f)) from wf_findings f where f.connection_id=c.id and (own or f.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view')))),'[]'));
end$$;
create or replace function public.wf_audit_list(_org uuid,_connection uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform _wf_guard(_org,auth.uid(),'view'); if not _wf_owner(_org,auth.uid()) then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(to_jsonb(a)) from (select id,connection_id,actor,action,reason,created_at from wf_audit where org_id=_org and (_connection is null or connection_id=_connection) order by created_at desc limit 200) a),'[]'); end$$;
create or replace function public.wf_finding_resolve(_org uuid,_finding uuid,_resolution text) returns void language plpgsql security definer set search_path=public as $$declare f wf_findings; begin
 select f0.* into f from wf_findings f0 join wf_connections c on c.id=f0.connection_id where f0.id=_finding and c.org_id=_org for update of f0;
 if f.id is null or not (_wf_owner(_org,auth.uid()) or _wf_school_allowed(_org,auth.uid(),f.school_id,'reconcile')) then raise exception 'الفرق خارج الصلاحية' using errcode='42501'; end if;
 if length(trim(coalesce(_resolution,'')))<3 then raise exception 'سبب المعالجة مطلوب'; end if;
 update wf_findings set status='resolved',resolved_by=auth.uid(),resolved_at=now(),resolution=_resolution where id=f.id and status='open';
 perform _wf_audit(_org,f.connection_id,auth.uid(),'finding.acknowledged',null,jsonb_build_object('finding',f.id),'مراجعة إدارية لا تعني مطابقة مؤكدة: '||_resolution);
end$$;
-- Trusted financial source projection. It never writes student or bank data.
create or replace function public._wf_source(_org uuid,_type text,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare v jsonb; begin
 if _type='sf_obligations' then
 select jsonb_build_object('id',o.id,'source_type',_type,'school_id',o.school_id,'student_id',o.student_id,'year_id',o.year_id,'term',o.term,'kind',o.kind,'original',o.original,'approved_gross',o.amount,'amount',(public._sf_balance(o.id)->>'net')::numeric,'status',o.status,'date',o.due_date,'wafeq_id',o.wafeq_id,'accounting_confirmed',o.accounting_confirmed,'discounts',coalesce((select jsonb_agg(jsonb_build_object('amount',a.amount,'snapshot',a.snapshot)) from sf_applied a where a.obligation_id=o.id and a.active),'[]')) into v from sf_obligations o join schools s on s.id=o.school_id where o.id=_id and s.org_id=_org;
 elsif _type='sf_collections' then
 select jsonb_build_object('id',c.id,'source_type',_type,'school_id',c.school_id,'student_id',c.student_id,'amount',c.amount,'method',c.method,'date',c.paid_at,'status',c.status,'wafeq_id',c.wafeq_id,'accounting_confirmed',c.accounting_confirmed,'transfer_approved',(exists(select 1 from sf_pending_transfers t where t.collection_id=c.id and t.status='approved' and t.decided_by is not null) or exists(select 1 from bank_collection_links bl join bank_receipt_groups bg on bg.transaction_id=bl.transaction_id where bl.collection_id=c.id and bg.org_id=_org and bg.status='confirmed' and bg.approved_by is not null)), 'bank_linked',exists(select 1 from bank_collection_links bl where bl.collection_id=c.id),'bank_approved',exists(select 1 from bank_collection_links bl join bank_receipt_groups bg on bg.transaction_id=bl.transaction_id join bank_transaction_matches bm on bm.transaction_id=bl.transaction_id where bl.collection_id=c.id and bg.org_id=_org and bg.status='confirmed' and bg.approved_by is not null and bm.status='confirmed'),'allocations',coalesce((select jsonb_agg(jsonb_build_object('obligation_id',a.obligation_id,'amount',a.amount,'wafeq_id',o.wafeq_id,'school_id',o.school_id,'year_id',o.year_id)) from sf_allocations a join sf_obligations o on o.id=a.obligation_id where a.collection_id=c.id),'[]')) into v from sf_collections c where c.id=_id and c.org_id=_org;
 elsif _type='pc_expenses' then
 select jsonb_build_object('id',e.id,'source_type',_type,'school_id',e.benefit_school_id,'amount',e.total,'net',e.net,'vat',e.vat,'status',e.status,'date',e.purchase_date,'own_funds',e.own_funds,'corrects_id',e.corrects_id,'revision',e.rev,'lines',coalesce((select jsonb_agg(jsonb_build_object('description',l.description,'net',l.net,'vat',l.vat,'total',l.total) order by l.ord) from pc_expense_lines l where l.expense_id=e.id),'[]')) into v from pc_expenses e where e.id=_id and e.org_id=_org;
 elsif _type='sf_carries' then
 select jsonb_build_object('id',c.id,'source_type',_type,'school_id',c.source_school_id,'obligation_id',c.obligation_id,'year_id',c.source_year_id,'amount',c.amount,'direction',c.direction,'no_new_revenue',true) into v from sf_carries c where c.id=_id and c.org_id=_org;
 elsif _type='sf_credit_moves' then
 select jsonb_build_object('id',c.id,'source_type',_type,'school_id',s.school_id,'amount',c.amount,'kind',c.kind,'method',c.method,'source_obligation_id',c.source_obligation_id,'target_obligation_id',c.target_obligation_id,'date',c.created_at::date) into v from sf_credit_moves c join students s on s.id=c.student_id where c.id=_id and c.org_id=_org;
 elsif _type='students' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',x.school_id,'name',x.full_name,'status',x.status,'date',x.created_at::date) into v from students x join schools sc on sc.id=x.school_id where x.id=_id and sc.org_id=_org;
 elsif _type='guardians' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',x.school_id,'name',x.full_name,'date',x.created_at::date) into v from guardians x join schools sc on sc.id=x.school_id where x.id=_id and sc.org_id=_org;
 elsif _type='pc_requests' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',x.school_id,'amount',x.amount,'kind',x.kind,'status',x.status,'date',x.decided_at::date,'custody_id',x.custody_id,'category_id',x.category_id) into v from pc_requests x where x.id=_id and x.org_id=_org;
 elsif _type='pc_disb' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',x.school_id,'amount',x.approved_total,'kind',x.kind,'status',x.status,'date',x.paid_at::date,'commissioned',x.commissioned_at is not null,'paid',x.paid_at is not null) into v from pc_disb x where x.id=_id and x.org_id=_org;
 elsif _type='pc_custodies' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',x.school_id,'amount',x.amount,'kind',x.custody_type,'status',x.status,'date',x.closed_at::date,'closed',x.closed_at is not null) into v from pc_custodies x where x.id=_id and x.org_id=_org;
 elsif _type='pc_refunds' then
 select jsonb_build_object('id',x.id,'source_type',_type,'school_id',e.benefit_school_id,'amount',x.amount,'status',x.status,'date',x.decided_at::date,'expense_id',x.expense_id) into v from pc_refunds x join pc_expenses e on e.id=x.expense_id where x.id=_id and x.org_id=_org;
 else raise exception 'مصدر غير مدعوم'; end if;
 if v is null then raise exception 'المصدر خارج المجموعة أو غير موجود' using errcode='42501'; end if; return v;
end$$;
create or replace function public._wf_snapshot(_connection uuid,src jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$declare maps jsonb; link jsonb; begin
 select to_jsonb(l) into link from wf_school_links l where l.connection_id=_connection and l.school_id=(src->>'school_id')::uuid and l.effective_from<=coalesce((src->>'date')::date,current_date) and (l.effective_to is null or l.effective_to>=coalesce((src->>'date')::date,current_date));
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'school_id',m.school_id,'category',m.category,'key',m.key,'value',m.value,'approved',m.approved,'revision',m.revision) order by m.id),'[]') into maps from wf_mappings m where m.connection_id=_connection and (m.school_id is null or m.school_id=(src->>'school_id')::uuid) and m.effective_from<=coalesce((src->>'date')::date,current_date) and (m.effective_to is null or m.effective_to>=coalesce((src->>'date')::date,current_date));
 return jsonb_build_object('mappings',maps,'school_link',link);end$$;
revoke all on function public._wf_snapshot(uuid,jsonb) from public,anon,authenticated;grant execute on function public._wf_snapshot(uuid,jsonb) to service_role;
create or replace function public.wf_preview_source(_org uuid,_connection uuid,_type text,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare src jsonb; maps jsonb; link jsonb; begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'view'); src:=_wf_source(_org,_type,_id);
 if not _wf_school_allowed(_org,auth.uid(),(src->>'school_id')::uuid,'view') then raise exception 'المصدر خارج المدرسة المسموحة' using errcode='42501'; end if;
 return jsonb_build_object('source',src,'mapping_snapshot',_wf_snapshot(_connection,src),'source_hash',encode(extensions.digest(src::text,'sha256'),'hex'),'real_posting_enabled',false);
end$$;
-- Service-only staging receives a server-built contract, not a client amount or source hash.
create or replace function public._wf_stage_preview(_actor uuid,_org uuid,_connection uuid,_type text,_id uuid,_source_hash text,_operation text,_request jsonb,_mapping jsonb) returns uuid language plpgsql security definer set search_path=public as $$declare src jsonb; v uuid; old wf_operations; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage'); src:=_wf_source(_org,_type,_id);
 if _mapping <> '{}'::jsonb and _mapping is distinct from _wf_snapshot(_connection,src) then raise exception 'تغيرت الخرائط؛ أعد المعاينة'; end if;
 if encode(extensions.digest(src::text,'sha256'),'hex')<>_source_hash then raise exception 'تغير المصدر؛ أعد المعاينة'; end if;
 if not _wf_school_allowed(_org,_actor,(src->>'school_id')::uuid,'view') then raise exception 'المصدر خارج النطاق' using errcode='42501'; end if;
 if not _operation=any(array['invoice.create','payment.create','bill.create','expense.create','credit.create','credit.apply','opening.review','contact.create','purchaseOrder.create','journal.create','debit.create']) then raise exception 'عملية غير مدعومة'; end if;
 perform pg_advisory_xact_lock(hashtextextended('wf-stage:'||_connection||':'||_type||':'||_id||':'||_operation,0));
 select * into old from wf_operations where connection_id=_connection and source_type=_type and source_id=_id::text and operation=_operation for update;
 if old.id is not null then
 if old.source_hash is distinct from _source_hash then raise exception 'تغيرت الواقعة؛ يلزم مستند تصحيحي لا إنشاء مكرر'; end if; if old.request_payload->'_simulation_blockers'='["outbox_requires_contract_preview"]'::jsonb and old.simulation_state='ready' then update wf_operations set request_payload=_request,mapping_snapshot=_mapping,request_hash=encode(extensions.digest(_request::text,'sha256'),'hex') where id=old.id; end if; return old.id; end if;
 insert into wf_operations(connection_id,school_id,source_type,source_id,operation,external_id,idempotency_key,request_hash,request_payload,source_snapshot,source_hash,mapping_snapshot,state,created_by)
 values(_connection,(src->>'school_id')::uuid,_type,_id::text,_operation,'rikaz:'||_type||':'||_id,gen_random_uuid(),encode(extensions.digest(_request::text,'sha256'),'hex'),_request,src,_source_hash,_mapping,'blocked',_actor) returning id into v;
 perform _wf_audit(_org,_connection,_actor,'preview.staged',null,jsonb_build_object('operation_id',v,'simulation_only',true),null); return v;
end$$;
create or replace function public._wf_sim_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare o wf_operations; c wf_connections; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage'); select * into c from wf_connections where id=_connection;
 if c.environment not in ('demo','test') or c.status='disabled' then raise exception 'المحاكاة غير متاحة'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.simulation_state not in ('ready','retry') or (o.next_retry_at is not null and o.next_retry_at>now()) or o.wafeq_id is not null then raise exception 'لا إعادة إرسال للنتيجة الحالية'; end if;
 if o.source_hash is distinct from encode(extensions.digest(_wf_source(_org,o.source_type,o.source_id::uuid)::text,'sha256'),'hex') then raise exception 'تغير المصدر؛ لا تنفذ النسخة القديمة'; end if;
 if exists(select 1 from unnest(o.dependency_ids) d where not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.simulation_state='succeeded')) then raise exception 'الاعتماديات غير مكتملة'; end if;
 update wf_operations set simulation_state='processing',fence=fence+1,attempts=attempts+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'fence',o.fence,'request',o.request_payload,'source',o.source_snapshot,'simulation_only',true);
end$$;
create or replace function public._wf_sim_finish(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_outcome text,_result jsonb,_retry_seconds integer default 0) returns void language plpgsql security definer set search_path=public as $$declare o wf_operations; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.fence<>_fence or o.simulation_state<>'processing' or o.lease_owner<>_actor::text or o.lease_until<now() then raise exception 'انتهى تصريح العامل أو تغير'; end if;
 if _outcome not in ('succeeded','retry','unknown','needs_review','dead_letter') then raise exception 'نتيجة غير صالحة'; end if;
 update wf_operations set simulation_state=case when attempts>=5 and _outcome='retry' then 'dead_letter' else _outcome end,simulation_result=jsonb_build_object('simulation_only',true,'result',_result),next_retry_at=case when _outcome='retry' then now()+make_interval(secs=>greatest(_retry_seconds,least(3600,power(2,attempts)::integer))) end,lease_until=null,lease_owner=null,updated_at=now() where id=o.id;
 perform _wf_audit(_org,_connection,_actor,'simulation.'||_outcome,null,jsonb_build_object('operation_id',o.id,'fence',_fence),null);
end$$;
create or replace function public.wf_sim_recover(_org uuid,_connection uuid) returns integer language plpgsql security definer set search_path=public as $$declare n integer; begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage');
 update wf_operations set simulation_state='unknown',fence=fence+1,lease_until=null,lease_owner=null,updated_at=now() where connection_id=_connection and simulation_state='processing' and lease_until<now(); get diagnostics n=row_count; return n;
end$$;
create or replace function public.wf_operation_review(_org uuid,_connection uuid,_id uuid,_reason text) returns void language plpgsql security definer set search_path=public as $$begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage'); if length(trim(_reason))<3 then raise exception 'سبب المراجعة مطلوب'; end if;
 update wf_operations set simulation_state='needs_review',updated_at=now() where id=_id and connection_id=_connection and simulation_state='unknown';
 perform _wf_audit(_org,_connection,auth.uid(),'operation.review',null,jsonb_build_object('operation_id',_id),_reason); end$$;
-- Reject event/connection substitution before deriving any operation.
create or replace function public.wf_prepare_outbox(_org uuid,_connection uuid,_event uuid) returns uuid language plpgsql security definer set search_path=public as $$declare e sf_events; typ text; src jsonb; v uuid; begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage'); select * into e from sf_events where id=_event and org_id=_org;
 if e.id is null or not exists(select 1 from sf_outbox where event_id=e.id) then raise exception 'حدث غير موجود'; end if;
 typ:=case when e.action in ('collection_record','transfer_approved') then 'sf_collections' when e.action in ('obligation_create') then 'sf_obligations' end;
 if e.action='transfer_approved' then select _wf_source(_org,'sf_collections',t.collection_id) into src from sf_pending_transfers t where t.id=e.subject_id and t.status='approved';
 elsif typ is not null then src:=_wf_source(_org,typ,e.subject_id); end if;
 if src is null then raise exception 'يتطلب الحدث تصنيفًا محاسبيًا معتمدًا؛ استخدم معاينة المصدر'; end if;
 if not _wf_school_allowed(_org,auth.uid(),(src->>'school_id')::uuid,'view') then raise exception 'مصدر خارج النطاق' using errcode='42501'; end if;
 v:=_wf_stage_preview(auth.uid(),_org,_connection,src->>'source_type',(src->>'id')::uuid,encode(extensions.digest(src::text,'sha256'),'hex'),case when src->>'source_type'='sf_collections' then 'payment.create' else 'invoice.create' end,jsonb_build_object('_simulation_blockers',jsonb_build_array('outbox_requires_contract_preview')),'{}'); return v;
end$$;
-- Internal RPCs must never be callable as authenticated. Narrow shared approve gate only.
create or replace function public._sf_ok(_school uuid,_action text) returns boolean language sql stable security definer set search_path=public as $$
 select coalesce(auth.uid() is not null and sc.is_active and org.is_active and section_enabled(sc.org_id,'finance') and (is_org_owner(sc.org_id) or (_action in ('view','collect','discount','transport','export','approve') and perm_allows(sc.id,'student_finance',_action))),false) from schools sc join organizations org on org.id=sc.org_id where sc.id=_school $$;
revoke all on function public._wf_school_allowed(uuid,uuid,uuid,text),public._wf_connection_authorize(uuid,uuid,uuid,text),public._wf_source(uuid,text,uuid),public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb),public._wf_sim_claim(uuid,uuid,uuid,uuid),public._wf_sim_finish(uuid,uuid,uuid,uuid,bigint,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public._wf_school_allowed(uuid,uuid,uuid,text),public._wf_connection_authorize(uuid,uuid,uuid,text),public._wf_source(uuid,text,uuid),public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb),public._wf_sim_claim(uuid,uuid,uuid,uuid),public._wf_sim_finish(uuid,uuid,uuid,uuid,bigint,text,jsonb,integer) to service_role;
revoke all on function public.wf_preview_source(uuid,uuid,text,uuid),public.wf_sim_recover(uuid,uuid),public.wf_operation_review(uuid,uuid,uuid,text) from public,anon;
grant execute on function public.wf_preview_source(uuid,uuid,text,uuid),public.wf_sim_recover(uuid,uuid),public.wf_operation_review(uuid,uuid,uuid,text) to authenticated,service_role;
-- Mapping overlap and payment-account semantics are checked for every writer.
create or replace function public._wf_mapping_validate() returns trigger language plpgsql security definer set search_path=public as $$begin
 perform 1 from wf_connections where id=new.connection_id for update;
 if exists(select 1 from wf_mappings m where m.connection_id=new.connection_id and m.id<>new.id and m.school_id is not distinct from new.school_id and m.category=new.category and m.key=new.key and daterange(m.effective_from,m.effective_to,'[]')&&daterange(new.effective_from,new.effective_to,'[]')) then raise exception 'تعيينات محاسبية متداخلة'; end if;
 if new.category='payment' and not exists(select 1 from wf_reference r where r.connection_id=new.connection_id and r.external_id=new.value->>'account_id' and (r.resource='payment_accounts' or (r.resource='accounts' and r.payload->>'is_payment_enabled'='true'))) then raise exception 'يلزم معرف حساب محاسبي قابل للدفع؛ ليس معرف مورد البنك'; end if;
 return new; end$$;
create trigger wf_mapping_validate before insert or update on public.wf_mappings for each row execute function public._wf_mapping_validate();
-- OAuth state is tied to the initiating actor and configuration revision, not only its random token.
alter table public.wf_oauth_states add column actor uuid, add column connection_revision integer;
create or replace function public._wf_oauth_begin(_actor uuid,_connection uuid,_state_hash text,_verifier text) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection; perform _wf_connection_authorize(_actor,c.org_id,_connection,'manage');
 if c.auth_method<>'oauth' then raise exception 'ليس اتصال OAuth'; end if;
 insert into wf_oauth_states(state_hash,connection_id,verifier_cipher,expires_at,actor,connection_revision) values(_state_hash,_connection,_wf_crypt(_verifier),now()+interval '10 minutes',_actor,c.revision); end$$;
create or replace function public._wf_oauth_consume(_state_hash text) returns jsonb language plpgsql security definer set search_path=public as $$declare s wf_oauth_states; c wf_connections; begin
 update wf_oauth_states set used_at=now() where state_hash=_state_hash and used_at is null and expires_at>now() returning * into s;
 select * into c from wf_connections where id=s.connection_id;
 if s.state_hash is null or s.actor is null or c.id is null or c.status='disabled' or c.revision<>s.connection_revision then raise exception 'حالة OAuth منتهية أو تغيرت'; end if;
 perform _wf_connection_authorize(s.actor,c.org_id,c.id,'manage');
 return jsonb_build_object('connection_id',c.id,'org_id',c.org_id,'revision',c.revision,'oauth_client_id',c.oauth_client_id,'client_secret',_wf_decrypt(c.oauth_client_secret_cipher),'code_verifier',_wf_decrypt(s.verifier_cipher)); end$$;
-- Cached resources are upserted incrementally; a partial page cannot erase the previous cache.
create or replace function public._wf_reference_sync(_actor uuid,_connection uuid,_resource text,_rows jsonb,_checkpoint timestamptz) returns integer language plpgsql security definer set search_path=public as $$declare c wf_connections; r jsonb; n integer:=0; begin
 select * into c from wf_connections where id=_connection; perform _wf_connection_authorize(_actor,c.org_id,_connection,'sync');
 if _resource not in ('organizations','branches','accounts','bank_accounts','payment_accounts','cost_centers','tax_rates','customers','suppliers','items','financial_settings','invoices','payments','credit_notes','debit_notes','bills','expenses','purchase_orders','manual_journals') or jsonb_typeof(_rows)<>'array' then raise exception 'مورد غير صالح'; end if;
 for r in select value from jsonb_array_elements(_rows) loop
 if nullif(r->>'id','') is null then raise exception 'معرف مطلوب'; end if;
 insert into wf_reference(connection_id,resource,external_id,payload,source_modified_at) values(_connection,_resource,r->>'id',r,nullif(r->>'modified_ts','')::timestamptz)
 on conflict(connection_id,resource,external_id) do update set payload=excluded.payload,source_modified_at=excluded.source_modified_at,synced_at=now() where wf_reference.source_modified_at is null or (excluded.source_modified_at is not null and excluded.source_modified_at>=wf_reference.source_modified_at); n:=n+1; end loop;
 insert into wf_checkpoints(connection_id,resource,high_water_mark,last_success_at,status) values(_connection,_resource,_checkpoint,now(),'succeeded') on conflict(connection_id,resource) do update set high_water_mark=greatest(wf_checkpoints.high_water_mark,excluded.high_water_mark),last_success_at=now(),status='succeeded',updated_at=now();
 update wf_connections set last_sync_at=now(),last_sync_ok=true where id=_connection; return n; end$$;
alter table public.wf_reference drop constraint wf_reference_resource_check;
alter table public.wf_reference add constraint wf_reference_resource_check check(resource in ('organizations','branches','accounts','bank_accounts','payment_accounts','cost_centers','tax_rates','customers','suppliers','items','financial_settings','invoices','payments','credit_notes','debit_notes','bills','expenses','purchase_orders','manual_journals'));
-- A duplicate event with a different signed body is not silently acknowledged as the same event.
create or replace function public._wf_webhook_receive(_connection uuid,_event_id text,_organization_id text,_event_type text,_occurred_at timestamptz,_payload jsonb,_payload_hash text) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; old wf_webhook_events; pk uuid; begin
 select * into c from wf_connections where id=_connection and status<>'disabled';
 if c.id is null or c.wafeq_organization_id<>_organization_id or c.wafeq_organization_id is null then raise exception 'منشأة غير مطابقة'; end if;
 perform 1 from wf_connections where id=c.id for update;
 select * into old from wf_webhook_events where connection_id=c.id and event_id=_event_id;
 if old.id is not null and old.payload_hash<>_payload_hash then raise exception 'تعارض هوية التنبيه'; end if;
 insert into wf_webhook_events(connection_id,event_id,organization_id,event_type,occurred_at,payload,payload_hash) values(c.id,_event_id,_organization_id,_event_type,_occurred_at,_payload,_payload_hash) on conflict(connection_id,event_id) do nothing returning id into pk;
 return jsonb_build_object('stored',true,'duplicate',pk is null); end$$;
revoke all on function public._wf_mapping_validate() from public,anon,authenticated;
grant execute on function public._wf_mapping_validate() to service_role;
-- Preserve every existing permission-catalog entry; add only independent transfer approval.
do $$declare d text; begin
 select pg_get_functiondef('public.perm_catalog()'::regprocedure) into d; execute replace(d,'FUNCTION public.perm_catalog()','FUNCTION public._wf_perm_catalog_before03()');
 select pg_get_functiondef('public._perm_valid(text,text,text)'::regprocedure) into d; execute replace(d,'FUNCTION public._perm_valid(','FUNCTION public._wf_perm_valid_before03(');
end$$;
create or replace function public.perm_catalog() returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_set(c,'{sections}',(select jsonb_agg(case when s->>'key'='student_finance' then s||jsonb_build_object('actions',(s->'actions')||'"approve"'::jsonb,'labels',coalesce(s->'labels','{}')||jsonb_build_object('approve','اعتماد أو رفض الحوالة البنكية')) else s end) from jsonb_array_elements(c->'sections') s)) from (select _wf_perm_catalog_before03() c) x $$;
create or replace function public._perm_valid(_section text,_action text,_scope text) returns boolean language sql stable security definer set search_path=public as $$select case when _section='student_finance' and _action='approve' then _scope in ('branch','org') else _wf_perm_valid_before03(_section,_action,_scope) end $$;
revoke all on function public._wf_perm_catalog_before03(),public._wf_perm_valid_before03(text,text,text) from public,anon,authenticated;
grant execute on function public._wf_perm_catalog_before03(),public._wf_perm_valid_before03(text,text,text) to service_role;
create or replace function public.wf_operations_list(_org uuid,_connection uuid,_school uuid default null,_from date default null,_to date default null,_operation text default null,_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path=public as $$declare v jsonb; n integer; begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'view');
 if _school is not null and not _wf_school_allowed(_org,auth.uid(),_school,'view') then raise exception 'المدرسة خارج الصلاحية' using errcode='42501'; end if;
 select count(*) into n from wf_operations o where o.connection_id=_connection and ((select _wf_owner(_org,auth.uid())) or o.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))) and (_school is null or o.school_id=_school) and (_from is null or o.created_at::date>=_from) and (_to is null or o.created_at::date<=_to) and (_operation is null or o.operation=_operation);
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v from (select id,school_id,source_type,source_id,operation,external_id,wafeq_id,state,simulation_state,attempts,next_retry_at,created_at,mapping_snapshot,fence from wf_operations o where o.connection_id=_connection and ((select _wf_owner(_org,auth.uid())) or o.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))) and (_school is null or o.school_id=_school) and (_from is null or o.created_at::date>=_from) and (_to is null or o.created_at::date<=_to) and (_operation is null or o.operation=_operation) order by created_at desc,id offset greatest(0,_offset) limit 50) x;
 return jsonb_build_object('items',v,'total',n,'real_posting_enabled',false); end$$;
create or replace function public.wf_reconcile_cached(_org uuid,_connection uuid) returns integer language plpgsql security definer set search_path=public as $$declare o wf_operations; r wf_reference; resource_key text; kind text; n integer:=0; matches integer; begin
 perform _wf_guard(_org,auth.uid(),'reconcile'); perform _wf_connection_authorize(auth.uid(),_org,_connection,'view');
 for o in select * from wf_operations where connection_id=_connection and ((select _wf_owner(_org,auth.uid())) or school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'reconcile'))) order by created_at limit 500 loop
 resource_key:=case split_part(o.operation,'.',1) when 'invoice' then 'invoices' when 'payment' then 'payments' when 'bill' then 'bills' when 'expense' then 'expenses' when 'credit' then 'credit_notes' end;
 if resource_key is null then continue; end if;
 select count(*) into matches from wf_reference where connection_id=_connection and resource=resource_key and payload->>'external_id'=o.external_id;
 select * into r from wf_reference where connection_id=_connection and resource=resource_key and payload->>'external_id'=o.external_id order by external_id limit 1;
 kind:=case when matches>1 then 'duplicate' when matches=0 then 'rikaz_only' when r.payload->>'currency' is distinct from o.request_payload->>'currency' then 'amount_mismatch' when coalesce((r.payload->>'amount')::numeric,0)<>coalesce((o.request_payload->>'amount')::numeric,(o.source_snapshot->>'amount')::numeric,0) then 'amount_mismatch' when r.payload->>'branch' is distinct from o.request_payload->>'branch' then 'school_mapping_mismatch' else 'needs_review' end;
 insert into wf_findings(connection_id,school_id,kind,source_id,wafeq_id,difference) values(_connection,o.school_id,kind,o.id::text,r.external_id,jsonb_build_object('cached_only',true,'requires_current_document_read',true,'no_balance_changes',true)) on conflict do nothing; n:=n+1;
 end loop; return n; end$$;
revoke all on function public.wf_operations_list(uuid,uuid,uuid,date,date,text,integer),public.wf_reconcile_cached(uuid,uuid) from public,anon;
grant execute on function public.wf_operations_list(uuid,uuid,uuid,date,date,text,integer),public.wf_reconcile_cached(uuid,uuid) to authenticated,service_role;
create or replace function public._wf_sync_window(_actor uuid,_org uuid,_connection uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform _wf_connection_authorize(_actor,_org,_connection,'sync'); return coalesce((select jsonb_object_agg(resource,high_water_mark) from wf_checkpoints where connection_id=_connection),'{}'); end$$;
revoke all on function public._wf_sync_window(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public._wf_sync_window(uuid,uuid,uuid) to service_role;
