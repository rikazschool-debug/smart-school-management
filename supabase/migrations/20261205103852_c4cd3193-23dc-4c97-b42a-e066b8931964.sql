create policy school_uniforms_rpc_only on public.school_uniforms for all to authenticated using (false) with check (false);
create index school_uniforms_year_idx on public.school_uniforms(year_id);
create index school_uniforms_stage_idx on public.school_uniforms(stage_id);
create index school_uniforms_creator_idx on public.school_uniforms(created_by);

create table public.school_uniform_grades (
  uniform_id uuid not null references public.school_uniforms(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  primary key (uniform_id, grade_id)
);
grant all on public.school_uniform_grades to service_role;
alter table public.school_uniform_grades enable row level security;
create policy school_uniform_grades_rpc_only on public.school_uniform_grades for all to authenticated using (false) with check (false);
create index school_uniform_grades_grade_idx on public.school_uniform_grades(grade_id);

create table public.school_uniform_images (
  id uuid primary key default gen_random_uuid(),
  uniform_id uuid not null references public.school_uniforms(id) on delete cascade,
  file_id uuid not null unique references public.files(id) on delete cascade,
  position integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
grant all on public.school_uniform_images to service_role;
alter table public.school_uniform_images enable row level security;
create policy school_uniform_images_rpc_only on public.school_uniform_images for all to authenticated using (false) with check (false);
create index school_uniform_images_order_idx on public.school_uniform_images(uniform_id, position);