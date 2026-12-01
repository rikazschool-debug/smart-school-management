CREATE OR REPLACE FUNCTION public.student_place_year(_student uuid, _section uuid, _year uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare sc sections;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into sc from sections where id=_section;
  if sc.id is null or _year is null or sc.year_id<>_year then raise exception 'الشعبة لا تتبع العام الدراسي المفتوح'; end if;
  if not _grade_offered(_year, sc.grade_id) then raise exception 'الصف غير متاح لهذه المدرسة في العام ا��محدد'; end if;
  return student_place(_student,_section);
end $$;
REVOKE ALL ON FUNCTION public.student_place_year(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_place_year(uuid,uuid,uuid) TO authenticated, service_role;