#!/usr/bin/env bash
# Slot sync with the other apps (migration 026): signed webhook out, authenticated hook in. The webhook is stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_sync_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }
ev() { $P -c "select $1 from channel_events ${2:-}"; }

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222; C1=44444444-4444-4444-4444-444444444444
URL=https://hook.example.com/marina
SEC=shared_secret_for_tests_123

psql -d $DB -X -q -f "$(dirname "$0")/00_stub.sql" >/dev/null 2>&1
psql -d $DB -X -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../migrations/026_service_charge_channels.sql" >/dev/null 2>/tmp/sync_mig.err || { echo "migration 026 failed"; cat /tmp/sync_mig.err; exit 1; }

echo "== reset"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, rate_limits, audit_log, admin_users, coaching_windows, channel_events cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 delete from price_rules; update offers set is_active=false; update court_settings set coaching_enabled=false; update payment_config set mode='demo';
 update court_settings set advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10, min_slots=case when sport='football' then 2 else 1 end, max_slots=8;
 update channel_config set enabled=false, webhook_url=null, last_error=null, last_sync_at=null;
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$C1','asha@x.in');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
D=$($P -c "select d::date from generate_series(ist_now()::date + 3, ist_now()::date + 10, '1 day') d where extract(dow from d) = 2 limit 1")

echo "== who can set it up"
ok "tables hidden from visitors"           "$(anon "select count(*) from channel_events")" "permission denied"
ok "config hidden from visitors"           "$(anon "select count(*) from channel_config")" "permission denied"
ok "visitor can't read status"             "$(anon "select channel_status()")" "permission denied"
ok "staff can read status"                 "$(as $STAFF "select channel_status()->>'enabled'")" "false"
ok "staff can't change it"                 "$(as $STAFF "select channel_save(true,'$URL','$SEC')")" "FORBIDDEN"
ok "http:// address refused"               "$(as $OWNER "select channel_save(false,'http://hook.example.com/x','$SEC')")" "must start with https://"
ok "short secret refused"                  "$(as $OWNER "select channel_save(false,'$URL','short')")" "at least 16"
ok "can't switch on without secret + url"  "$(as $OWNER "select channel_save(true,null,null)")" "save the webhook address"
ok "owner saves, still off"                "$(as $OWNER "select channel_save(false,'$URL','$SEC')->>'secret_set'")" "true"
ok "secret never returned"                 "$(as $OWNER "select channel_status()" | grep -c "$SEC")" "0"

echo "== nothing is queued while sync is off"
B0=$(as $C1 "select customer_create_booking('football','football','$D','07:00',2,8,null,null,'7v7')" | idof)
ok "no events while off"                   "$(ev 'count(*)')" "0"
su_ "update bookings set status='cancelled' where id='$B0'" >/dev/null

echo "== turn it on: bookings and blocks are queued"
as $OWNER "select channel_save(true,'$URL','$SEC')" >/dev/null
B1=$(as $C1 "select customer_create_booking('football','football','$D','09:00',2,8,null,null,'7v7')" | idof)
REF1=$($P -c "select ref from bookings where id='$B1'")
ok "hold queues slot.taken"                "$(ev "event||'/'||origin||'/'||ref" "order by id desc limit 1")" "slot.taken/website/$REF1"
ok "payload: court + times in IST"         "$(ev "payload->>'court'||' '||(payload->>'start')||' '||(payload->>'end')" "order by id desc limit 1")" "football-turf ${D}T09:00:00+05:30 ${D}T10:00:00+05:30"
as $C1 "select customer_demo_pay_advance('$B1','upi')" >/dev/null
ok "paying the advance adds no event"      "$(ev 'count(*)' "where ref='$REF1'")" "1"
su_ "insert into blocked_slots (sport, court_id, start_ts, end_ts, kind, reason) select 'football', id, '$D 14:00', '$D 16:00', 'maintenance', 'Turf rolling' from courts where slug='football-half-a'" >/dev/null
ok "admin block queues slot.taken"         "$(ev "event||'/'||origin||'/'||(payload->>'court')" "where origin='admin-block' order by id desc limit 1")" "slot.taken/admin-block/football-half-a"
su_ "delete from blocked_slots where reason='Turf rolling'" >/dev/null
ok "removing the block queues slot.released" "$(ev "event" "where origin='admin-block' order by id desc limit 1")" "slot.released"
ok "reschedule: old slot released"         "$(su_ "update bookings set start_ts='$D 12:00', end_ts='$D 14:00' where id='$B1'; select 1" >/dev/null; ev "event||'@'||substr(payload->>'start',12,5)" "where ref='$REF1' and event='slot.released' order by id desc limit 1")" "slot.released@09:00"
ok "reschedule: new slot taken"            "$(ev "event||'@'||substr(payload->>'start',12,5)" "where ref='$REF1' and event='slot.taken' order by id desc limit 1")" "slot.taken@12:00"
su_ "update bookings set status='cancelled' where id='$B1'" >/dev/null
ok "cancel queues slot.released"           "$(ev "event" "where ref='$REF1' order by id desc limit 1")" "slot.released"

