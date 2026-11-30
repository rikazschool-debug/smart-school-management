-- my_conversations: also return the other participant's avatar_path.
-- Visibility is unchanged: the path comes from the same profiles join that already
-- returns the counterpart's display name, under the same gates (active membership,
-- conv_access_ok, school filter). Group conversations return null (no single
-- counterpart). The avatars bucket storage policies are NOT touched: reading the
-- object itself still follows the existing rules, and clients must fall back to
-- initials when the field is null or the object cannot be read.

drop function public.my_conversations(uuid);
create function public.my_conversations(_school uuid default null) returns table(
  id uuid, kind text, group_type text, title text, school_id uuid, school_name text, student_name text, counterpart text,
  last_body text, last_at timestamptz, last_seq bigint, unread bigint, muted boolean, archived boolean, status text, my_role text, send_block text,
  section_id uuid, section_label text, allow_replies boolean, post_policy text, allow_attachments boolean, avatar_path text)
language sql stable security definer set search_path=public as $$
  select c.id, c.kind, c.group_type,
    case when c.kind='group' then c.title else coalesce(
      (select string_agg(p.full_name, '، ') from conversation_members o join profiles p on p.id=o.user_id where o.conversation_id=c.id and o.left_at is null and o.user_id<>auth.uid()),
      (select string_agg(p.full_name, '، ') from conversation_members o join profiles p on p.id=o.user_id where o.conversation_id=c.id and o.user_id<>auth.uid()), 'محادثة') end,
    c.school_id, s.name,
    (select st.full_name from students st where st.id=c.student_id),
    case when c.kind='family' then case when c.staff_user_id=auth.uid() then 'ولي الأمر' else case c.staff_kind when 'teacher' then 'المعلم' else 'الإدارة' end end
         when c.kind='student' then case when c.staff_user_id=auth.uid() then 'الطالب' else 'المعلم' end else null end,
    (select case when x.deleted_at is not null then 'رسالة محذوفة' when x.body='' then '📎 مرفق' else left(x.body, 80) end from messages x where x.conversation_id=c.id and x.created_at>=m.visible_from order by x.seq desc limit 1),
    coalesce(c.last_message_at, c.created_at), c.last_seq,
    (select count(*) from messages x where x.conversation_id=c.id and x.seq>m.last_read_seq and x.sender_id<>auth.uid() and x.deleted_at is null and x.created_at>=m.visible_from),
    m.muted, m.archived, c.status, m.role, conv_send_block(c.id),
    c.section_id, (select g.name || ' / ' || se.name from sections se join grades g on g.id=se.grade_id where se.id=c.section_id),
    c.allow_replies, c.post_policy, c.allow_attachments,
    case when c.kind='group' then null::text else coalesce(
      (select p.avatar_path from conversation_members o join profiles p on p.id=o.user_id where o.conversation_id=c.id and o.left_at is null and o.user_id<>auth.uid() order by o.joined_at limit 1),
      (select p.avatar_path from conversation_members o join profiles p on p.id=o.user_id where o.conversation_id=c.id and o.user_id<>auth.uid() order by o.joined_at limit 1)) end
  from conversation_members m join conversations c on c.id=m.conversation_id left join schools s on s.id=c.school_id
  where m.user_id=auth.uid() and m.left_at is null and conv_access_ok(c.id) and (_school is null or c.school_id=_school or c.school_id is null)
  order by coalesce(c.last_message_at, c.created_at) desc
$$;

revoke execute on function public.my_conversations(uuid) from public, anon;
grant execute on function public.my_conversations(uuid) to authenticated;
