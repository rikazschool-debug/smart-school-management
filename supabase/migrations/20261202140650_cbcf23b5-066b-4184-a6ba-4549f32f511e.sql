create or replace function public._sf_bank_gate_trg() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if new.method='bank' and coalesce(current_setting('rikaz.sf_transfer_ok',true),'')<>'on' then
    raise exception 'الحوالة البنكية تُسجَّل من مسار الحوالات لتصل إلى مراجعة المحاسب' using errcode='42501';
  end if;
  return new;
end $function$;

do $mig$
declare r record; def text;
begin
  for r in select * from (values
    ('api_inbox_decide', $a$cid := sf_collect(i.student_id, i.id, i.payload);$a$,
       $b$cid := case when i.payload->>'method'='bank' then sf_transfer_submit(i.student_id, i.id, i.payload) else sf_collect(i.student_id, i.id, i.payload) end;$b$),
    ('sf_transfer_decide', $a$  if _approve then
    if cid is null then$a$,
       $b$  if _approve then
    if cid is not null and exists(select 1 from sf_collections where id=cid and status='reversed') then raise exception 'أُلغي سند هذه الحوالة؛ ارفضها لإغلاق المراجعة'; end if;
    if cid is null then$b$)
  ) as t(fn, old, new)
  loop
    select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname = r.fn and p.pronamespace = 'public'::regnamespace;
    if (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 then raise exception 'migration guard: % rule not found exactly once', r.fn; end if;
    execute replace(def, r.old, r.new);
  end loop;
end $mig$;