echo "== sending (signed, in order)"
su_ "insert into extensions.http_stub (method, uri_like, status, content, prio) values ('POST', '$URL', 200, '{}', 0)" >/dev/null
Q=$($P -c "select count(*) from channel_events where status='pending'")
F=$(as $OWNER "select channel_sync_now()")
ok "all queued events sent"                "$($P -c "select count(*) from channel_events where status='sent'")" "$Q"
ok "nothing left pending"                  "$($P -c "select count(*) from channel_events where status<>'sent'")" "0"
ok "one POST per event"                    "$($P -c "select count(*) from extensions.http_log where method='POST' and uri='$URL'")" "$Q"
ok "signature = HMAC-SHA256 of the body"   "$($P -c "select bool_and(hdrs like '%X-MFC-Signature: ' || encode(extensions.hmac(convert_to(content,'UTF8'), convert_to('$SEC','UTF8'),'sha256'),'hex') || '%') from extensions.http_log where uri='$URL'")" "t"
ok "body carries the event id + slot"      "$($P -c "select bool_and((content::jsonb ? 'id') and (content::jsonb ? 'start') and (content::jsonb ? 'court')) from extensions.http_log where uri='$URL'")" "t"
ok "sent in queue order"                   "$($P -c "select (array_agg((content::jsonb->>'id')::int order by at) = array_agg((content::jsonb->>'id')::int order by (content::jsonb->>'id')::int)) from extensions.http_log where uri='$URL'")" "t"
ok "status shows counts"                   "$(as $STAFF "select channel_status()->>'sent'")" "$Q"

echo "== webhook down: retried, order kept"
su_ "update extensions.http_stub set status=500 where uri_like='$URL'" >/dev/null
B2=$(as $C1 "select customer_create_booking('football','football','$D','18:00',2,8,null,null,'7v7')" | idof)
su_ "insert into blocked_slots (sport, court_id, start_ts, end_ts, kind) values ('football', null, '$D 21:00', '$D 22:00', 'other')" >/dev/null
as $STAFF "select channel_sync_now()" >/dev/null
ok "first event marked failed"             "$(ev "status||'/'||attempts" "where status='failed' order by id limit 1")" "failed/1"
ok "later event not sent out of order"     "$(ev "count(*)" "where status='pending'")" "1"
ok "error is visible"                      "$(as $STAFF "select channel_status()->>'last_error'")" "webhook answered 500"
su_ "update extensions.http_stub set status=200 where uri_like='$URL'" >/dev/null
as $STAFF "select channel_sync_now()" >/dev/null
ok "after the fix everything is sent"      "$(ev "count(*)" "where status<>'sent'")" "0"
su_ "delete from blocked_slots; update bookings set status='cancelled' where id='$B2'" >/dev/null

