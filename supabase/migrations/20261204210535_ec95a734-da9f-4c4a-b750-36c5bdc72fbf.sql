-- Availability chooses who reviews/approves, never whether an approval stage exists: that belongs to the
-- approved template's own workflow. A template declaring "none" keeps it; one declaring an approver keeps one.
create or replace function public.sv_form_access_save(_form uuid,_rev int,_schools uuid[],_create text[],_review text,_approve text) returns void language plpgsql security definer set search_path=public as $$
declare f sv_forms; a sv_form_access; ids uuid[]; declared text := 'none';
begin
 select * into f from sv_forms where id=_form for update;
 if f.id is null or f.org_id is null or f.status<>'published' or not private._sv_forms_admin(f.org_id) then raise exception 'الإتاحة لإصدار معتمد وبصلاحية إدارة النماذج فقط'; end if;
 if _schools is null or cardinality(_schools)=0 then raise exception 'اختر مدرسة واحدة على الأقل'; end if;
 select array_agg(distinct x) into ids from unnest(_schools) x;
 if exists(select 1 from unnest(ids) x where not exists(select 1 from schools s where s.id=x and s.org_id=f.org_id and s.is_active and (f.school_id is null or f.school_id=s.id))) then raise exception 'مدرسة خارج نطاق المؤسسة أو غير مفعلة'; end if;
 if _create is null or cardinality(_create)=0 or not (_create <@ array['supervisor','principal','dept_head','teacher']::text[]) or array_position(_create,null) is not null then raise exception 'اختر أدوار التعبئة المسموح بها'; end if;
 if _review is null or _review not in ('principal','org_owner','delegate') then raise exception 'دور المراجعة أو الاعتماد غير صالح'; end if;
 declared := coalesce(f.spec->>'approve','principal');
 if declared = 'none' then
   if _approve is distinct from 'none' then raise exception 'هذا النموذج لا يتضمن مرحلة اعتماد؛ اترك «لا يوجد اعتماد»'; end if;
 else
   if _approve is null or _approve not in ('principal','org_owner','delegate') then raise exception 'دور الاعتماد غير صالح لهذا النموذج'; end if;
 end if;
 select * into a from sv_form_access where form_id=_form;
 if coalesce(a.rev,0) is distinct from _rev then raise exception 'تغيرت الإتاحة؛ أعد تحميل الشاشة'; end if;
 if a.form_id is not null and a.school_ids @> ids and ids @> a.school_ids and a.create_roles=_create and a.review_role=_review and a.approve_role=_approve then return; end if;
 insert into sv_form_access(form_id,school_ids,create_roles,review_role,approve_role,updated_by) values(_form,ids,_create,_review,_approve,auth.uid())
 on conflict(form_id) do update set school_ids=excluded.school_ids,create_roles=excluded.create_roles,review_role=excluded.review_role,approve_role=excluded.approve_role,rev=sv_form_access.rev+1,updated_by=auth.uid(),updated_at=now();
 perform private._sv_ev(f.org_id,f.school_id,'form',f.id,'availability',jsonb_build_object('schools',ids,'create',_create,'review',_review,'approve',_approve));
end $$;
revoke all on function public.sv_form_access_save(uuid,int,uuid[],text[],text,text) from public,anon;
grant execute on function public.sv_form_access_save(uuid,int,uuid[],text[],text,text) to authenticated,service_role;