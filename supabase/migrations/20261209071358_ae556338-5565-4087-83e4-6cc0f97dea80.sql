create or replace function public.bank_family_accounts() returns table(
  id uuid, school_id uuid, school_name text, bank_id uuid, bank_code text, bank_name_ar text, bank_name_en text, beneficiary text, iban text,
  account_number_masked text, bank_logo_path text, notes text, legacy boolean, legacy_index int
) language plpgsql stable security definer set search_path=public as $$ begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  return query
  with eligible as (
    select distinct st.school_id from students st join student_guardians sg on sg.student_id=st.id and sg.verified and sg.can_follow
      join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid()
    where st.status='active' or exists(select 1 from sf_obligations b where b.student_id=st.id and b.status<>'void')
  ), structured as (
    select a.id,a.school_id,s.name school_name,b.id bank_id,b.code bank_code,b.name_ar,b.name_en,a.beneficiary,a.iban,
      public._bank_mask_account(a.account_number) account_number_masked,a.bank_logo_path,a.notes,false legacy,null::int legacy_index
    from bank_accounts a join schools s on s.id=a.school_id and s.is_active join organizations o on o.id=a.org_id and o.is_active join banks b on b.id=a.bank_id
    where a.is_active and a.visible_to_guardian and not a.is_synthetic and a.school_id in(select school_id from eligible)
  ), legacy_rows as (
    select fp.school_id,s.name school_name,j.ordinality-1 legacy_index,j.value
    from fin_branch_pay fp join schools s on s.id=fp.school_id and s.is_active join organizations o on o.id=fp.org_id and o.is_active
      cross join lateral jsonb_array_elements(fp.banks) with ordinality j
    where fp.school_id in(select school_id from eligible)
  )
  select * from structured
  union all
  select null,l.school_id,l.school_name,null,null,coalesce(nullif(l.value->>'bank',''),'حساب بنكي'),null,
    nullif(l.value->>'holder',''),nullif(l.value->>'iban',''),null,null,null,true,l.legacy_index::int
  from legacy_rows l where coalesce(l.value->>'iban','')<>'' and not exists(select 1 from structured a where a.school_id=l.school_id and a.iban=l.value->>'iban')
  order by school_name,bank_name_ar,legacy;
end $$;

create or replace function public.bank_family_claim_options() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare out jsonb:= '[]'; f record; j record; s jsonb; items jsonb; begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  for f in select id,school_id,name from schools where is_active and org_id in(select org_id from guardians where user_id=auth.uid()) and public.section_enabled('finance',id,org_id) loop
    items:='[]';
    for j in select value as item from jsonb_array_elements(public.sf_family(null)) loop
      s:=j.item;
      if (s->>'school_id')::uuid=f.id then
        items:=items||jsonb_build_array(s||jsonb_build_object('structure',coalesce((select jsonb_build_object('stage',st.name,'grade',gr.name,'section',sc.name)
          from enrollments e join sections sc on sc.id=e.section_id left join grades gr on gr.id=sc.grade_id left join stages st on st.id=gr.stage_id
          where e.student_id=(s->>'id')::uuid and e.status='active' order by e.created_at desc limit 1),'{}')));
      end if;
    end loop;
    out:=out||jsonb_build_array(jsonb_build_object('school_id',f.id,'school_name',f.name,'children',items));
  end loop;
  return out;
end $$;