echo "== other apps tell us a slot is taken"
IN() { anon "select channel_ingest('$1', '$2'::jsonb)"; }
EVT="{\"action\":\"taken\",\"source\":\"playo\",\"external_ref\":\"PLY-1001\",\"sport\":\"football\",\"court\":\"football-half-a\",\"start\":\"${D}T18:00:00+05:30\",\"end\":\"${D}T19:00:00+05:30\"}"
ok "wrong secret refused"                  "$(IN wrong_secret_wrong_secret "$EVT")" "CHANNEL_DENIED"
ok "no block created by a refused call"    "$($P -c "select count(*) from blocked_slots")" "0"
ok "bad action refused"                    "$(IN $SEC '{"action":"x","source":"playo","external_ref":"1"}')" "INVALID_INPUT"
ok "our own sources can't be spoofed"      "$(IN $SEC '{"action":"taken","source":"website","external_ref":"1","sport":"football","start":"2030-01-01T10:00:00+05:30","end":"2030-01-01T11:00:00+05:30"}')" "INVALID_INPUT"
ok "unknown court refused"                 "$(IN $SEC "${EVT/football-half-a/no-such-court}")" "unknown court"
ok "end before start refused"              "$(IN $SEC "${EVT/T19:00:00/T17:00:00}")" "time range"
ok "booking a 5v5 half is accepted"        "$(IN $SEC "$EVT")" '"ok": true'
ok "block exists with the app's name"      "$($P -c "select source||'/'||external_ref||'/'||reason from blocked_slots")" "playo/PLY-1001/Playo booking PLY-1001"
ok "times stored as IST"                   "$($P -c "select start_ts::text from blocked_slots")" "$D 18:00:00"
ok "same message again: still one block"   "$(IN $SEC "$EVT" >/dev/null; $P -c "select count(*) from blocked_slots")" "1"
ok "the website can't sell that half"      "$(as $C1 "select customer_create_booking('football','football','$D','18:00',2,8,null,null,'7v7')")" "SLOT_BLOCKED"
ok "7v7 also blocked (needs both halves)"  "$(as $C1 "select get_price('football','7v7','$D','18:00',2)->>'total' is not null")" "t"
ok "the other half is still bookable"      "$(as $C1 "select customer_create_booking('football','football','$D','18:00',2,8,null,null,'5v5')" | grep -c '"id"')" "1"
ok "block is passed on to the other apps"  "$(ev "origin||'/'||event" "where origin='playo' order by id desc limit 1")" "playo/slot.taken"
echo "== time changed / cancelled in the other app"
MOVED=${EVT/T18:00:00+05:30/T20:00:00+05:30}; MOVED=${MOVED/T19:00:00+05:30/T21:00:00+05:30}
ok "moved: same ref updates the block"     "$(IN $SEC "$MOVED" >/dev/null; $P -c "select (select count(*) from blocked_slots)||'/'||(select start_ts::time from blocked_slots limit 1)")" "1/20:00:00"
ok "cancelled: block removed"              "$(IN $SEC "{\"action\":\"released\",\"source\":\"playo\",\"external_ref\":\"PLY-1001\"}")" '"removed": true'
ok "no blocks left"                        "$($P -c "select count(*) from blocked_slots")" "0"
ok "release is passed on"                  "$(ev "event" "where origin='playo' order by id desc limit 1")" "slot.released"

echo "== double booking is flagged, not hidden"
B3=$(as $C1 "select customer_create_booking('football','football','$D','15:00',2,8,null,null,'7v7')" | idof)
REF3=$($P -c "select ref from bookings where id='$B3'")
CF=$(IN $SEC "{\"action\":\"taken\",\"source\":\"turftown\",\"external_ref\":\"TT-77\",\"sport\":\"football\",\"start\":\"${D}T15:00:00+05:30\",\"end\":\"${D}T16:00:00+05:30\"}")
ok "clash reported back"                   "$CF" '"conflict": true'
ok "clash names our booking"               "$CF" "$REF3"
ok "no block placed over a booking"        "$($P -c "select count(*) from blocked_slots")" "0"
ok "clash logged for the admin"            "$(as $STAFF "select channel_status()->'recent'->0->>'event'")" "slot.conflict"
ok "clash is not sent out as a slot"       "$(ev "count(*)" "where event='slot.conflict' and status='failed'")" "1"

echo "== switching off"
as $OWNER "select channel_save(false,'$URL',null)" >/dev/null
N=$($P -c "select count(*) from channel_events")
su_ "update bookings set status='cancelled' where id='$B3'" >/dev/null
ok "no events once off"                    "$($P -c "select count(*) from channel_events")" "$N"
ok "ingest refused once off"               "$(IN $SEC "$EVT")" "CHANNEL_DENIED"

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
