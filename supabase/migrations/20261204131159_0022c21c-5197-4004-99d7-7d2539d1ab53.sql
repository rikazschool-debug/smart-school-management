create table public.sv_form_access (
 form_id uuid primary key references public.sv_forms(id) on delete cascade,
 school_ids uuid[] not null, create_roles text[] not null,
 review_role text not null, approve_role text not null,
 rev int not null default 1, updated_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
grant select on public.sv_form_access to authenticated;
grant all on public.sv_form_access to service_role;
alter table public.sv_form_access enable row level security;
-- RPC-only: intentionally no direct authenticated policies.
create or replace function public.sv_form_access_get(_form uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare f sv_forms; a sv_form_access;
begin
 select * into f from sv_forms where id=_form;
 if f.id is null or f.org_id is null or not private._sv_forms_admin(f.org_id) then raise exception 'غير مصرح'; end if;
 select * into a from sv_form_access where form_id=_form;
 return jsonb_build_object('configured',a.form_id is not null,'school_ids',coalesce(a.school_ids,'{}'::uuid[]),'create_roles',coalesce(a.create_roles,array(select jsonb_array_elements_text(coalesce(f.spec->'create','[]')))), 'review_role',coalesce(a.review_role,'principal'),'approve_role',coalesce(a.approve_role,f.spec->>'approve','principal'),'rev',coalesce(a.rev,0),'updated_at',a.updated_at);
end $$;
create or replace function public.sv_form_access_save(_form uuid,_rev int,_schools uuid[],_create text[],_review text,_approve text) returns void language plpgsql security definer set search_path=public as $$
declare f sv_forms; a sv_form_access; ids uuid[];
begin
 select * into f from sv_forms where id=_form for update;
 if f.id is null or f.org_id is null or f.status<>'published' or not private._sv_forms_admin(f.org_id) then raise exception 'الإتاحة لإصدار معتمد وبصلاحية إدارة النماذج فقط'; end if;
 if _schools is null or cardinality(_schools)=0 then raise exception 'اختر مدرسة واحدة على الأقل'; end if;
 select array_agg(distinct x) into ids from unnest(_schools) x;
 if exists(select 1 from unnest(ids) x where not exists(select 1 from schools s where s.id=x and s.org_id=f.org_id and s.is_active and (f.school_id is null or f.school_id=s.id))) then raise exception 'مدرسة خارج نطاق المؤسسة أو غير مفعلة'; end if;
 if _create is null or cardinality(_create)=0 or not (_create <@ array['supervisor','principal','dept_head','teacher']::text[]) or array_position(_create,null) is not null then raise exception 'اختر أدوار التعبئة المسموح بها'; end if;
 if _review is null or _review not in ('principal','org_owner','delegate') or _approve is null or _approve not in ('principal','org_owner','delegate') then raise exception 'دور المراجعة أو الاعتماد غير صالح'; end if;
 select * into a from sv_form_access where form_id=_form;
 if coalesce(a.rev,0) is distinct from _rev then raise exception 'تغيرت الإتاحة؛ أعد تحميل الشاشة'; end if;
 if a.form_id is not null and a.school_ids @> ids and ids @> a.school_ids and a.create_roles=_create and a.review_role=_review and a.approve_role=_approve then return; end if;
 insert into sv_form_access(form_id,school_ids,create_roles,review_role,approve_role,updated_by) values(_form,ids,_create,_review,_approve,auth.uid())
 on conflict(form_id) do update set school_ids=excluded.school_ids,create_roles=excluded.create_roles,review_role=excluded.review_role,approve_role=excluded.approve_role,rev=sv_form_access.rev+1,updated_by=auth.uid(),updated_at=now();
 perform private._sv_ev(f.org_id,f.school_id,'form',f.id,'availability',jsonb_build_object('schools',ids,'create',_create,'review',_review,'approve',_approve));
end $$;
revoke all on function public.sv_form_access_get(uuid),public.sv_form_access_save(uuid,int,uuid[],text[],text,text) from public,anon;
grant execute on function public.sv_form_access_get(uuid),public.sv_form_access_save(uuid,int,uuid[],text[],text,text) to authenticated,service_role;
create or replace function private._sv_form_for(_org uuid,_school uuid,_key text) returns public.sv_forms language sql stable security definer set search_path=public as $$
 select jsonb_populate_record(null::public.sv_forms,to_jsonb(f)||jsonb_build_object('spec',case when a.form_id is null then f.spec else f.spec||jsonb_build_object('create',a.create_roles,'review',a.review_role,'approve',a.approve_role,'access_configured',true) end))
 from sv_forms f left join sv_form_access a on a.form_id=f.id
 where f.key=_key and f.status='published' and f.org_id=_org and (f.school_id=_school or f.school_id is null) and (a.form_id is null or _school=any(a.school_ids))
 order by (f.school_id is not null) desc,f.version desc limit 1 $$;
create or replace function private._sv_access_role(r public.sv_records,_role text) returns boolean language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and auth.uid()<>r.author_id and auth.uid() is distinct from r.handled_by and case _role
 when 'principal' then private._sv_principal(r.school_id)
 when 'org_owner' then is_org_owner(r.org_id)
 when 'delegate' then private._sv_deleg('approve',r.org_id,r.school_id,r.form_key,r.id)
 else false end $$;
revoke all on function private._sv_access_role(public.sv_records,text) from public,anon,authenticated;
grant execute on function private._sv_access_role(public.sv_records,text) to service_role;
create or replace function private._sv_can_approve(r public.sv_records) returns boolean language sql stable security definer set search_path=public as $$
 select case when coalesce((r.form_snapshot->'spec'->>'access_configured')::boolean,false) then private._sv_access_role(r,r.form_snapshot->'spec'->>'approve') else
 auth.uid()<>r.author_id and auth.uid() is distinct from r.handled_by and coalesce(r.form_snapshot->'spec'->>'approve','principal')<>'none' and (
 case when r.form_key='minutes' and r.data->>'meeting_kind'='اجتماع المجموعة' then is_org_owner(r.org_id) or private._sv_deleg('approve',r.org_id,r.school_id,r.form_key,r.id)
 else (private._sv_principal(r.school_id) and not exists(select 1 from memberships m where m.user_id=r.author_id and m.school_id=r.school_id and m.role='principal' and m.is_active))
 or (is_org_owner(r.org_id) and exists(select 1 from memberships m where m.user_id=r.author_id and m.school_id=r.school_id and m.role='principal' and m.is_active)) or private._sv_deleg('approve',r.org_id,r.school_id,r.form_key,r.id) end) end $$;
create or replace function public.sv_rec_review(_id uuid,_rev int,_text text) returns void language plpgsql security definer set search_path=public as $$
declare r sv_records;
begin
 perform private._sv3_record_guard(_id,false);
 select * into r from sv_records where id=_id for update;
 if r.id is null or r.status<>'submitted' or not coalesce((r.form_snapshot->'spec'->>'access_configured')::boolean,false) or not private._sv_access_role(r,r.form_snapshot->'spec'->>'review') then raise exception 'غير مصرح بالمراجعة'; end if;
 if r.rev is distinct from _rev then raise exception 'تغير السجل؛ أعد تحميله'; end if;
 if length(btrim(coalesce(_text,'')))<5 then raise exception 'اكتب سبب الإعادة'; end if;
 update sv_records set status='needs_info',needs_reason=_text,rev=rev+1,updated_at=now() where id=_id returning * into r;
 insert into sv_record_versions(record_id,rev,status,data,actor) values(r.id,r.rev,r.status,r.data,auth.uid());
 perform private._sv_ev(r.org_id,r.school_id,'record',r.id,'request_info',jsonb_build_object('text',_text));
end $$;
revoke all on function public.sv_rec_review(uuid,int,text) from public,anon;
grant execute on function public.sv_rec_review(uuid,int,text) to authenticated,service_role;
create or replace function private._sv_rec_json(r public.sv_records) returns jsonb language sql stable security definer set search_path=public as $$
 select to_jsonb(r)-'form_snapshot'||jsonb_build_object('title',r.form_snapshot->>'title','author',private._sv_name(r.author_id),'handler',case when r.handled_by is null then null else private._sv_name(r.handled_by) end,'teacher',(select coalesce(display_name,full_name) from teachers where id=r.teacher_id),'school',(select name from schools where id=r.school_id),'approver',case when r.approved_by is null then null else private._sv_name(r.approved_by) end,'can_work',private._sv_can_work(r) and r.status in ('draft','needs_info'),'can_approve',private._sv_can_approve(r) and r.status='submitted','can_review',r.status='submitted' and coalesce((r.form_snapshot->'spec'->>'access_configured')::boolean,false) and private._sv_access_role(r,r.form_snapshot->'spec'->>'review'),'can_reopen',private._sv_can_approve(r) and r.status='approved','is_teacher',private._sv_is_teacher(r.teacher_id),'needs_handover',r.status in ('draft','needs_info') and r.handled_by is null and r.assignment_id is not null and exists(select 1 from sv_assignments a where a.id=r.assignment_id and (a.ends_at<=now() or a.cancelled_at is not null))) $$;