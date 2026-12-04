create or replace function private._sv3_visit_save_before_peer(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare k text:=coalesce(_p->>'kind','classroom'); pid uuid:=nullif(_p->>'plan_id','')::uuid; pk text; n int; vis uuid;
begin
 if pid is not null then select kind into pk from sv_plan_details where record_id=pid;
  if (k='peer' and pk is distinct from 'peer') or (k='classroom' and pk='peer') then raise exception 'نوع الخطة لا يطابق نوع الزيارة'; end if;
 end if;
 if k='peer' then
  n:=jsonb_array_length(coalesce(_p->'participant_ids','[]'::jsonb));
  if n<>1 then raise exception 'الزيارة التبادلية تحتاج معلمًا زائرًا واحدًا محددًا'; end if;
  vis:=(_p->'participant_ids'->>0)::uuid;
  if vis=nullif(_p->>'teacher_id','')::uuid then raise exception 'المعلم الزائر يجب أن يختلف عن المعلم المُزار'; end if;
  if not exists(select 1 from teachers where id=vis and school_id=nullif(_p->>'school_id','')::uuid) then raise exception 'المعلم الزائر ليس من المدرسة نفسها'; end if;
 end if;
 return private._sv3_visit_save_impl(_id,_rev,_p);
end $$;