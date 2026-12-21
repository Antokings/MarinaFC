#!/usr/bin/env bash
# Booking-rule test suite (core engine, run on the original 6 AM–11 PM / 1-hour configuration;
# the phase-1 rules are tested by run_phase1_tests.sh, which resets the live configuration). Runs against a REAL PostgreSQL database with the migrations applied.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
no()  { if [[ "$2" != *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1 (unexpected: $3)"; echo "      got: $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }                                   # superuser (setup only)
svc() { $P -c "set role service_role; $1" 2>&1 | grep -v '^SET$'; }           # Edge Functions (service role)
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }                   # public visitor
adm() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }

echo "== reset"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users cascade; delete from auth.users;
 delete from price_rules; update offers set is_active=false; update pricing_settings set amount=0 where sport='pickleball' and kind='base'; delete from pricing_settings where kind <> 'base'; delete from coaching_windows; update court_settings set open_time='06:00', close_time='23:00', slot_minutes=60, min_slots=1, max_slots=case when sport='football' then 4 else 2 end, coaching_enabled = (sport='football'), coaching_start='16:00', coaching_end='18:00', cancel_cutoff_hours=case when sport='football' then 24 else 2 end;" >/dev/null
OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222; NOBODY=33333333-3333-3333-3333-333333333333
su_ "insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$NOBODY','cust@x.in'); insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
D=$($P -c "select (ist_now()::date + 3)"); D2=$($P -c "select (ist_now()::date + 4)"); D3=$($P -c "select (ist_now()::date + 5)"); YDAY=$($P -c "select (ist_now()::date - 1)")
book() { svc "select create_booking_hold('$1','$2','$3',$4,'Ravi Kumar','98765 43210','ravi@x.in',10,null,${6:-null},${5:-null})->>'ref'"; }
bookj() { svc "select create_booking_hold('$1','$2','$3',$4,'Ravi Kumar','9876543210',null,10,null,null,null)"; }
state() { anon "select state from get_day_slots('$1','$2') where slot_start='$3'"; }

echo "== 1-4  football hours around the 4-6 PM coaching window"
ok "1. 2 PM is available"          "$(state football $D 14:00)" "available"
ok "1b. 2 PM can be booked (held, pay-later)" "$(bookj football $D 14:00 1)" '"status": "pending"'
ok "2. 4 PM shows coaching"        "$(state football $D 16:00)" "coaching"
ok "2b. 4 PM label"                "$(anon "select label from get_day_slots('football','$D') where slot_start='16:00'")" "Coaching – Unavailable"
ok "2c. 4 PM booking rejected"     "$(book football $D 16:00 1)" "COACHING_HOURS"
ok "3. 5 PM shows coaching"        "$(state football $D 17:00)" "coaching"
ok "3b. 5 PM booking rejected"     "$(book football $D 17:00 1)" "COACHING_HOURS"
ok "3c. 3 PM for 2h (runs into 4 PM) rejected" "$(book football $D 15:00 2)" "COACHING_HOURS"
ok "4. 6 PM is available"          "$(state football $D 18:00)" "available"
ok "4b. 6 PM can be booked"        "$(book football $D 18:00 1)" "MFC-"
ok "coaching applies on every weekday (checked $D2 and $D3)" "$(state football $D2 16:00)$(state football $D3 17:00)" "coachingcoaching"

echo "== 5  tournament day"
su_ "insert into tournament_events(title,sport,starts_on,ends_on) values ('Marina Cup','football','$D2','$D2')" >/dev/null
ok "5. whole day blocked"          "$(state football $D2 10:00)" "blocked"
ok "5b. message"                   "$(anon "select label from get_day_slots('football','$D2') where slot_start='10:00'")" "Unavailable – Tournament Day"
ok "5c. booking rejected"          "$(book football $D2 10:00 1)" "TOURNAMENT_DAY"
ok "5d. calendar marks tournament" "$(anon "select status from get_month_status('football', extract(year from date '$D2')::int, extract(month from date '$D2')::int) where day='$D2'")" "tournament"
ok "5e. pickleball unaffected"     "$(state pickleball $D2 10:00)" "available"
ok "5f. tournament over existing bookings is refused" "$(su_ "insert into tournament_events(title,sport,starts_on,ends_on) values ('Clash','football','$D','$D')")" "BLOCK_CONFLICT"

