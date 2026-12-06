alter table public.sf_transport add column address text;
-- Preserve the existing authority, accounting/capacity checks and audit event.
do $migration$
declare d text; n text; needle text;
begin
 d:=pg_get_functiondef('public.sf_transport_save(uuid,uuid,integer,jsonb)'::regprocedure);
 needle:=' select * into old from sf_transport where student_id=st.id and year_id=_year and term=_term;';
 if position(needle in d)=0 then raise exception 'transport save preflight mismatch'; end if;
 n:=replace(d,needle,needle||E'\n if _p ? ''address'' and (jsonb_typeof(_p->''address'') not in (''string'',''null'') or length(coalesce(_p->>''address'',''''))>500) then raise exception ''العنوان أطول من المسموح أو غير صالح''; end if;');
 needle:=' perform _sf_event(st.school_id,st.id,''transport_save''';
 if position(needle in n)=0 then raise exception 'transport audit preflight mismatch'; end if;
 n:=replace(n,needle,E' if _p ? ''address'' then update sf_transport set address=nullif(trim(_p->>''address''),'''') where student_id=st.id and year_id=_year and term=_term; end if;\n'||needle);
 execute n;
 d:=pg_get_functiondef('public._cr_transport_confirm_checked(uuid,integer,uuid,integer)'::regprocedure);
 needle:='''starts'',y.start_date));';
 if position(needle in d)=0 then raise exception 'confirmation preflight mismatch'; end if;
 execute replace(d,needle,'''starts'',y.start_date,''address'',r.transport_details->>''address''));');
 -- Existing approved requests remain readable without rewriting historical subscriptions.
 d:=pg_get_functiondef('public.cr_transport_workspace(uuid)'::regprocedure);
 needle:='''transport_type'',t.transport_type,''stage'',cl.stage';
 if position(needle in d)=0 then raise exception 'workspace preflight mismatch'; end if;
 n:=replace(d,needle,'''transport_type'',t.transport_type,''address'',coalesce(t.address,(select r.transport_details->>''address'' from cr_responses r where r.student_id=t.student_id and r.transport_school_id=t.school_id and r.target_year_name=y.name and r.transport_decision=''accepted'' and r.transport_state=''confirmed'' and (r.transport_details->>''duration''=''year'' or r.transport_details->>''duration''=''term''||t.term::text) order by r.updated_at desc,r.id limit 1)),''stage'',cl.stage');
 execute n;
 d:=pg_get_functiondef('public.sf_get(uuid,uuid)'::regprocedure);
 needle:='to_jsonb(t)||jsonb_build_object(''bus''';
 if position(needle in d)=0 then raise exception 'account preflight mismatch'; end if;
 n:=replace(d,needle,'to_jsonb(t)||jsonb_build_object(''address'',coalesce(t.address,(select r.transport_details->>''address'' from cr_responses r join academic_years ay on ay.id=t.year_id where r.student_id=t.student_id and r.transport_school_id=t.school_id and r.target_year_name=ay.name and r.transport_decision=''accepted'' and r.transport_state=''confirmed'' and (r.transport_details->>''duration''=''year'' or r.transport_details->>''duration''=''term''||t.term::text) order by r.updated_at desc,r.id limit 1)),''bus''');
 execute n;
end $migration$;
comment on column public.sf_transport.address is 'Optional bus subscription address; written only by guarded sf_transport_save, inherited from approved continuation requests.';