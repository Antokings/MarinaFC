#!/usr/bin/env bash
# Price slab: 7v7 full turf / 5v5 half turf, weekday/weekend and time-of-day prices, inaugural offer.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_price_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222
C1=44444444-4444-4444-4444-444444444444; C2=55555555-5555-5555-5555-555555555555; C3=66666666-6666-6666-6666-666666666666

echo "== reset: price table from the slab, offer off"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows, price_rules cascade; delete from auth.users;
 update offers set is_active=false; update payment_config set mode='demo';
 update court_settings set advance_percent=40, coaching_enabled=false, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10,
   min_slots=case when sport='football' then 2 else 1 end, max_slots=case when sport='football' then 8 else 6 end;
 insert into coaching_windows (sport, weekday, start_time, end_time) select 'football', d, '16:30', '18:00' from generate_series(1,6) d;
 insert into price_rules (sport, size, day_type, from_time, to_time, price_60, price_30, sort_order) values
  ('football','7v7','weekday','00:00','00:00',2000,1000,1), ('football','7v7','weekend','00:00','00:00',2400,1200,2),
  ('football','5v5','weekday','00:00','00:00',1000,500,3),  ('football','5v5','weekend','00:00','00:00',1200,600,4),
  ('pickleball',null,'weekday','06:00','17:00',500,400,5), ('pickleball',null,'weekday','17:00','06:00',600,400,6),
  ('pickleball',null,'weekend','00:00','00:00',600,400,7);
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$C1','a@x.in'),('$C2','b@x.in'),('$C3','c@x.in');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
as $C2 "select customer_save_profile('Vijay K','9840022222')" >/dev/null
as $C3 "select customer_save_profile('Third P','9840033333')" >/dev/null
WD=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 3 limit 1")   # a Wednesday
WE=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 6 limit 1")   # a Saturday
price() { anon "select get_price('$1',$2,'$3','$4',$5)->>'total'"; }

echo "== turf prices"
ok "7v7 weekday 1 hr = 2000"      "$(price football "'7v7'" $WD 07:00 2)" "2000"
ok "7v7 weekend 1 hr = 2400"      "$(price football "'7v7'" $WE 07:00 2)" "2400"
ok "5v5 weekday 1 hr = 1000"      "$(price football "'5v5'" $WD 07:00 2)" "1000"
ok "5v5 weekend 1 hr = 1200"      "$(price football "'5v5'" $WE 07:00 2)" "1200"
ok "7v7 weekday 1.5 hr = 3000"    "$(price football "'7v7'" $WD 07:00 3)" "3000"
ok "no size = 7v7"                "$(price football null $WD 07:00 2)" "2000"
echo "== pickleball prices"
ok "weekday morning 30 min = 400" "$(price pickleball null $WD 10:00 1)" "400"
ok "weekday morning 1 hr = 500"   "$(price pickleball null $WD 10:00 2)" "500"
ok "weekday morning 1.5 hr = 900" "$(price pickleball null $WD 10:00 3)" "900"
ok "weekday evening 1 hr = 600"   "$(price pickleball null $WD 18:00 2)" "600"
ok "weekday 5 AM 1 hr = 600"      "$(price pickleball null $WD 05:00 2)" "600"
ok "weekday evening 30 min = 400" "$(price pickleball null $WD 20:00 1)" "400"
ok "weekend 1 hr = 600"           "$(price pickleball null $WE 10:00 2)" "600"
ok "bad size refused"             "$(price football "'9v9'" $WD 07:00 2)" "INVALID_INPUT"

echo "== half turf: two 5v5 side by side, 7v7 takes both"
A=$(as $C1 "select customer_create_booking('football','football','$WD','08:00',2,10,null,null,'5v5')")
ok "first 5v5 booked on half A"   "$A" '"court": "Half turf A (5v5)"'
ok "booking stores size"          "$A" '"size": "5v5"'
ok "5v5 amount 1000"              "$A" '"amount": 1000'
ok "5v5 advance 400"              "$A" '"advance_amount": 400'
ok "5v5 slot still open (1 half)" "$(anon "select state||':'||free_courts from get_day_slots('football','$WD','5v5') where slot_start='08:00'")" "available:1"
ok "7v7 shows held at that time"  "$(anon "select state from get_day_slots('football','$WD','7v7') where slot_start='08:00'")" "pending"
B=$(as $C2 "select customer_create_booking('football','cricket','$WD','08:00',2,10,null,null,'5v5')")
ok "second 5v5 goes to half B"    "$B" '"court": "Half turf B (5v5)"'
ok "third 5v5 same time refused"  "$(as $C3 "select customer_create_booking('football','football','$WD','08:00',2,10,null,null,'5v5')")" "SLOT_TAKEN"
ok "7v7 same time refused"        "$(as $C3 "select customer_create_booking('football','football','$WD','08:30',2,10,null,null,'7v7')")" "SLOT_TAKEN"
F=$(as $C3 "select customer_create_booking('football','football','$WD','10:00',2,14,null,null,'7v7')")
ok "7v7 at a free time booked"    "$F" '"court": "Full turf (7v7)"'
ok "5v5 during a 7v7 refused"     "$(as $C1 "select customer_create_booking('football','football','$WD','10:30',2,10,null,null,'5v5')")" "SLOT_TAKEN"
ok "5v5 shows booked during 7v7"  "$(anon "select state from get_day_slots('football','$WD','5v5') where slot_start='10:00'")" "pending"
ok "pickleball with a size refused" "$(as $C1 "select customer_create_booking('pickleball','pickleball','$WD','10:00',2,4,null,null,'5v5')")" "INVALID_SIZE"
ok "raw overlap blocked by DB"    "$(su_ "insert into bookings(court_id,customer_id,sport,start_ts,end_ts,players,rate_per_hour,amount,status) select c.id, cu.id,'football','$WD 10:00','$WD 11:00',1,0,0,'confirmed' from courts c, customers cu where c.slug='football-half-b' limit 1")" "bookings_no_overlap"

