do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public._people_pool_v6'::regproc);
  n := regexp_replace(d, $r$and _pc_ok\(org, auth\.uid\(\), 'create', m\.school_id, m\.user_id, null\) and perm_scope\(org, m\.user_id, 'procurement', 'create'\) is not null\s+and not _mt_ok\(m\.user_id, m\.school_id, 'bus', 'execute'\) and not _mt_ok\(m\.user_id, m\.school_id, 'school', 'execute'\) and $r$, $r$and m.user_id <> auth.uid() and _pc_ok(org, auth.uid(), 'create', m.school_id, m.user_id, null) and $r$);
  if n = d then raise exception 'pc_holder pool pattern not found'; end if;
  execute n;
end $m$;