create or replace function public.bank_claim_begin(_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); k uuid; existing uuid; d uuid; v jsonb; c record; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_claim_rate_guard(auth.uid());
  k:=(_p->>'request_key')::uuid;
  if k is null then raise exception 'bank: request key required' using errcode='22023'; end if;
  select claim_id into existing from bank_claim_drafts where guardian_id=gid and request_key=k;
  if existing is not null then return existing; end if;
  perform 1 from bank_claim_drafts where guardian_id=gid and request_key=k;
  if found then raise exception 'bank: request already being uploaded' using errcode='23505'; end if;
  if nullif(_p->>'claim_id','') is not null then
    select * into c from bank_transfer_claims where id=(_p->>'claim_id')::uuid and guardian_id=gid and status='needs_info' for update;
    if c.id is null then raise exception 'bank: claim is not awaiting completion' using errcode='22023'; end if;
    if c.completion_request_key=k then return c.id; end if;
    if c.completion_request_key is not null then raise exception 'bank: completion key mismatch' using errcode='23505'; end if;
    v:=public._bank_claim_validate(_p->'payload');
    if (v->>'org_id')::uuid<>c.org_id or (v->>'school_id')::uuid<>c.school_id or (v->>'account_id')::uuid<>c.account_id then raise exception 'bank: completion cannot change claim account' using errcode='22023'; end if;
    update bank_transfer_claims set completion_request_key=k where id=c.id;
    insert into bank_claim_drafts(guardian_id,claim_id,request_key,payload,expires_at) values(gid,c.id,k,_p,now()+interval '2 hours') returning id into d;
    return c.id;
  end if;
  v:=public._bank_claim_validate(_p->'payload');
  insert into bank_claim_drafts(guardian_id,request_key,payload,expires_at) values(gid,k,_p,now()+interval '2 hours') returning id into d;
  return d;
end $$;

