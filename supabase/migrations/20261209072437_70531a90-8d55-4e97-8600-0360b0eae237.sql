do $$ declare def text; begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='bank_claim_finish' and pg_get_function_identity_arguments(p.oid)='_draft uuid, _paths jsonb';
  def:=replace(def,'for f in select value from jsonb_array_elements(_paths)','for f in select value as item from jsonb_array_elements(_paths)');
  def:=replace(def,'f->>','f.item->>'); def:=replace(def,'f-''path''','f.item-''path'''); execute def;
end $$;