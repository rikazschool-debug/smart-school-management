CREATE OR REPLACE FUNCTION private._sv_missing_stage2(_spec jsonb, _data jsonb)
 RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$
declare s jsonb; f jsonb; k text; v jsonb; out text[] := '{}'; it jsonb; i int; w jsonb; shown boolean; lab text; code text; e jsonb;
begin
  for s in select * from jsonb_array_elements(coalesce(_spec->'sections','[]')) loop
    for f in select * from jsonb_array_elements(coalesce(s->'fields','[]')) loop
      k := f->>'key'; lab := f->>'label'; v := _data->k; w := f->'when'; shown := true;
      if w is not null then
        shown := case when w ? 'in' then coalesce(_data->>(w->>'field'),'') in (select jsonb_array_elements_text(w->'in')) else coalesce(_data->>(w->>'field'),'') = w->>'eq' end;
      end if;
      continue when not shown or not coalesce((f->>'required')::boolean,false);
      case f->>'type'
      when 'goals' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'goal'),'')='' or coalesce(btrim(it->>'indicator'),'')='' or coalesce(btrim(it->>'baseline'),'')='' or coalesce(btrim(it->>'target'),'')='' then
              out := out || (lab||' '||i||': الهدف والمؤشر وخط الأساس والمستهدف'); end if; end loop; end if;
      when 'actions' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'action'),'')='' or coalesce(btrim(it->>'owner'),'')='' or coalesce(it->>'due','')='' or coalesce(btrim(it->>'evidence'),'')='' then
              out := out || (lab||' '||i||': الإجراء والمسؤول والموعد والشاهد'); end if; end loop; end if;
      when 'recs' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'text'),'')='' or coalesce(it->>'follow_due','')='' then out := out || (lab||' '||i||': التوصية وموعد متابعتها'); end if; end loop; end if;
      when 'list' then
        if jsonb_typeof(v) is distinct from 'array' or not exists(select 1 from jsonb_array_elements_text(v) x where btrim(x)<>'') then out := out || lab; end if;
      when 'checks' then
        if not (coalesce(jsonb_typeof(v->'picked')='array' and jsonb_array_length(v->'picked')>0, false) or coalesce(btrim(v->>'other'),'')<>'') then out := out || lab; end if;
      when 'table' then
        if jsonb_typeof(v) is distinct from 'array' or not exists(select 1 from jsonb_array_elements(v) r, jsonb_each_text(r) c where btrim(c.value)<>'') then out := out || lab; end if;
      when 'participation' then
        if jsonb_typeof(v->'cells') is distinct from 'array' or not exists(select 1 from jsonb_array_elements_text(v->'cells') c where c ~ '^\d+$' and c::int>0) then out := out || lab; end if;
      when 'signature' then
        if coalesce(btrim(v->>'name'),'')='' then out := out || lab; end if;
      when 'indicators' then
        for it in select * from jsonb_array_elements(coalesce(f->'items','[]')) loop
          code := it->>'code'; e := v->code;
          if e is null or (coalesce(e->>'level','')='' and coalesce(e->>'state','') not in ('nl','na')) then out := out || (lab||': '||(it->>'label'));
          elsif e->>'state'='na' and coalesce(btrim(e->>'reason'),'')='' then out := out || (lab||': سبب «لا ينطبق» في '||(it->>'label')); end if;
        end loop;
      else
        if v is null or jsonb_typeof(v)='null' or btrim(v #>> '{}')='' then out := out || lab; end if;
      end case;
    end loop;
  end loop;
  return out; end $function$;