create or replace function private._uniform_file_ok(_file uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select exists (
    select 1
    from public.school_uniform_images ui
    join public.files f on f.id = ui.file_id
    join public.school_uniforms u on u.id = ui.uniform_id
    where f.id = _file
      and f.source_type = 'school_uniform'
      and (
        public.is_school_principal(u.school_id)
        or (
          u.status = 'published'
          and exists (
            select 1
            from public.enrollments e
            join public.students st on st.id = e.student_id and coalesce(st.status, 'active') = 'active'
            join public.schools sc on sc.id = e.school_id and sc.is_active
            join public.sections se on se.id = e.section_id and se.school_id = u.school_id and se.year_id = u.year_id
            join public.grades g on g.id = se.grade_id and g.stage_id = u.stage_id
            join public.school_uniform_grades ug on ug.uniform_id = u.id and ug.grade_id = g.id
            where e.school_id = u.school_id
              and e.year_id = u.year_id
              and e.status = 'active'
              and public.is_guardian_of(e.student_id)
          )
        )
      )
  )
$$;
revoke all on function private._uniform_file_ok(uuid) from public, anon, authenticated;
grant execute on function private._uniform_file_ok(uuid) to service_role;