create or replace function public.bank_claim_finish(_key uuid,_files jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); d record; p jsonb; c uuid; prev record; a jsonb; f jsonb; path text; fingerprint text; total int:=0; n int:=0; v numeric; related uuid; no text; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where guardian_id=gid and request_key=_key for update;
  if d.id is null then raise exception 'bank: draft not found' using errcode='22023'; end if;
  if d.claim_id is not null and d.payload->'files'<>_files then raise exception 'bank: attachment token mismatch' using errcode='22023'; end if;
  if d.expires_at<now() then raise exception 'bank: upload session expired' using errcode='22023'; end if;
  if jsonb_typeof(_files)<>'array' or jsonb_array_length(_files)<1 or jsonb_array_length(_files)>3 then raise exception 'bank: one to three proof files required' using errcode='22023'; end if;
  p:=d.payload->'payload';
  for f in select value from jsonb_array_elements(_files) loop
    if nullif(f->>'path','') is null or (f->>'path') not like (d.org_id||'/%') then
      select (p->>'org_id') into path;
      if (f->>'path') not like (path||'/%') then raise exception 'bank: attachment path outside organization' using errcode='42501'; end if;
    end if;
    if (f->>'path') not like (p->>'org_id'||'/'||p->>'school_id'||'/'||d.id||'/%') then raise exception 'bank: attachment path does not match draft' using errcode='42501'; end if;
    if coalesce(f->>'mime','') not in ('application/pdf','image/png','image/jpeg','image/webp') or coalesce(f->>'sha256','')!~'^[0-9a-f]{64}$' then raise exception 'bank: invalid attachment metadata' using errcode='22023'; end if;
    v:=coalesce(nullif(f->>'size','')::int,0); if v<1 or v>5242880 then raise exception 'bank: attachment size invalid' using errcode='22023'; end if;
    total:=total+v; n:=n+1;
    if not exists(select 1 from storage.objects o where o.bucket_id='bank-claim-proofs' and o.name=f->>'path' and (o.metadata->>'size')::bigint=v) then raise exception 'bank: uploaded proof not found or size mismatch' using errcode='22023'; end if;
  end loop;
  if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  fingerprint:=encode(digest((select string_agg(value->>'sha256',',' order by value->>'sha256') from jsonb_array_elements(_files)),'sha256'),'hex');
  if d.claim_id is null then
    c:=gen_random_uuid();
    no:='BC-'||to_char(public.school_today(),'YYYY')||'-'||lpad(nextval('bank_claim_no_seq')::text,8,'0');
    perform set_config('rikaz.bank_claim_rpc','on',true);
    insert into bank_transfer_claims(id,guardian_id,org_id,school_id,account_id,request_key,amount,transfer_date,transfer_time,sender_bank,claimed_ref,payer_name,payer_account_masked,payer_account_enc,payer_account_hash,guardian_note,claim_no,remainder_kind,remainder_student_id)
      values(c,gid,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(p->>'account_id')::uuid,d.request_key,(p->>'amount')::numeric,(p->>'transfer_date')::date,nullif(p->>'transfer_time','')::time,nullif(p->>'sender_bank',''),nullif(p->>'claimed_ref',''),nullif(p->>'payer_name',''),nullif(p->>'payer_account_masked',''),nullif(p->>'payer_account_enc',''),nullif(p->>'payer_account_hash',''),nullif(p->>'guardian_note',''),no,coalesce(p->>'remainder_kind','unassigned'),nullif(p->>'remainder_student_id','')::uuid);
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,1,jsonb_build_object('claim',(select to_jsonb(x) from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_files),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,to_status,visibility,actor,revision) values(c,'submitted','submitted','guardian',auth.uid(),1);
    update bank_claim_drafts set claim_id=c where id=d.id;
  else
    select * into prev from bank_transfer_claims where id=d.claim_id and guardian_id=gid for update;
    if prev.id is null or prev.status<>'needs_info' or prev.completion_request_key<>d.request_key then raise exception 'bank: completion is no longer valid' using errcode='22023'; end if;
    c:=prev.id;
    perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set amount=(p->>'amount')::numeric,transfer_date=(p->>'transfer_date')::date,transfer_time=nullif(p->>'transfer_time','')::time,sender_bank=nullif(p->>'sender_bank',''),claimed_ref=nullif(p->>'claimed_ref',''),payer_name=nullif(p->>'payer_name',''),payer_account_masked=nullif(p->>'payer_account_masked',''),payer_account_enc=nullif(p->>'payer_account_enc',''),payer_account_hash=nullif(p->>'payer_account_hash',''),guardian_note=nullif(p->>'guardian_note',''),remainder_kind=coalesce(p->>'remainder_kind','unassigned'),remainder_student_id=nullif(p->>'remainder_student_id','')::uuid,status='under_review',data_version=data_version+1,revision=revision+1,updated_at=now() where id=c;
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,prev.revision+1,jsonb_build_object('claim',(select to_jsonb(x) from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_files,'previous_revision',prev.revision),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c,'completed',prev.status,'under_review','guardian',auth.uid(),prev.revision+1);
  end if;
  for a in select value from jsonb_array_elements(p->'allocations') loop
    insert into bank_transfer_claim_allocations(claim_id,org_id,school_id,student_id,obligation_id,year_id,version,kind,amount) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(a->>'student_id')::uuid,nullif(a->>'obligation_id','')::uuid,nullif(a->>'year_id','')::uuid,(select coalesce(max(data_version),1) from bank_transfer_claims where id=c),a->>'kind',(a->>'amount')::numeric);
  end loop;
  for f in select value from jsonb_array_elements(_files) loop
    insert into bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256,created_by) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(select data_version from bank_transfer_claims where id=c),f->>'path',left(coalesce(f->>'name','proof'),255),f->>'mime',(f->>'size')::int,f->>'sha256',auth.uid());
  end loop;
  if nullif(p->>'claimed_ref','') is not null then
    select id into related from bank_transfer_claims where account_id=(p->>'account_id')::uuid and claimed_ref=p->>'claimed_ref' and id<>c order by created_at limit 1;
  end if;
  if related is null then select claim_id into related from bank_transfer_claim_attachments where org_id=(p->>'org_id')::uuid and sha256 in(select value->>'sha256' from jsonb_array_elements(_files)) and claim_id<>c limit 1; end if;
  if related is not null then
    perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set duplicate_suspected=true,related_claim_id=related,revision=revision+1 where id=c;
    insert into bank_transfer_claim_events(claim_id,action,visibility,revision) values(c,'duplicate_suspected','system',(select revision from bank_transfer_claims where id=c));
  end if;
  perform public._bank_claim_notify_staff(c,case when d.claim_id is null then 'طلب جديد' else 'استكمال معلومات' end);
  return c;
end $$;

create or replace function public.bank_claim_abort(_key uuid) returns boolean language plpgsql security definer set search_path=public as $$ declare gid uuid:=public._bank_family_guardian(); begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  delete from bank_claim_drafts where guardian_id=gid and request_key=_key and claim_id is null; return true;
end $$;

