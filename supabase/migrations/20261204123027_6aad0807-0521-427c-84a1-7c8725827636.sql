CREATE OR REPLACE FUNCTION private.sv3_visit_act(_id uuid, _rev integer, _action text, _text text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
 declare v sv_scheduled_visits; rid uuid; k text; begin select * into v from sv_scheduled_visits where id=_id for update;
 if not private._sv3_visit_work(v) then raise exception 'غير مصرح'; end if;
 if v.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ أعد تحميلها'; end if;
 if _action='cancel' then if v.state<>'scheduled' or length(trim(coalesce(_text,'')))<3 then raise exception 'إلغاء الزيارة المجدولة يحتاج سببًا'; end if;
 update sv_scheduled_visits set state='cancelled',reason=_text,rev=rev+1,updated_at=now() where id=_id;
 elsif _action='execute' then if v.state<>'scheduled' then raise exception 'تُنفّذ الزيارة المجدولة فقط'; end if;
 -- the follow-up card replaced the classroom support visit; organisations that still only adopted the old form keep using it
 k:=case when (private._sv_form_for(v.org_id,v.school_id,'teacher_followup_card')).id is not null then 'teacher_followup_card' else 'support_visit' end;
 rid:=private._sv3_new_record(v.school_id,k,v.teacher_id,jsonb_build_object('scheduled_at',v.starts_at,'actual_at',now(),'lesson',v.purpose,'visit_kind','مجدولة'));
 update sv_scheduled_visits set state='executed',actual_at=now(),record_id=rid,rev=rev+1,updated_at=now() where id=_id;
 else raise exception 'إجراء غير صالح'; end if;
 perform private._sv_ev(v.org_id,v.school_id,'scheduled_visit',v.id,_action,jsonb_build_object('reason',_text,'record_id',rid)); return rid; end $function$;