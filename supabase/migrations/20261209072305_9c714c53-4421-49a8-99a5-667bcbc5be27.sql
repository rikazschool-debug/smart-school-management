create or replace function public.bank_claim_begin(_p jsonb,_files jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); k uuid; d record; v jsonb; c record; total bigint:=0; f jsonb; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_claim_rate_guard(auth.uid()); k:=(_p->>'request_key')::uuid; if k is null then raise exception 'bank: request key required' using errcode='22023'; end if;
  if jsonb_typeof(_files)<>'array' or jsonb_array_length(_files)<1 or jsonb_array_length(_files)>3 then raise exception 'bank: one to three proof files required' using errcode='22023'; end if;
  for f in select value from jsonb_array_elements(_files) loop
    if coalesce(f->>'mime','') not in ('application/pdf','image/png','image/jpeg','image/webp') or coalesce(f->>'sha256','')!~'^[0-9a-f]{64}$' or coalesce(f->>'size','')!~'^[0-9]+$' then raise exception 'bank: invalid attachment metadata' using errcode='22023'; end if;
    if (f->>'size')::bigint<1 or (f->>'size')::bigint>5242880 then raise exception 'bank: attachment size invalid' using errcode='22023'; end if; total:=total+(f->>'size')::bigint;
  end loop; if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  v:=public._bank_claim_validate(_p); gid:=(select id from guardians where user_id=auth.uid() and school_id=(v->>'school_id')::uuid limit 1);
  if gid is null then raise exception 'bank: guardian record does not match account school' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where guardian_id=gid and request_key=k;
  if d.id is not null then
    if d.payload<>v or d.files<>_files then raise exception 'bank: request key reused with different data' using errcode='23505'; end if;
    if d.claim_id is not null and (d.payload->>'claim_id' is null or exists(select 1 from bank_transfer_claims c where c.id=d.claim_id and c.completion_request_key=k)) then return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id))); end if;
    return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',d.payload->>'org_id','school_id',d.payload->>'school_id');
  end if;
  if nullif(_p->>'claim_id','') is not null then
    select * into c from bank_transfer_claims where id=(_p->>'claim_id')::uuid and guardian_id=gid and status='needs_info' for update;
    if c.id is null then raise exception 'bank: claim is not awaiting completion' using errcode='22023'; end if;
    if c.completion_request_key=k then return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'status',c.status)); end if;
    if c.completion_request_key is not null or c.revision<>(_p->>'base_revision')::int then raise exception 'bank: claim changed; reload before completion' using errcode='23505'; end if;
    if (v->>'org_id')::uuid<>c.org_id or (v->>'school_id')::uuid<>c.school_id or (v->>'account_id')::uuid<>c.account_id then raise exception 'bank: completion cannot change claim account' using errcode='22023'; end if;
  end if;
  insert into bank_claim_drafts(guardian_id,claim_id,request_key,payload,files,expires_at) values(gid,nullif(_p->>'claim_id','')::uuid,k,v,_files,now()+interval '2 hours') returning * into d;
  return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',v->>'org_id','school_id',v->>'school_id');
end $$;