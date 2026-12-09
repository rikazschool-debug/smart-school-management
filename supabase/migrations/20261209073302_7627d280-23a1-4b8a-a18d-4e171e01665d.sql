alter table public.bank_transfer_claim_students add column version int not null default 1 check(version>0);
alter table public.bank_transfer_claim_students drop constraint bank_transfer_claim_students_pkey;
alter table public.bank_transfer_claim_students add constraint bank_transfer_claim_students_pkey primary key(claim_id,student_id,version);
create or replace function public.bank_claim_finish(_draft uuid,_paths jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid; d record; p jsonb; c uuid; prev record; total bigint:=0; related uuid; no text; dup boolean:=false; begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where id=_draft and guardian_id in(select g.id from guardians g where g.user_id=auth.uid()) for update;
  if d.id is null then raise exception 'bank: draft not found' using errcode='22023'; end if;
  gid:=d.guardian_id;
  if d.claim_id is not null and d.payload->>'claim_id' is null then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id),'revision',(select revision from bank_transfer_claims where id=d.claim_id)); end if;
  if d.claim_id is not null and exists(select 1 from bank_transfer_claims completed_claim where completed_claim.id=d.claim_id and completed_claim.completion_request_key=d.request_key) then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id),'revision',(select revision from bank_transfer_claims where id=d.claim_id)); end if;
  if d.expires_at<now() then raise exception 'bank: upload session expired' using errcode='22023'; end if;
  if jsonb_typeof(_paths)<>'array' or jsonb_array_length(_paths)<>jsonb_array_length(d.files) then raise exception 'bank: attachment token mismatch' using errcode='22023'; end if;
  p:=d.payload;
  perform 1 from jsonb_array_elements(_paths) with ordinality x(item,ord)
    where x.item-'path'<>d.files->((ord-1)::int)
      or (x.item->>'path') not like ((p->>'org_id')||'/'||(p->>'school_id')||'/'||d.id||'/%')
      or not exists(select 1 from storage.objects o where o.bucket_id='bank-claim-proofs' and o.name=x.item->>'path' and (o.metadata->>'size')::bigint=(x.item->>'size')::bigint);
  if found then raise exception 'bank: attachment path, metadata or uploaded object mismatch' using errcode='22023'; end if;
  select coalesce(sum((x.item->>'size')::bigint),0) into total from jsonb_array_elements(_paths) x(item); if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  if d.claim_id is null then
    c:=gen_random_uuid(); no:='BC-'||to_char(public.school_today(),'YYYY')||'-'||lpad(nextval('bank_claim_no_seq')::text,8,'0'); perform set_config('rikaz.bank_claim_rpc','on',true);
    insert into bank_transfer_claims(id,guardian_id,org_id,school_id,account_id,request_key,amount,transfer_date,transfer_time,sender_bank,claimed_ref,payer_name,payer_account_masked,payer_account_enc,payer_account_hash,key_version,guardian_note,claim_no,remainder_kind,remainder_student_id)
      values(c,gid,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(p->>'account_id')::uuid,d.request_key,(p->>'amount')::numeric,(p->>'transfer_date')::date,nullif(p->>'transfer_time','')::time,nullif(p->>'sender_bank',''),nullif(p->>'claimed_ref',''),nullif(p->>'payer_name',''),nullif(p->>'payer_account_masked',''),case when nullif(p->>'payer_account_enc','') is null then null else decode(p->>'payer_account_enc','base64') end,nullif(p->>'payer_account_hash',''),coalesce(nullif(p->>'key_version','')::int,1),nullif(p->>'guardian_note',''),no,coalesce(p->>'remainder_kind','unassigned'),nullif(p->>'remainder_student_id','')::uuid);
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,to_status,visibility,actor,revision) values(c,'submitted','submitted','guardian',auth.uid(),1);
    update bank_claim_drafts set claim_id=c where id=d.id;
  else
    select * into prev from bank_transfer_claims where id=d.claim_id and guardian_id=gid for update;
    if prev.id is null or prev.status<>'needs_info' or prev.completion_request_key is not null or prev.revision<>(p->>'base_revision')::int then raise exception 'bank: completion is no longer valid' using errcode='22023'; end if;
    c:=prev.id; perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set amount=(p->>'amount')::numeric,transfer_date=(p->>'transfer_date')::date,transfer_time=nullif(p->>'transfer_time','')::time,sender_bank=nullif(p->>'sender_bank',''),claimed_ref=nullif(p->>'claimed_ref',''),payer_name=nullif(p->>'payer_name',''),payer_account_masked=coalesce(nullif(p->>'payer_account_masked',''),prev.payer_account_masked),payer_account_enc=case when nullif(p->>'payer_account_enc','') is null then prev.payer_account_enc else decode(p->>'payer_account_enc','base64') end,payer_account_hash=coalesce(nullif(p->>'payer_account_hash',''),prev.payer_account_hash),key_version=coalesce(nullif(p->>'key_version','')::int,prev.key_version),guardian_note=nullif(p->>'guardian_note',''),remainder_kind=coalesce(p->>'remainder_kind','unassigned'),remainder_student_id=nullif(p->>'remainder_student_id','')::uuid,status='under_review',completion_request_key=d.request_key,data_version=data_version+1,revision=revision+1,updated_at=now() where id=c;
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,prev.revision+1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths,'previous_revision',prev.revision),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c,'completed',prev.status,'under_review','guardian',auth.uid(),prev.revision+1);
  end if;
  insert into bank_transfer_claim_allocations(claim_id,org_id,school_id,student_id,obligation_id,year_id,version,kind,amount)
    select c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(x.item->>'student_id')::uuid,nullif(x.item->>'obligation_id','')::uuid,nullif(x.item->>'year_id','')::uuid,(select data_version from bank_transfer_claims where id=c),x.item->>'kind',(x.item->>'amount')::numeric from jsonb_array_elements(p->'allocations') x(item);
  insert into bank_transfer_claim_students(claim_id,student_id,version,amount) select c,(x.item->>'student_id')::uuid,(select data_version from bank_transfer_claims where id=c),sum((x.item->>'amount')::numeric) from jsonb_array_elements(p->'allocations') x(item) group by x.item->>'student_id';
  insert into bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256,created_by)
    select c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(select data_version from bank_transfer_claims where id=c),x.item->>'path',left(coalesce(x.item->>'name','proof'),255),x.item->>'mime',(x.item->>'size')::int,x.item->>'sha256',auth.uid() from jsonb_array_elements(_paths) x(item);
  if nullif(p->>'claimed_ref','') is not null then select id into related from bank_transfer_claims where account_id=(p->>'account_id')::uuid and claimed_ref=p->>'claimed_ref' and id<>c order by created_at limit 1; dup:=related is not null or exists(select 1 from bank_transactions t where t.account_id=(p->>'account_id')::uuid and t.direction='in' and t.bank_ref=p->>'claimed_ref'); end if;
  if related is null then select claim_id into related from bank_transfer_claim_attachments where org_id=(p->>'org_id')::uuid and sha256 in(select value->>'sha256' from jsonb_array_elements(_paths)) and claim_id<>c limit 1; end if;
  dup:=dup or related is not null;
  if dup then perform set_config('rikaz.bank_claim_rpc','on',true); update bank_transfer_claims set duplicate_suspected=true,related_claim_id=related,revision=revision+1 where id=c; insert into bank_transfer_claim_events(claim_id,action,visibility,revision) values(c,'duplicate_suspected','system',(select revision from bank_transfer_claims where id=c)); end if;
  perform public._bank_claim_notify_staff(c,case when d.payload->>'claim_id' is null then 'طلب جديد' else 'استكمال معلومات' end);
  return jsonb_build_object('id',c,'claim_no',(select claim_no from bank_transfer_claims where id=c),'status',(select status from bank_transfer_claims where id=c),'revision',(select revision from bank_transfer_claims where id=c));
end $$;