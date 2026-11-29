CREATE OR REPLACE FUNCTION public._au_tpl_choices(_org uuid, _type text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case _type
    when 'letter_template' then (select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',l.name) order by l.name),'[]') from hr_letter_templates l where l.org_id=_org and l.is_active)
    -- same categories the maintenance section offers this group (platform-wide + the group's own), minus «أخرى» which the engine refuses
    when 'mt_category' then (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.sort, c.name),'[]') from mt_categories c
       where (c.org_id is null or c.org_id=_org) and c.active and c.parent_id is null and c.kind='school' and not coalesce(c.is_other,false))
  end
$function$;