REVOKE EXECUTE ON FUNCTION public._grade_offered(uuid,uuid) FROM authenticated;
CREATE INDEX IF NOT EXISTS school_year_grades_grade_idx ON public.school_year_grades(grade_id);
CREATE INDEX IF NOT EXISTS school_year_grades_school_idx ON public.school_year_grades(school_id);