echo "== 6  already reserved / consecutive hours"
R1=$(book football $D 10:00 1)
ok "6. first booking of 10 AM works"        "$R1" "MFC-"
ok "6b. same slot rejected"                 "$(book football $D 10:00 1)" "SLOT_TAKEN"
ok "6c. overlapping range rejected"         "$(book football $D 09:00 2)" "SLOT_TAKEN"
ok "6d. a held (unpaid) slot shows as pending (orange)" "$(state football $D 10:00)" "pending"
ok "7. 3 consecutive hours 19-22 work"      "$(book football $D 19:00 3)" "MFC-"
ok "7b. duration over the max is rejected"  "$(book football $D2 06:00 5)" "INVALID_DURATION"
ok "7c. outside operating hours rejected"   "$(book football $D 22:00 2)" "OUTSIDE_HOURS"
ok "7d. 7 PM-10 PM now all booked"          "$(state football $D 20:00)" "pending"

echo "== 8  free pickleball"
J=$(bookj pickleball $D 09:00 1)
ok "8. confirmed immediately"      "$J" '"status": "confirmed"'
ok "8b. amount is 0"               "$J" '"amount": 0'
ok "8c. payment not required"      "$J" '"payment_status": "not_required"'
ok "8d. shows booked afterwards"   "$(state pickleball $D 09:00)" "booked"
ok "8e. cannot over-book the one court" "$(bookj pickleball $D 09:00 1)" "SLOT_TAKEN"

echo "== payments"
BJ=$(bookj football $D 12:00 1); BID=$(echo "$BJ" | grep -o '"id": "[^"]*"' | head -1 | cut -d'"' -f4)
ok "amount is 2400 for 1h"         "$BJ" '"amount": 2400'
ok "attach order with wrong amount rejected" "$(svc "select attach_payment_order('$BID','order_1',100)")" "AMOUNT_MISMATCH"
no "attach order succeeds"          "$(svc "select attach_payment_order('$BID','order_1',240000)")" "ERROR"
ok "confirm with wrong amount rejected" "$(svc "select confirm_booking_payment('order_1','pay_1','sig',100,'upi','{}')")" "AMOUNT_MISMATCH"
ok "unknown order rejected"        "$(svc "select confirm_booking_payment('nope','pay_1','sig',240000,'upi','{}')")" "UNKNOWN_ORDER"
ok "verified payment confirms"     "$(svc "select confirm_booking_payment('order_1','pay_1','sig',240000,'upi','{}')->>'status'")" "confirmed"
ok "second (webhook) confirm is idempotent" "$(svc "select confirm_booking_payment('order_1','pay_1','sig',240000,'upi','{}')->>'payment_status'")" "paid"
ok "payment recorded"              "$(su_ "select status from payment_transactions where provider_order_id='order_1'")" "paid"

echo "== 9  cancelled booking releases the slot"
ok "12 PM is booked"               "$(state football $D 12:00)" "booked"
ok "staff can cancel (paid → refund due)" "$(adm $STAFF "select admin_cancel_booking('$BID','customer asked')->>'payment_status'")" "refund_due"
ok "9. slot available again"       "$(state football $D 12:00)" "available"
ok "9b. and can be re-booked"      "$(book football $D 12:00 1)" "MFC-"

echo "== 10  expired hold releases the slot"
H=$(bookj football $D 13:00 1); HID=$(echo "$H" | grep -o '"id": "[^"]*"' | head -1 | cut -d'"' -f4)
ok "held slot is pending"          "$(state football $D 13:00)" "pending"
su_ "update bookings set hold_expires_at = now() - interval '1 minute' where id='$HID'" >/dev/null
ok "10. expired hold frees the slot" "$(state football $D 13:00)" "available"
ok "10b. booking marked expired"   "$(su_ "select status from bookings where id='$HID'")" "expired"
ok "10c. another customer can take it" "$(book football $D 13:00 1)" "MFC-"
su_ "insert into payment_transactions(booking_id, provider_order_id, amount_paise) values ('$HID','order_late',240000)" >/dev/null
ok "10d. late payment on a taken slot → refund due (no double booking)" "$(svc "select confirm_booking_payment('order_late','pay_late','s',240000,'card','{}')->>'payment_status'")" "refund_due"
ok "10e. still exactly one active booking for 1 PM" "$(su_ "select count(*) from bookings where start_ts = '$D 13:00' and status in ('pending','confirmed')")" "1"

