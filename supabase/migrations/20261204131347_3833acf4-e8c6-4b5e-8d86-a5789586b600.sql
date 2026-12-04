create or replace function public.sv_form_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not (is_org_owner(_org) or private._sv_forms_admin(_org) or exists(select 1 from memberships m where m.user_id=auth.uid() and m.org_id=_org and m.is_active and m.role in ('principal','supervisor','vice_principal','dept_head','teacher'))) then raise exception 'غير مصرح'; end if;
 return coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object(
 'spec',case when a.form_id is null then f.spec else f.spec||jsonb_build_object('create',a.create_roles,'review',a.review_role,'approve',a.approve_role,'access_configured',true) end,
 'access_school_ids',a.school_ids,'school',(select name from schools where id=f.school_id),'creator',case when f.created_by is null then 'النظام' else private._sv_name(f.created_by) end,
 'publisher',case when f.published_by is null then null else private._sv_name(f.published_by) end,'adopter',case when f.adopted_by is null then null else private._sv_name(f.adopted_by) end,'is_template',f.org_id is null,'usable',f.org_id is not null and f.status='published',
 'can_adopt',f.org_id is null and f.status='published' and private._sv_forms_admin(_org) and not exists(select 1 from sv_forms o where o.org_id=_org and o.key=f.key and o.status in ('published','draft','review')),
 'can_edit',f.status='draft' and (case when f.school_id is null then private._sv_forms_admin(_org) else private._sv_principal(f.school_id) or private._sv_forms_admin(_org) end),
 'can_publish',f.status='review' and private._sv_forms_admin(_org) and auth.uid() is distinct from f.created_by and auth.uid() is distinct from f.updated_by)
 order by f.key,(f.org_id is null),f.version desc) from sv_forms f left join sv_form_access a on a.form_id=f.id
 where (f.org_id is null or f.org_id=_org) and (f.status in ('published','archived') or private._sv_forms_admin(_org) or (f.school_id is not null and private._sv_principal(f.school_id)))),'[]');
end $$;