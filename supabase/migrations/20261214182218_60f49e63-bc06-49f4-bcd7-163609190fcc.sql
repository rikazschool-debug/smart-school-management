ALTER TABLE public.students ADD COLUMN IF NOT EXISTS is_synthetic boolean NOT NULL DEFAULT false;
ALTER TABLE public.guardians ADD COLUMN IF NOT EXISTS is_synthetic boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS students_synthetic_idx ON public.students(school_id) WHERE is_synthetic;