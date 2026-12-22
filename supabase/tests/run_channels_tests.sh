#!/usr/bin/env bash
# Bookings from other apps (Playo / District / TurfTown) + all bookings to Zoho CRM. Zoho is stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_channels_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
stub() { su_ "insert into extensions.http_stub (method, uri_like, status, content, prio, content_like) values ($1)" >/dev/null; }
last() { $P -c "select $1 from extensions.http_log where uri like '$2' order by at desc limit 1"; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }

OWNER=11111111-1111-1111-1111-111111111111; C1=44444444-4444-4444-4444-444444444444; PAR=66666666-6666-6666-6666-666666666666
psql -d $DB -X -q -f "$(dirname "$0")/00_stub.sql" >/dev/null 2>&1
for m in 020_zoho_crm 021_zoho_books 022_booking_channels; do psql -d $DB -X -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../migrations/$m.sql" >/dev/null 2>/tmp/ch_mig.err || { echo "migration $m failed"; cat /tmp/ch_mig.err; exit 1; }; done

echo "== reset"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows, students, fee_invoices, zoho_queue, zoho_links cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 delete from price_rules; update offers set is_active=false; update court_settings set coaching_enabled=false; update payment_config set mode='demo';
 update court_settings set advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10, min_slots=case when sport='football' then 2 else 1 end, max_slots=8;
 update zoho_config set enabled=false, books_org_id=null, access_token=null;
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$C1','asha@x.in'),('$PAR','priya@mail.com');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
D=$($P -c "select d::date from generate_series(ist_now()::date + 3, ist_now()::date + 10, '1 day') d where extract(dow from d) = 2 limit 1")

echo "== other-app booking blocks the slot"
X=$(as $OWNER "select admin_create_booking_ext('playo','PLY-889911',1800,'football','football','$D','19:00',2,'Ravi Playo','9840033333',null,10,null,true,'7v7')")
ok "created"                               "$X" '"source": "playo"'
B1=$(echo "$X" | idof)
ok "app amount kept"                       "$($P -c "select amount||'/'||amount_paid||'/'||payment_status||'/'||status from bookings where id='$B1'")" "1800.00/1800.00/paid/confirmed"
ok "app booking id kept"                   "$($P -c "select external_ref from bookings where id='$B1'")" "PLY-889911"
ok "website customer can't take that slot" "$(as $C1 "select customer_create_booking('football','football','$D','19:00',2,8,null,null)")" "SLOT_TAKEN"
ok "half turf at the same time also blocked" "$(as $OWNER "select admin_create_booking_ext('district',null,900,'football','football','$D','19:30',2,'Half Team','9840044444',null,10,null,true,'5v5')")" "SLOT_TAKEN"
ok "same app booking id twice refused"     "$(as $OWNER "select admin_create_booking_ext('playo','PLY-889911',1800,'football','football','$D','21:00',2,'Ravi Playo','9840033333',null,10,null,true,'7v7')")" "DUPLICATE_EXTERNAL"
ok "unknown app refused"                   "$(as $OWNER "select admin_create_booking_ext('bookmyshow',null,1,'football','football','$D','22:00',2,'X Y','9840055555',null,10,null,true,'7v7')")" "INVALID_INPUT"
ok "customer can't use it"                 "$(as $C1 "select admin_create_booking_ext('playo',null,1,'football','football','$D','22:00',2,'X Y','9840055555',null,10,null,true,'7v7')")" "FORBIDDEN"
ok "anon can't use it"                     "$(anon "select admin_create_booking_ext('playo',null,1,'football','football','$D','22:00',2,'X Y','9840055555',null,10,null,true,'7v7')")" "permission denied"
X2=$(as $OWNER "select admin_create_booking_ext('turftown','TT-1',null,'pickleball','pickleball','$D','08:00',1,'Pick Ler','9840066666',null,4,null,true,null)")
ok "TurfTown pickleball booking" "$($P -c "select source||'/'||status from bookings where external_ref='TT-1'")" "turftown/confirmed"
as $OWNER "select admin_create_booking_game('football','cricket','$D','06:00',2,'Walk In','9840077777',null,10,null,true,'7v7')" >/dev/null
ok "old walk-in form → source walk-in"     "$($P -c "select source from bookings where start_ts::time='06:00'")" "walk-in"
as $C1 "select customer_create_booking('football','football','$D','10:00',2,8,null,null)" >/dev/null
ok "website booking → source website"      "$($P -c "select source from bookings where start_ts::time='10:00'")" "website"
L=$(as $OWNER "select admin_list_bookings(null,null)")
ok "admin list shows source"               "$L" '"source": "playo"'
ok "admin list shows app id"               "$L" '"external_ref": "PLY-889911"'

echo "== bookings to Zoho"
su_ "insert into vault.decrypted_secrets(name, decrypted_secret) values ('zoho_refresh_token','1000.r'),('zoho_client_id','1000.X'),('zoho_client_secret','s');
 update zoho_config set enabled=true, access_token='1000.tok', token_expires=now()+interval '1 hour', api_url='https://www.zohoapis.in'" >/dev/null
for m in Contacts Deals; do
  stub "'POST','https://www.zohoapis.in/crm/v8/$m',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"Z{{rand}}\"}}]}',0,null"
  stub "'PUT','https://www.zohoapis.in/crm/v8/$m',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
done
S=$(as $OWNER "select zoho_copy_all()")
ok "confirmed bookings queued (not the unpaid hold)" "$($P -c "select count(*) from zoho_queue where entity='booking'")" "3"
$P -c "select zoho_sync(50)" >/dev/null
ok "3 deals"                               "$($P -c "select count(*) from zoho_links where entity='booking'")" "3"
ok "customers as contacts (one each)"      "$($P -c "select count(*) from zoho_links where entity='customer'")" "3"
D1=$($P -c "select content from extensions.http_log where uri like '%/Deals' and content like '%PLY-889911%' limit 1")
ok "deal names the app"                    "$D1" "(Playo)"
ok "deal amount = app amount"              "$D1" '"Amount": 1800'
ok "app booking id in description"         "$D1" "App booking ID: PLY-889911"
ok "deal linked to the customer"           "$D1" '"Contact_Name": {"id": "Z'
ok "status shows bookings"                 "$(as $OWNER "select zoho_status()->'linked'->>'bookings'")" "3"
as $C1 "select customer_create_booking('football','football','$D','12:00',2,8,null,null)" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "unpaid hold not sent to Zoho"          "$($P -c "select count(*) from zoho_links where entity='booking'")" "3"
as $OWNER "select admin_cancel_booking('$B1','Playo cancelled')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "cancellation updates the deal"         "$(last content '%/Deals')" '"Stage": "Closed Lost"'
ok "slot free again on the website"        "$(as $C1 "select (customer_create_booking('football','football','$D','19:00',2,8,null,null))->>'status'")" "pending"

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
