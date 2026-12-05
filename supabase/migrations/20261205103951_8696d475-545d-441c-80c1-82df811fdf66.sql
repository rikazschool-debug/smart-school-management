create or replace function public.can_read_file(_file uuid)
returns boolean language sql stable security definer set search_path = public as $$
 select case
  when exists(select 1 from files where id=_file and source_type='sf_transfer') then private._sf_transfer_file_ok(_file)
  when exists(select 1 from files where id=_file and source_type='sv5_resource') then private._sv5_res_file_ok(_file)
  when exists(select 1 from files where id=_file and source_type='school_uniform') then private._uniform_file_ok(_file)
  else public._can_read_file_before_sv5(_file) end
$$;

drop policy if exists "rikaz uniform images deleted by uploader" on storage.objects;
create policy "rikaz uniform images deleted by uploader" on storage.objects for delete to authenticated using (
  bucket_id = 'rikaz-files' and exists (
    select 1 from public.files f where f.storage_path = objects.name
      and f.source_type = 'school_uniform' and f.uploaded_by = auth.uid()
  )
);