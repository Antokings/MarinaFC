#!/usr/bin/env bash
# Phase-1 rules: customer accounts, cricket, 24-hour opening, weekday coaching windows, pay at venue.
# (Runs with advance_percent = 0, i.e. the phase-1 "pay everything at the venue" setup; run_payment_tests.sh covers the 40% advance.)
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_phase1_tests.sh
# Runs AFTER run_tests.sh is fine: it resets the data and restores the phase-1 configuration first.
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
no()  { if [[ "$2" != *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1 (unexpected: $3)"; echo "      got: $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222
C1=44444444-4444-4444-4444-444444444444; C2=55555555-5555-5555-5555-555555555555; C3=66666666-6666-6666-6666-666666666666

echo "== reset to the phase-1 configuration"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows cascade; delete from auth.users;
 delete from price_rules; update offers set is_active=false; update pricing_settings set amount=0 where sport='pickleball' and kind='base';
 delete from pricing_settings where kind <> 'base';
 update court_settings set advance_percent=0, coaching_enabled=false, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, cancel_cutoff_hours=case when sport='football' then 24 else 2 end,
   min_slots=case when sport='football' then 2 else 1 end, max_slots=case when sport='football' then 8 else 6 end;
 insert into coaching_windows (sport, weekday, start_time, end_time) select 'football', d, '16:30', '18:00' from generate_series(1,6) d;
 insert into coaching_windows (sport, weekday, start_time, end_time) values ('football', 0, '17:00', '18:00');
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$C1','asha@x.in'),('$C2','vijay@x.in'),('$C3','third@x.in');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null

# the next Monday and Sunday that are at least 2 days away (so the 24 h cancel cutoff is not hit)
MON=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 1 limit 1")
SUN=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 0 limit 1")
SAT=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 6 limit 1")
TODAY=$($P -c "select ist_now()::date")
state() { anon "select state from get_day_slots('$1','$2') where slot_start='$3'"; }
cbook() { as "$1" "select customer_create_booking('$2','$3','$4','$5',$6,${7:-8},null,${8:-null})"; }

echo "== open 24 hours on a 30-minute grid"
ok "turf day has 48 half-hour slots" "$(anon "select count(*) from get_day_slots('football','$MON')")" "48"
ok "first slot 12:00 AM"             "$(anon "select min(slot_start) from get_day_slots('football','$MON')")" "00:00:00"
ok "last slot 11:30 PM"              "$(anon "select max(slot_start) from get_day_slots('football','$MON')")" "23:30:00"
ok "pickleball also 48 slots"        "$(anon "select count(*) from get_day_slots('pickleball','$MON')")" "48"
ok "public config: 24h + coaching windows" "$(anon "select get_public_config()->'football'->>'close_time', jsonb_array_length(get_public_config()->'football'->'coaching_windows')")" "24:00|7"

echo "== coaching: Mon–Sat 4:30–6 PM, Sunday 5–6 PM (turf only)"
ok "Mon 4:00 PM available"   "$(state football $MON 16:00)" "available"
ok "Mon 4:30 PM coaching"    "$(state football $MON 16:30)" "coaching"
ok "Mon 5:30 PM coaching"    "$(state football $MON 17:30)" "coaching"
ok "Mon 6:00 PM available"   "$(state football $MON 18:00)" "available"
ok "Sat 4:30 PM coaching"    "$(state football $SAT 16:30)" "coaching"
ok "Sun 4:30 PM available"   "$(state football $SUN 16:30)" "available"
ok "Sun 5:00 PM coaching"    "$(state football $SUN 17:00)" "coaching"
ok "Sun 6:00 PM available"   "$(state football $SUN 18:00)" "available"
ok "pickleball not blocked by turf coaching" "$(state pickleball $MON 17:00)" "available"

echo "== logins"
ok "visitor cannot book"                 "$(anon "select customer_create_booking('football','football','$MON','10:00',2,8,null,null)")" "permission denied"
ok "visitor cannot list bookings"        "$(anon "select customer_my_bookings()")" "permission denied"
ok "new account must add name + mobile"  "$(cbook $C1 football cricket $MON 10:00 2)" "PROFILE_REQUIRED"
ok "profile shows the login email"       "$(as $C1 "select customer_profile()->>'email'")" "asha@x.in"
ok "bad mobile rejected"                 "$(as $C1 "select customer_save_profile('Asha','12345')")" "INVALID_PHONE"
ok "profile saved"                       "$(as $C1 "select customer_save_profile('Asha Raj','98400 11111')->>'phone'")" "9840011111"
ok "another account can't take that mobile" "$(as $C2 "select customer_save_profile('Vijay','9840011111')")" "PHONE_IN_USE"
ok "second profile saved"                "$(as $C2 "select customer_save_profile('Vijay K','9840022222')->>'name'")" "Vijay K"
ok "customer is not an admin"            "$(as $C1 "select admin_list_bookings(null,null)")" "FORBIDDEN"

echo "== durations: turf minimum 1 hour, pickleball minimum 30 minutes"
ok "turf 30 min rejected"                "$(cbook $C1 football football $MON 10:00 1)" "INVALID_DURATION"
J=$(cbook $C1 football cricket $MON 15:30 2 12 "'k1'")
ok "cricket 3:30–4:30 PM Monday booked"  "$J" '"game": "cricket"'
ok "confirmed instantly, pay at venue"   "$J" '"payment_status": "unpaid"'
ok "status confirmed"                    "$J" '"status": "confirmed"'
ok "ends at 4:30 PM"                     "$J" '"end_time": "16:30"'
ok "same request again returns the same booking (no duplicate)" "$(cbook $C1 football cricket $MON 15:30 2 12 "'k1'" | grep -o 'MFC-[A-Z0-9]*')" "$(echo "$J" | grep -o 'MFC-[A-Z0-9]*')"
ok "1 h into coaching rejected (4:00–5:00 PM)" "$(cbook $C2 football football $MON 16:00 2)" "COACHING_HOURS"
ok "3:00–4:00 PM overlaps an existing booking"   "$(cbook $C2 football football $MON 15:00 2)" "SLOT_TAKEN"
ok "Sunday 4:30–5:30 PM runs into coaching"  "$(cbook $C2 football football $SUN 16:30 2)" "COACHING_HOURS"
ok "Sunday 6–7:30 PM football booked"     "$(cbook $C2 football football $SUN 18:00 3)" '"duration_minutes": 90'
ok "pickleball 30 min booked"             "$(cbook $C2 pickleball pickleball $MON 17:00 1 4)" '"duration_minutes": 30'
ok "pickleball can't be booked as cricket" "$(cbook $C2 pickleball cricket $MON 18:00 1 4)" "INVALID_SPORT"
ok "turf 11 PM–midnight booked"           "$(cbook $C2 football football $MON 23:00 2)" '"end_time": "00:00"'
ok "11:30 PM for 1 h (past midnight) rejected" "$(cbook $C1 football football $SAT 23:30 2)" "INVALID"
ok "booked slot shows as booked"          "$(state football $MON 15:30)" "booked"
ok "past time rejected"                   "$(cbook $C1 pickleball pickleball $TODAY 00:00 1)" "PAST_SLOT"

echo "== My bookings and cancelling"
ok "Asha sees her 1 booking"             "$(as $C1 "select jsonb_array_length(customer_my_bookings())")" "1"
ok "Vijay sees his 3 bookings"           "$(as $C2 "select jsonb_array_length(customer_my_bookings())")" "3"
BID=$(echo "$J" | grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4)
ok "Vijay can't cancel Asha's booking"   "$(as $C2 "select customer_cancel_booking('$BID')")" "NOT_FOUND"
ok "Asha cancels her booking"            "$(as $C1 "select customer_cancel_booking('$BID')->>'status'")" "cancelled"
ok "slot is free again"                  "$(state football $MON 15:30)" "available"
NEAR=$($P -c "select (ist_now() + interval '3 hours')::date, to_char(date_trunc('hour', ist_now() + interval '3 hours'), 'HH24:MI')" )
ND=${NEAR%%|*}; NT=${NEAR##*|}
if [[ "$NT" < "22:00" ]]; then
  NJ=$(cbook $C1 football football $ND $NT 2)
  NID=$(echo "$NJ" | grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4)
  if [[ -n "$NID" ]]; then ok "cancelling within 24 h is refused" "$(as $C1 "select customer_cancel_booking('$NID')")" "CANCEL_TOO_LATE"
  else echo "  (skipped within-24h cancel check: $NJ)"; fi
fi

echo "== fair use"
for t in 06:00 07:00 08:00 09:00 10:00; do cbook $C3 football football $SAT $t 2 >/dev/null 2>&1; done
as $C3 "select customer_save_profile('Third','9840033333')" >/dev/null
for t in 06:00 07:00 08:00 09:00 10:00; do cbook $C3 football football $SAT $t 2 >/dev/null; done
ok "6th upcoming booking refused"        "$(cbook $C3 football football $SAT 11:00 2)" "TOO_MANY_BOOKINGS"

echo "== admin"
ok "staff sees every booking with game and customer" "$(as $STAFF "select jsonb_path_query_array(admin_list_bookings(null,null), '\$[*].game')")" "football"
ok "admin list includes customer name"   "$(as $OWNER "select admin_list_bookings('$MON','$MON')")" "Vijay K"
ok "manual admin booking defaults the game" "$(as $OWNER "select admin_create_booking('football','$SAT','13:00',2,'Walk In','9840044444',null,10,null,false)->>'game'")" "football"
ok "admin manual cricket booking"        "$(as $STAFF "select admin_create_booking_game('football','cricket','$SAT','14:00',2,'Team Lions','9840055555',null,11,null,false)->>'game'")" "cricket"
as $STAFF "select admin_create_booking_game('pickleball','pickleball','$SAT','14:00',1,'Walk In 2','9840066666',null,2,null,false)" >/dev/null
WID=$($P -c "select b.id from bookings b join customers c on c.id=b.customer_id where c.phone='9840055555'")
ok "staff marks a pay-at-venue booking as paid" "$(as $STAFF "select 'status=' || (admin_mark_paid('$WID')->>'payment_status')")" "status=paid"
ok "customer can't mark paid"            "$(as $C1 "select admin_mark_paid('$WID')")" "FORBIDDEN"
ok "visitor can't create admin bookings" "$(anon "select admin_create_booking_game('football','cricket','$SAT','15:00',2,'X','9840077777',null,1,null,true)")" "permission denied"
ok "staff cannot change coaching"        "$(as $STAFF "insert into coaching_windows (sport,weekday,start_time,end_time) values ('football',3,'07:00','08:00')")" "row-level security"
ok "owner can add a coaching window"     "$(as $OWNER "insert into coaching_windows (sport,weekday,start_time,end_time) values ('football',2,'07:00','08:00') returning weekday")" "2"
ok "coaching can't be added over a booking" "$(as $OWNER "insert into coaching_windows (sport,weekday,start_time,end_time) values ('football',6,'06:00','07:00')")" "SETTINGS_CONFLICT"
ok "customers can't read coaching table directly" "$(as $C1 "select count(*) from coaching_windows")" "0"
ok "customers can't read other customers" "$(as $C1 "select count(*) from customers")" "0"

echo; echo "RESULT: $pass passed, $fail failed"; [[ $fail -eq 0 ]]
