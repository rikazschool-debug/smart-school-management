-- group (organization) logo: stamped on every export made from the group view
alter table public.organizations add column if not exists logo_path text;

create or replace function public.org_set_logo(_org uuid, _path text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r organizations; begin
  select * into r from organizations where id=_org for update;
  if r.id is null or not is_org_owner(_org) then raise exception 'ليست لديك صلاحية لهذا الإجراء' using errcode='42501'; end if;
  if _path is not null and split_part(_path,'/',1) <> _org::text then raise exception 'مسار غير صالح'; end if;
  update organizations set logo_path=_path, updated_at=now() where id=_org;
  perform _access_audit(_org, null, 'org_logo', null, null, null, jsonb_build_object('logo', r.logo_path), jsonb_build_object('logo', _path), null);
end $$;
revoke all on function public.org_set_logo(uuid,text) from public, anon;
grant execute on function public.org_set_logo(uuid,text) to authenticated;

create policy "org logos read by org members" on storage.objects for select to authenticated
  using (bucket_id='org-logos' and (public.is_platform_admin() or exists(select 1 from public.memberships m
    where m.user_id=auth.uid() and m.is_active and m.org_id::text = split_part(storage.objects.name,'/',1))));
create policy "org logos written by owner" on storage.objects for insert to authenticated
  with check (bucket_id='org-logos' and exists(select 1 from public.organizations o
    where o.id::text = split_part(storage.objects.name,'/',1) and public.is_org_owner(o.id)));
create policy "org logos deleted by owner" on storage.objects for delete to authenticated
  using (bucket_id='org-logos' and exists(select 1 from public.organizations o
    where o.id::text = split_part(storage.objects.name,'/',1) and public.is_org_owner(o.id)));