CREATE OR REPLACE FUNCTION public._no_branch_academics() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
begin
  if exists(select 1 from schools where id=NEW.school_id and kind='branch') then raise exception 'هذا ف��ع غير تعليمي؛ الأقسام المدرسية غير متاحة فيه' using errcode='42501'; end if;
  return NEW;
end $$;
REVOKE EXECUTE ON FUNCTION public._no_branch_academics() FROM public, anon, authenticated;
DO $$ declare t text; begin
  foreach t in array array['stages','grades','sections','enrollments','courses','homework','timetables'] loop
    execute format('CREATE TRIGGER no_branch_academics BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public._no_branch_academics()', t);
  end loop;
  foreach t in array array['sections','enrollments','courses','homework','timetables'] loop
    execute format('CREATE POLICY "Past year needs a grant" ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.year_allowed(year_id))', t);
  end loop;
end $$;