echo "== 11  two customers, same slot, at the same instant"
T=$($P -c "select clock_timestamp() + interval '2 seconds'")
for i in 1 2 3 4 5 6 7 8; do
  ( $P -c "set role service_role; select pg_sleep(greatest(0, extract(epoch from (timestamp '$T' - clock_timestamp())))); select create_booking_hold('football','$D','07:00',1,'Racer $i','98765432$((10+i))',null,5,null,null,null)->>'ref'" >/tmp/race_$i.out 2>&1 ) &
done; wait
WIN=$(cat /tmp/race_?.out | grep -c "MFC-"); LOSE=$(cat /tmp/race_?.out | grep -c "SLOT_TAKEN")
ok "11. exactly one of 8 simultaneous requests wins" "$WIN" "1"
ok "11b. the other 7 are told the slot is taken"    "$LOSE" "7"
ok "11c. database holds exactly one booking for that slot" "$(su_ "select count(*) from bookings where start_ts='$D 07:00' and status in ('pending','confirmed')")" "1"

echo "== 12  past dates and limits"
ok "12. yesterday rejected"        "$(book football $YDAY 14:00 1)" "PAST_SLOT"
ok "12b. calendar shows past"      "$(anon "select status from get_month_status('football', extract(year from date '$YDAY')::int, extract(month from date '$YDAY')::int) where day='$YDAY'")" "past"
ok "12c. beyond advance limit rejected" "$(book football $($P -c "select (ist_now()::date + 40)") 14:00 1)" "TOO_FAR_AHEAD"

echo "== duplicate submission / validation"
A=$(book football $D2 08:00 1 "'dup-key-1'"); B=$(book football $D2 08:00 1 "'dup-key-1'")
ok "same idempotency key returns the same booking" "$([[ -n "$A" && "$A" == "$B" ]] && echo same || echo "$A | $B")" "same"
ok "bad phone rejected"            "$(svc "select create_booking_hold('football','$D2','09:00',1,'Ravi','12345',null,5,null,null,null)")" "INVALID_PHONE"
ok "bad email rejected"            "$(svc "select create_booking_hold('football','$D2','09:00',1,'Ravi','9876543210','nope',5,null,null,null)")" "INVALID_EMAIL"
ok "mis-aligned start rejected"    "$(svc "select create_booking_hold('football','$D2','09:30',1,'Ravi','9876543210',null,5,null,null,null)")" "INVALID_DURATION"

echo "== pricing, promo, weekend"
su_ "insert into pricing_settings(sport,kind,amount,label) values ('football','weekend',3000,'Weekend'); insert into pricing_settings(sport,kind,promo_code,percent_off,label) values ('football','promo','WELCOME10',10,'Welcome');" >/dev/null
SAT=$($P -c "select d::date from generate_series(ist_now()::date+1, ist_now()::date+14, '1 day') d where extract(dow from d)=6 limit 1")
MON=$($P -c "select d::date from generate_series(ist_now()::date+1, ist_now()::date+14, '1 day') d where extract(dow from d)=1 limit 1")
ok "weekend rate applied"          "$(anon "select get_quote('football','$SAT',2,null)->>'total'")" "6000"
ok "weekday rate applied"          "$(anon "select get_quote('football','$MON',2,null)->>'total'")" "4800"
ok "promo 10% off"                 "$(anon "select get_quote('football','$MON',2,'welcome10')->>'total'")" "4320"
ok "bad promo flagged"             "$(anon "select get_quote('football','$MON',1,'NOPE')->>'promo_error'")" "INVALID_PROMO"
su_ "insert into pricing_settings(sport,kind,amount,special_date,label) values ('football','special_day',5000,'$MON','Festival')" >/dev/null
ok "special-day rate wins"         "$(anon "select get_quote('football','$MON',1,null)->>'total'")" "5000"
su_ "update pricing_settings set amount=100 where sport='pickleball' and kind='base'" >/dev/null
ok "pickleball can become paid later (config only)" "$(anon "select get_quote('pickleball','$MON',1,null)->>'requires_payment'")" "true"
su_ "update pricing_settings set amount=0 where sport='pickleball' and kind='base'" >/dev/null