create or replace function public.bank_family_claims(_f jsonb default '{}') returns table(id uuid,claim_no text,school_id uuid,school_name text,status text,amount numeric,transfer_date date,created_at timestamptz,updated_at timestamptz) language plpgsql stable security definer set search_path=public as $$ begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  return query select c.id,c.claim_no,c.school_id,s.name,c.status,c.amount,c.transfer_date,c.created_at,c.updated_at from bank_transfer_claims c join schools s on s.id=c.school_id join guardians g on g.id=c.guardian_id
    where g.user_id=auth.uid() and (nullif(_f->>'school','') is null or c.school_id=(_f->>'school')::uuid) and (nullif(_f->>'status','') is null or c.status=_f->>'status') order by c.created_at desc;
end $$;

create or replace function public.bank_family_claim(_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare c record; begin
  select * into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id and g.user_id=auth.uid() where x.id=_id;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  return jsonb_build_object('claim',to_jsonb(c),'allocations',coalesce((select jsonb_agg(to_jsonb(a)) from bank_transfer_claim_allocations a where a.claim_id=c.id),'[]'),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.file_name,'size',a.size,'mime',a.mime,'version',a.version) order by a.created_at) from bank_transfer_claim_attachments a where a.claim_id=c.id),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'note',e.note,'from_status',e.from_status,'to_status',e.to_status,'created_at',e.created_at) order by e.created_at) from bank_transfer_claim_events e where e.claim_id=c.id and e.visibility='guardian'),'[]'));
end $$;

create or replace function public.bank_family_claim_cancel(_id uuid) returns boolean language plpgsql security definer set search_path=public as $$ declare c record; begin
  select * into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id and g.user_id=auth.uid() where x.id=_id for update of x;
  if c.id is null or c.status not in ('submitted','needs_info') then raise exception 'bank: claim cannot be cancelled' using errcode='22023'; end if;
  perform set_config('rikaz.bank_claim_rpc','on',true);
  update bank_transfer_claims set status='cancelled',revision=revision+1,updated_at=now() where id=c.id;
  insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c.id,'cancelled',c.status,'cancelled','guardian',auth.uid(),c.revision+1);
  return true;
end $$;

create or replace function public.bank_claim_attachment_read(_id uuid) returns text language plpgsql stable security definer set search_path=public as $$ declare p text; begin
  select a.storage_path into p from bank_transfer_claim_attachments a join bank_transfer_claims c on c.id=a.claim_id
    left join guardians g on g.id=c.guardian_id and g.user_id=auth.uid()
    where a.id=_id and (g.id is not null or public._bank_claim_ok(c.school_id,'claim_files'));
  if p is null then raise exception 'not allowed' using errcode='42501'; end if; return p;
end $$;

create or replace function public.bank_logo_read(_account uuid) returns text language plpgsql stable security definer set search_path=public as $$ declare p text; begin
  select a.bank_logo_path into p from bank_accounts a where a.id=_account and a.bank_logo_path is not null and (public._bank_can_edit(a.school_id) or public._bank_recon_ok(a.school_id,'view') or public._bank_family_account_ok(a.id));
  if p is null then raise exception 'not allowed' using errcode='42501'; end if; return p;
end $$;

revoke all on function public.bank_family_accounts(),public.bank_family_claim_options(),public.bank_claim_begin(jsonb),public.bank_claim_finish(uuid,jsonb),public.bank_claim_abort(uuid),public.bank_family_claims(jsonb),public.bank_family_claim(uuid),public.bank_family_claim_cancel(uuid),public.bank_claim_attachment_read(uuid),public.bank_logo_read(uuid) from public,anon;
grant execute on function public.bank_family_accounts(),public.bank_family_claim_options(),public.bank_claim_begin(jsonb),public.bank_claim_finish(uuid,jsonb),public.bank_claim_abort(uuid),public.bank_family_claims(jsonb),public.bank_family_claim(uuid),public.bank_family_claim_cancel(uuid),public.bank_claim_attachment_read(uuid),public.bank_logo_read(uuid) to authenticated,service_role;
