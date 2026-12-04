-- ============ links from supervision records to the sections they feed ============
-- A trip report points at the trip it was written for; a remedial card points at the plan it is
-- followed up in. One link per record, written only through the RPC below.
create table public.sv_record_links (
  record_id uuid primary key references public.sv_records(id) on delete cascade,
  kind text not null check (kind in ('trip','edu_plan')),
  target_id uuid not null,
  note text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.sv_record_links to authenticated;
grant all on public.sv_record_links to service_role;
alter table public.sv_record_links enable row level security;
-- RPC-only: intentionally no direct authenticated policies.
create index if not exists sv_record_links_target_idx on public.sv_record_links (target_id);

create or replace function private.sv_record_link(_record uuid, _rev integer, _kind text, _target uuid, _note text)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare r sv_records; e evt_items; d edu_records; t text; begin
  select * into r from sv_records where id=_record for update;
  if r.id is null or not private._sv3_record_work(r) then raise exception 'الربط للمخوّل الساري على السجل'; end if;
  if r.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ أعد تحميل السجل'; end if;
  if _target is null then raise exception 'اختر السجل المراد ربطه'; end if;
  if _kind='trip' and r.form_key<>'trip_report' then raise exception 'ربط الرحلة لتقرير الرحلة فقط'; end if;
  if _kind='edu_plan' and r.form_key not in ('remedial_student_card','achievement_plan') then raise exception 'ربط الخطة العلاجية لبطاقات المتابعة فقط'; end if;
  if _kind='trip' then
    select * into e from evt_items where id=_target;
    if e.id is null or e.kind<>'trip' or e.school_id<>r.school_id or not public._evt_ok(e.id,'view') then
      raise exception 'الرحلة غير متاحة لك في هذه المدرسة'; end if;
    t := e.title;
  elsif _kind='edu_plan' then
    select * into d from edu_records where id=_target;
    if d.id is null or d.school_id<>r.school_id or d.kind not in ('teacher_plan','student_plan') or not public._edu_read(d) then
      raise exception 'الخطة العلاجية غير متاحة في هذه المدرسة'; end if;
    t := d.title;
  else raise exception 'نوع الربط غير معروف'; end if;
  insert into sv_record_links(record_id,kind,target_id,note,created_by)
    values (_record,_kind,_target,trim(coalesce(_note,'')),auth.uid())
    on conflict (record_id) do update set kind=excluded.kind, target_id=excluded.target_id, note=excluded.note, updated_at=now();
  perform private._sv_ev(r.org_id,r.school_id,'record',r.id,'link',jsonb_build_object('kind',_kind,'target',_target,'title',t,'text',trim(coalesce(_note,''))));
end $f$;
create or replace function public.sv_record_link(_record uuid,_rev integer,_kind text,_target uuid,_note text)
returns void language sql set search_path to 'public' as $f$ select private.sv_record_link(_record,_rev,_kind,_target,_note) $f$;
revoke all on function private.sv_record_link(uuid,integer,text,uuid,text) from public, anon;
revoke all on function public.sv_record_link(uuid,integer,text,uuid,text) from public, anon;
grant execute on function public.sv_record_link(uuid,integer,text,uuid,text) to authenticated;
grant execute on function private.sv_record_link(uuid,integer,text,uuid,text) to authenticated;

-- what a record is linked to, and what its writer may link it to
create or replace function private.sv_record_links(_record uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare r sv_records; l sv_record_links; begin
  select * into r from sv_records where id=_record;
  if r.id is null or not private._sv3_record_read(r) then raise exception 'السجل خارج النطاق الساري'; end if;
  select * into l from sv_record_links where record_id=_record;
  return jsonb_build_object(
    'linked', l.record_id is not null,
    'kind', l.kind, 'target', l.target_id, 'note', coalesce(l.note,''),
    'title', case when l.kind='trip' then (select e.title from evt_items e where e.id=l.target_id and public._evt_ok(e.id,'view'))
                  when l.kind='edu_plan' then (select d.title from edu_records d where d.id=l.target_id and public._edu_read(d)) end,
    'status', case when l.kind='edu_plan' then (select d.status from edu_records d where d.id=l.target_id and public._edu_read(d)) end,
    'at', l.updated_at, 'by', case when l.record_id is null then null else private._sv_name(l.created_by) end,
    'can_link', private._sv3_record_work(r),
    'kinds', case when r.form_key='trip_report' then array['trip']
                  when r.form_key in ('remedial_student_card','achievement_plan') then array['edu_plan']
                  else array[]::text[] end,
    'trips', case when private._sv3_record_work(r) then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'title',e.title) order by e.created_at desc) from evt_items e where e.school_id=r.school_id and e.kind='trip' and public._evt_ok(e.id,'view')),'[]') else '[]'::jsonb end,
    'plans', case when private._sv3_record_work(r) then coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title) order by d.created_at desc) from edu_records d where d.school_id=r.school_id and d.kind in ('teacher_plan','student_plan') and public._edu_read(d)),'[]') else '[]'::jsonb end);
end $f$;
create or replace function public.sv_record_links(_record uuid) returns jsonb language sql stable set search_path to 'public' as $f$ select private.sv_record_links(_record) $f$;
revoke all on function private.sv_record_links(uuid) from public, anon;
revoke all on function public.sv_record_links(uuid) from public, anon;
grant execute on function public.sv_record_links(uuid) to authenticated;
grant execute on function private.sv_record_links(uuid) to authenticated;