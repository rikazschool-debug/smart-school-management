-- Connected services (Maqsam/WATI) continuity check on the authorized TEST project only. Everything runs in one transaction
-- that always ends with RAISE EXCEPTION, so nothing is kept. Replays the same provider event twice and checks one update.
do $$
declare
  org uuid := 'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074';
  inst text; ref text; ob uuid := '0be685ef-2f77-4606-bbb6-0385afa21e18';
  c1 tid; c2 tid; s1 text; s2 text; r1 boolean; r2 boolean;
  m record; ev jsonb; k text := 'inttest-' || md5(clock_timestamp()::text); n int; ms1 text; mc1 tid; mc2 tid; j1 jsonb; j2 jsonb;
  call jsonb; calls_before int; calls_after int; st text; dur int;
  out jsonb := '[]';
  wa_conn int; mq_links int; mq_cred int; hooks int;
begin
  -- 1. WATI delivery status for an outgoing Rikaz message (same function the webhook calls first)
  select instance into inst from rk_delivery_config limit 1;
  ref := 'rk-' || inst || '-inttest-1';
  update evt_outbox set delivery_ref = ref, status = 'accepted' where id = ob;
  r1 := _rk_delivery_status(ref, 'delivered');
  select status, ctid into s1, c1 from evt_outbox where id = ob;
  r2 := _rk_delivery_status(ref, 'delivered');
  select status, ctid into s2, c2 from evt_outbox where id = ob;
  out := out || jsonb_build_object('t', 'wati outbox delivered replay: updated once', 'ok', r1 and s1 = 'delivered' and s2 = 'delivered' and c1 = c2);
  r2 := _rk_delivery_status(ref, 'sent');
  select status into s2 from evt_outbox where id = ob;
  out := out || jsonb_build_object('t', 'wati outbox status never goes backwards', 'ok', s2 = 'delivered');

  -- 2. WATI inbox event stored once by dedupe key, message status updated once
  select mm.*, c.wati_conv_id into m from wa_messages mm join wa_conversations c on c.id = mm.conversation_id
    where mm.direction = 'out' and mm.status = 'delivered' and mm.wati_msg_id is not null order by mm.created_at desc limit 1;
  ev := jsonb_build_object('eventType', 'sentMessageREAD_v2', 'id', m.wati_msg_id, 'whatsappMessageId', m.wamid, 'conversationId', m.wati_conv_id,
    'statusString', 'Read', 'timestamp', extract(epoch from now())::bigint::text);
  j1 := _wa_ingest(k, 'sentMessageREAD_v2', ev);
  select status, ctid into ms1, mc1 from wa_messages where id = m.id;
  j2 := _wa_ingest(k, 'sentMessageREAD_v2', ev);
  select ctid into mc2 from wa_messages where id = m.id;
  select count(*) into n from wa_webhook_events where dedupe_key = k;
  out := out || jsonb_build_object('t', 'wati event replay: one stored event', 'ok', n = 1 and (j1->>'id') = (j2->>'id'));
  out := out || jsonb_build_object('t', 'wati message read once (no second update)', 'ok', ms1 = 'read' and mc1 = mc2, 'status', ms1);

  -- 3. Maqsam call state update replayed: one row per (org, ext_id), latest state kept
  select count(*) into calls_before from mq_calls where org_id = org;
  call := jsonb_build_object('id', 99000001, 'callerNumber', '0550000001', 'calleeNumber', '966920000099', 'direction', 'inbound', 'type', 'inbound',
    'state', 'in_progress', 'timestamp', extract(epoch from now())::bigint - 120, 'duration', 0, 'agents', '[]'::jsonb);
  perform _mq_ingest(org, jsonb_build_array(call), '[]'::jsonb);
  call := call || jsonb_build_object('state', 'serviced', 'duration', 95);
  perform _mq_ingest(org, jsonb_build_array(call), '[]'::jsonb);
  perform _mq_ingest(org, jsonb_build_array(call), '[]'::jsonb);
  select count(*) into calls_after from mq_calls where org_id = org;
  select state, duration into st, dur from mq_calls where org_id = org and ext_id = 99000001;
  out := out || jsonb_build_object('t', 'maqsam replay: one call row, final state kept', 'ok', calls_after = calls_before + 1 and st = 'serviced' and dur = 95);

  -- 4. Moving management created no second link/subscription
  select count(*) into wa_conn from wa_connection;
  select count(*) into mq_links from mq_link where org_id = org;
  select count(*) into mq_cred from mq_creds where org_id = org;
  out := out || jsonb_build_object('t', 'one WATI binding, one Maqsam link and one saved key', 'ok', wa_conn = 1 and mq_links = 1 and mq_cred = 1);

  raise exception 'ROLLBACK-RESULTS %', out;
end $$;
