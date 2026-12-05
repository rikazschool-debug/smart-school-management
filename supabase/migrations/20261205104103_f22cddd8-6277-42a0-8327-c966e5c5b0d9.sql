create or replace function public.uniform_file_add(_uniform uuid, _name text, _mime text, _size bigint)
returns table(id uuid, storage_path text)
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.school_uniforms%rowtype;
  pol public.file_policies%rowtype;
  fid uuid := gen_random_uuid();
  path text;
begin
  select * into u from public.school_uniforms where school_uniforms.id = _uniform;
  if u.id is null or not public.is_school_principal(u.school_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not public.year_writable(u.year_id) then raise exception 'العام الدراسي غير متاح للكتابة'; end if;
  if _mime not in ('image/png', 'image/jpeg', 'image/webp') then raise exception 'صيغة الصورة غير مسموحة'; end if;
  if _size <= 0 then raise exception 'الصورة فارغة'; end if;
  select * into pol from public.file_policies where school_id = u.school_id;
  if pol.school_id is not null and _size > pol.max_bytes then raise exception 'حجم الصورة يتجاوز الحد المسموح'; end if;
  if _size > 10485760 then raise exception 'حجم الصورة يتجاوز ١٠ ميغابايت'; end if;
  path := u.school_id::text || '/' || fid::text;
  insert into public.files(id, school_id, storage_path, name, mime_type, size_bytes, source_type, source_id)
  values (fid, u.school_id, path, left(_name, 200), _mime, _size, 'school_uniform', _uniform);
  insert into public.school_uniform_images(uniform_id, file_id, position, is_primary)
  values (_uniform, fid, coalesce((select max(position) + 1 from public.school_uniform_images where uniform_id = _uniform), 0),
    not exists(select 1 from public.school_uniform_images where uniform_id = _uniform));
  return query select fid, path;
end
$$;
revoke all on function public.uniform_file_add(uuid, text, text, bigint) from public, anon;
grant execute on function public.uniform_file_add(uuid, text, text, bigint) to authenticated, service_role;

create or replace function public.uniform_file_delete(_file uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare u public.school_uniforms%rowtype;
begin
  select us.* into u from public.files f join public.school_uniform_images ui on ui.file_id = f.id
  join public.school_uniforms us on us.id = ui.uniform_id
  where f.id = _file and f.source_type = 'school_uniform';
  if u.id is null or not public.is_school_principal(u.school_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not public.year_writable(u.year_id) then raise exception 'العام الدراسي غير متاح للكتابة'; end if;
  delete from public.files where id = _file;
end
$$;
revoke all on function public.uniform_file_delete(uuid) from public, anon;
grant execute on function public.uniform_file_delete(uuid) to authenticated, service_role;
