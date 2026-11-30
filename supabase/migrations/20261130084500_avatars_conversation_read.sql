-- avatars bucket: allow reading another user's profile photo when that user shares
-- an ACTIVE conversation membership with the viewer. Additive SELECT policy only;
-- the existing "avatars own read/insert/update/delete" policies are untouched, and
-- no write or delete access changes.
--
-- The gate mirrors what the app already exposes to the viewer:
--   * active co-membership in the same conversation (both left_at is null)
--   * conv_access_ok: the conversation itself is accessible to the viewer
--   * _cg_sender_visible: members masked from the viewer in private class groups
--     stay hidden (same rule the members/messages read policies already apply)
-- No school-boundary widening: unrelated users in the same school get nothing.
-- The object owner is the first path folder (<uid>/avatar-...), compared as text
-- so a malformed path can never error the policy.

create policy "avatars conversation read" on storage.objects for select to authenticated using (
  bucket_id = 'avatars'
  and exists (
    select 1
    from public.conversation_members mine
    join public.conversation_members theirs
      on theirs.conversation_id = mine.conversation_id and theirs.left_at is null
    where mine.user_id = auth.uid()
      and mine.left_at is null
      and theirs.user_id <> auth.uid()
      and theirs.user_id::text = (storage.foldername(objects.name))[1]
      and public.conv_access_ok(mine.conversation_id)
      and public._cg_sender_visible(mine.conversation_id, theirs.user_id)
  )
);