echo "== admin blocks (maintenance / events) and conflicts"
ok "staff can block 14:00-16:00 on $D3" "$(adm $STAFF "with i as (insert into blocked_slots(sport,start_ts,end_ts,kind,reason) values ('football','$D3 14:00','$D3 16:00','maintenance','resurfacing') returning 1) select count(*) from i")" "1"
ok "blocked slot shows maintenance" "$(anon "select label from get_day_slots('football','$D3') where slot_start='14:00'")" "Unavailable – Maintenance"
ok "blocked slot cannot be booked"  "$(book football $D3 14:00 1)" "SLOT_BLOCKED"
ok "blocking over an existing booking is refused" "$(adm $STAFF "insert into blocked_slots(sport,start_ts,end_ts,kind) values ('football','$D 10:00','$D 11:00','event')")" "BLOCK_CONFLICT"
ok "rescheduling onto a taken slot is refused" "$(adm $STAFF "select admin_reschedule_booking('$(su_ "select id from bookings where ref='$R1'")','$D','19:00')")" "SLOT_TAKEN"
ok "rescheduling to a free slot works" "$(adm $STAFF "select admin_reschedule_booking('$(su_ "select id from bookings where ref='$R1'")','$D','11:00')->>'start_time'")" "11:00"

echo "== security"
ok "anonymous cannot create bookings directly" "$(anon "select create_booking_hold('football','$D','11:00',1,'A B','9876543210',null,5,null,null,null)")" "permission denied"
ok "anonymous cannot read bookings table"      "$(anon "select count(*) from bookings")" "permission denied"
ok "anonymous cannot confirm payments"         "$(anon "select confirm_booking_payment('order_1','p','s',1,'upi','{}')")" "permission denied"
ok "anonymous cannot read admin stats"         "$(anon "select admin_stats()")" "permission denied"
ok "signed-in non-admin is FORBIDDEN"          "$(adm $NOBODY "select admin_stats()")" "FORBIDDEN"
ok "non-admin sees zero bookings (RLS)"        "$(adm $NOBODY "select count(*) from bookings")" "0"
ok "admin sees bookings (RLS)"                 "$(adm $STAFF "select count(*) > 0 from bookings")" "t"
ok "client cannot insert bookings directly"    "$(adm $STAFF "insert into bookings(court_id,customer_id,sport,start_ts,end_ts,players,rate_per_hour,amount,status) select c.id, cu.id, 'football','$D2 11:00','$D2 12:00',1,0,0,'confirmed' from courts c, customers cu limit 1")" "permission denied"
ok "anonymous lookup needs ref AND phone"      "$(anon "select lookup_booking('$R1','9000000000') is null")" "t"
ok "lookup with the right phone works"         "$(anon "select lookup_booking('$R1','+91 98765 43210')->>'ref'")" "$R1"
no "lookup hides the email"                    "$(anon "select lookup_booking('$R1','9876543210')::text")" "customer_email"
echo "== protected coaching window"
ok "staff cannot change coaching hours"        "$(adm $STAFF "with u as (update court_settings set coaching_end='19:00' where sport='football' returning 1) select count(*) from u")" "0"
ok "(still 4-6 PM)"                            "$(su_ "select coaching_start||'-'||coaching_end from court_settings where sport='football'")" "16:00:00-18:00:00"
ok "owner can change it"                       "$(adm $OWNER "with u as (update court_settings set coaching_end='18:30' where sport='football' returning 1) select count(*) from u")" "1"
ok "…but not over existing bookings"           "$(adm $OWNER "update court_settings set coaching_end='19:30' where sport='football'")" "SETTINGS_CONFLICT"
adm $OWNER "update court_settings set coaching_end='18:00' where sport='football'" >/dev/null
ok "even a raw superuser insert cannot book coaching hours" "$(su_ "insert into bookings(court_id,customer_id,sport,start_ts,end_ts,players,rate_per_hour,amount,status) select c.id, cu.id,'football','$D3 16:00','$D3 17:00',1,0,0,'confirmed' from courts c, customers cu where c.sport='football' limit 1")" "COACHING_HOURS"
ok "staff cannot change prices"                "$(adm $STAFF "with u as (update pricing_settings set amount=1 where sport='football' and kind='base' returning 1) select count(*) from u")" "0"
ok "owner can change prices"                   "$(adm $OWNER "with u as (update pricing_settings set amount=2500 where sport='football' and kind='base' returning 1) select count(*) from u")" "1"
adm $OWNER "update pricing_settings set amount=2400 where sport='football' and kind='base'" >/dev/null
echo "== rate limit"
r=""; for i in 1 2 3 4; do r="$r$(svc "select check_rate_limit('ip:test',3,60)")"; done
ok "4th call in a window is refused"           "$r" "tttf"

echo "== stats"
ok "dashboard stats return"                    "$(adm $OWNER "select admin_stats()->>'football_total'")" "$($P -c "select count(*) from bookings where sport='football' and status='confirmed'")"

echo; echo "RESULT: $pass passed, $fail failed"; [[ $fail -eq 0 ]]