echo "== blocks"
su_ "insert into blocked_slots (sport, court_id, start_ts, end_ts, kind) select 'football', id, '$WD 12:00', '$WD 14:00', 'maintenance' from courts where slug='football-half-a'" >/dev/null
ok "block on half A: 5v5 still open (half B)" "$(anon "select state||':'||free_courts from get_day_slots('football','$WD','5v5') where slot_start='12:00'")" "available:1"
ok "block on half A: 7v7 unavailable"         "$(anon "select state from get_day_slots('football','$WD','7v7') where slot_start='12:00'")" "blocked"
ok "7v7 booking into the block refused"       "$(as $C1 "select customer_create_booking('football','football','$WD','12:00',2,10,null,null,'7v7')")" "SLOT_BLOCKED"
ok "5v5 into the block goes to half B"        "$(as $C1 "select customer_create_booking('football','football','$WD','12:00',2,10,null,null,'5v5')")" "Half turf B"

ok "block on half B over a 7v7 booking is refused" "$(as $STAFF "insert into blocked_slots (sport, court_id, start_ts, end_ts, kind) select 'football', id, '$WD 10:00', '$WD 11:00', 'private_match' from courts where slug='football-half-b'")" "BLOCK_CONFLICT"
ok "block on half B at a free time works"          "$(as $STAFF "insert into blocked_slots (sport, court_id, start_ts, end_ts, kind) select 'football', id, '$WD 20:00', '$WD 21:00', 'private_match' from courts where slug='football-half-b' returning kind")" "private_match"
ok "...and half A is still bookable then"          "$(as $C3 "select customer_create_booking('football','football','$WD','20:00',2,10,null,null,'5v5')->>'court'")" "Half turf A"

echo "== inaugural offer"
su_ "update offers set is_active=true, starts_on=ist_now()::date, ends_on=ist_now()::date + 29, percent_off=20" >/dev/null
Q=$(anon "select get_price('football','7v7','$WD','15:00',2)")
ok "offer: total 1600"            "$Q" '"total": 1600'
ok "offer: subtotal 2000"         "$Q" '"subtotal": 2000'
ok "offer label shown"            "$Q" '"offer_label": "Inaugural offer"'
O=$(as $C2 "select customer_create_booking('football','football','$WD','15:00',2,10,null,null,'7v7')")
ok "offer booking amount 1600"    "$O" '"amount": 1600'
ok "offer booking advance 640"    "$O" '"advance_amount": 640'
ok "offer stored on booking"      "$O" '"offer_label": "Inaugural offer 20%"'
ok "offer applies to pickleball"  "$(price pickleball null $WD 10:00 2)" "400"
OUT=$($P -c "select d::date from generate_series(ist_now()::date + 31, ist_now()::date + 40, '1 day') d where extract(dow from d) between 1 and 5 limit 1")
ok "no offer after it ends"       "$(anon "select get_price('football','7v7','$OUT','07:00',2)->>'total'")" "2000"
ok "config shows the offer"       "$(anon "select get_public_config()->'football'->'offer'->>'percent_off'")" "20"
ok "config lists both sizes"      "$(anon "select get_public_config()->'football'->'sizes'")" '"5v5"'
ok "config lists pickleball prices" "$(anon "select jsonb_array_length(get_public_config()->'pickleball'->'prices')")" "3"
echo "== offers stack"
su_ "insert into offers (label, percent_off, starts_on, ends_on) values ('Christmas', 10, ist_now()::date, ist_now()::date + 29)" >/dev/null
Q=$(anon "select get_price('football','7v7','$WD','15:00',2)")
ok "two offers: 30% off, total 1400"  "$Q" '"total": 1400'
ok "two offers: both in the label"    "$Q" '"offer_label": "Inaugural offer + Christmas"'
ok "two offers: percent 30"           "$Q" '"offer_percent": 30'
ok "config lists both offers"         "$(anon "select jsonb_array_length(get_public_config()->'football'->'offers')")" "2"
su_ "delete from offers where label = 'Christmas'" >/dev/null
su_ "update offers set is_active=false" >/dev/null

echo "== admin"
ok "admin 5v5 manual booking"     "$(as $STAFF "select admin_create_booking_game('football','cricket','$WE','07:00',2,'Walk In','9840044444',null,10,null,false,'5v5')->>'court'")" "Half turf A"
ok "admin booking without size = full turf" "$(as $STAFF "select admin_create_booking_game('football','football','$WE','09:00',2,'Walk In','9840044444',null,10,null,false)->>'court'")" "Full turf"
ok "staff can read price table"   "$(as $STAFF "select count(*) from price_rules")" "7"
ok "staff can't change prices"    "$(as $STAFF "update price_rules set price_60=1 returning id")" ""
ok "prices unchanged"             "$($P -c "select min(price_60) from price_rules")" "500"
ok "owner can change prices"      "$(as $OWNER "update price_rules set price_60=2100 where sport='football' and size='7v7' and day_type='weekday' returning price_60")" "2100"
ok "new price used"               "$(price football "'7v7'" $WD 20:00 2)" "2100"
ok "anon can't read price table"  "$(anon "select count(*) from price_rules")" "permission denied"

echo "RESULT: $pass passed, $fail failed"
[[ $fail -eq 0 ]]
