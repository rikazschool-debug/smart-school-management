CREATE OR REPLACE FUNCTION public._pc_disb_json(d pc_disb, _uid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'target', d.target, 'school_id', d.school_id,
    'school', (select name from schools where id=d.school_id), 'other_place', d.other_place, 'status', d.status, 'requested_total', d.requested_total, 'approved_total', d.approved_total,
    'creator', _pc_name(d.created_by), 'created_by', d.created_by, 'created_at', d.created_at, 'approved_by', _pc_name(d.approved_by), 'approved_at', d.approved_at,
    'pay_date', d.pay_date, 'commissioned_by', _pc_name(d.commissioned_by), 'commissioned_at', d.commissioned_at,
    'kinds', (select coalesce(jsonb_agg(distinct kind), '[]') from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'descriptions', (select coalesce(string_agg(description, ' ' order by pos), '') from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'paid_at', d.paid_at, 'paid_by', _pc_name(d.paid_by), 'paid_note', d.paid_note, 'rev', d.rev,
    'current_total', (select coalesce(sum(amount),0) from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'pending', (select count(*) from pc_disb_lines where disb_id=d.id and status='pending'),
    'rejected', (select count(*) from pc_disb_lines where disb_id=d.id and status='rejected'),
    'approved_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status='approved'),
    'active_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status<>'deleted'))
$function$;