create table public.school_uniforms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year_id uuid not null references public.academic_years(id) on delete restrict,
  stage_id uuid not null references public.stages(id) on delete restrict,
  name text not null,
  description text,
  supplier_name text,
  supplier_address text,
  map_url text,
  status text not null default 'draft' check (status in ('draft','published','hidden')),
  rev integer not null default 1,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant all on public.school_uniforms to service_role;
alter table public.school_uniforms enable row level security;
create index school_uniforms_list_idx on public.school_uniforms(school_id, year_id, status);