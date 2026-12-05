create or replace function public.uniform_images_set(_uniform uuid, _order uuid[], _primary uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare u public.school_uniforms%rowtype; n integer;
begin
  select * into u from public.school_uniforms where id = _uniform for update;
  if u.id is null or not public.is_school_principal(u.school_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not public.year_writable(u.year_id) then raise exception 'العام الدراسي غير متاح للكتابة'; end if;
  select count(*) into n from public.school_uniform_images where uniform_id = _uniform;
  if coalesce(array_length(_order, 1), 0) <> n or (select count(distinct x) from unnest(_order) x) <> n then raise exception 'قائمة الصور غير مكتملة'; end if;
  if exists(select 1 from public.school_uniform_images ui where ui.uniform_id = _uniform and ui.file_id <> all(_order)) then raise exception 'صورة لا تتبع هذا الزي'; end if;
  if _primary is not null and not (_primary = any(_order)) then raise exception 'الصورة الرئيسية غير موجودة'; end if;
  update public.school_uniform_images ui set position = x.ord - 1
  from (select g, ord from unnest(_order) with ordinality as o(g, ord)) x where ui.uniform_id = _uniform and ui.file_id = x.g;
  update public.school_uniform_images set is_primary = (file_id = _primary) where uniform_id = _uniform;
end
$$;
revoke all on function public.uniform_images_set(uuid, uuid[], uuid) from public, anon;
grant execute on function public.uniform_images_set(uuid, uuid[], uuid) to authenticated, service_role;