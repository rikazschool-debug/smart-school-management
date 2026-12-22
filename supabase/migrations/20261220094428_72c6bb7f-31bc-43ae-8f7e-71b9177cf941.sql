do $$ declare f text; old_clause text := 'from memberships m where m.school_id=r.school_id and m.is_active and m.role in (''vice_principal'',''principal'',''student_affairs'');'; begin
select pg_get_functiondef(p.oid) into strict f from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='pickup_arrived';
if position(old_clause in f)=0 then raise exception 'pickup_arrived recipient drift'; end if;
f:=replace(f,old_clause,'from public._att_approval_recipients(r.school_id) m;');
f:=replace(f,'''/app/pickup'', ''pickup-lock:''','''/app/attendance'', ''pickup-lock:''');
execute f;
end $$;