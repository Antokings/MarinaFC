#!/usr/bin/env bash
# Customer reschedule rules (migration 011).
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_reschedule_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }
f() { grep -o "\"$1\": [^,}]*" | head -1 | sed 's/^[^:]*: //; s/"//g'; }

C1=44444444-4444-4444-4444-444444444444; C2=55555555-5555-5555-5555-555555555555

echo "== reset (price slab, 40% advance, coaching Mon–Sat 4:30–7:30 PM)"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows cascade; delete from auth.users;
 delete from price_rules; update offers set is_active=false; delete from pricing_settings where kind <> 'base';
 insert into price_rules (sport, size, day_type, from_time, to_time, price_60, price_30, sort_order) values
  ('football','7v7','weekday','00:00','00:00',2000,1000,1), ('football','7v7','weekend','00:00','00:00',2400,1200,2),
  ('football','5v5','weekday','00:00','00:00',1000,500,3), ('football','5v5','weekend','00:00','00:00',1200,600,4),
  ('pickleball',null,'weekday','00:00','00:00',500,400,5), ('pickleball',null,'weekend','00:00','00:00',600,400,6);
 update court_settings set coaching_enabled=false, advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10,
   min_slots=case when sport='football' then 2 else 1 end, max_slots=case when sport='football' then 8 else 6 end,
   reschedule_cutoff_minutes=30, reschedule_window_days=4, max_reschedules=2;
 update payment_config set mode='demo';
 insert into coaching_windows (sport, weekday, start_time, end_time) select 'football', d, '16:30', '19:30' from generate_series(1,6) d;
 insert into auth.users(id,email) values ('$C1','asha@x.in'),('$C2','vijay@x.in');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
as $C2 "select customer_save_profile('Vijay K','9840022222')" >/dev/null
# a Thursday at least 2 days away: Sat (weekend) is inside the 4-day window, Tue (D+5) is outside
D=$($P -c "select d::date from generate_series(ist_now()::date + 2, ist_now()::date + 9, '1 day') d where extract(dow from d) = 4 limit 1")
SAT=$($P -c "select '$D'::date + 2"); FRI=$($P -c "select '$D'::date + 1"); TUE=$($P -c "select '$D'::date + 5")
book() { as "$1" "select customer_create_booking('$2','$3','$4','$5',$6,6,null,null${7:+,'$7'})"; }
pay()  { as "$1" "select customer_demo_pay_advance('$2','upi')" >/dev/null; }
mine() { $P -c "select _booking_json('$1')"; }

echo "== a paid booking can be moved"
B=$(book $C1 football football $D 10:00 4 7v7 | idof); pay $C1 $B
J=$(mine $B)
ok "booked Thu 10–12, ₹4000, advance ₹1600"   "$(echo "$J" | f amount)/$(echo "$J" | f amount_paid)" "4000.00/1600.00"
ok "can reschedule, 2 left, next not final"   "$(echo "$J" | f can_reschedule)/$(echo "$J" | f reschedules_left)/$(echo "$J" | f next_is_final)" "true/2/false"
ok "latest date = original + 4 days"          "$(echo "$J" | f reschedule_latest_date)" "$($P -c "select '$D'::date + 4")"
ok "quote to Saturday: +₹800"                 "$(as $C1 "select customer_reschedule_quote('$B','$SAT','10:00')->>'difference'")" "800"
ok "another customer can't move it"           "$(as $C2 "select customer_reschedule_booking('$B','$SAT','10:00')")" "NOT_FOUND"
ok "anon can't move it"                       "$(anon "select customer_reschedule_booking('$B','$SAT','10:00')")" "permission denied"
ok "beyond 4 days refused"                    "$(as $C1 "select customer_reschedule_booking('$B','$TUE','10:00')")" "RESCHEDULE_OUT_OF_WINDOW"
ok "a time already past / within 30 min refused" "$(as $C1 "select customer_reschedule_booking('$B',ist_now()::date,'00:00')")" "RESCHEDULE_TOO_SOON"
ok "same slot refused"                        "$(as $C1 "select customer_reschedule_booking('$B','$D','10:00')")" "RESCHEDULE_SAME_SLOT"
O=$(book $C2 football football $SAT 14:00 2 7v7 | idof); pay $C2 $O
ok "slot taken by someone else refused"       "$(as $C1 "select customer_reschedule_booking('$B','$SAT','13:00')")" "SLOT_TAKEN"
ok "academy coaching time refused"            "$(as $C1 "select customer_reschedule_booking('$B','$FRI','17:00')")" "COACHING_HOURS"
ok "failed attempts used no reschedule"       "$(mine $B | f reschedules_used)" "0"

echo "== first reschedule (free)"
R1=$(as $C1 "select customer_reschedule_booking('$B','$SAT','10:00')")
ok "moved to Saturday 10:00"                  "$(echo "$R1" | f date) $(echo "$R1" | f start_time)" "$SAT 10:00"
ok "price follows the new slot: ₹4800"        "$(echo "$R1" | f amount)" "4800.00"
ok "advance kept, balance at venue ₹3200"     "$(echo "$R1" | f amount_paid)/$(echo "$R1" | f balance_due)" "1600.00/3200"
ok "still confirmed, advance_paid"            "$(echo "$R1" | f status)/$(echo "$R1" | f payment_status)" "confirmed/advance_paid"
ok "1 used, next one is final"                "$(echo "$R1" | f reschedules_used)/$(echo "$R1" | f next_is_final)" "1/true"
ok "window still counts from the original date" "$(echo "$R1" | f original_date)" "$D"
ok "advance not forfeited yet"                "$(echo "$R1" | f advance_forfeit)" "false"
ok "old slot is free again"                   "$(book $C2 football football $D 10:00 2 7v7)" '"status": "pending"'

echo "== second reschedule is final"
ok "needs the customer's OK"                  "$(as $C1 "select customer_reschedule_booking('$B','$FRI','10:00')")" "FINAL_RESCHEDULE_CONFIRM"
R2=$(as $C1 "select customer_reschedule_booking('$B','$FRI','10:00',true)")
ok "moved to Friday 10:00"                    "$(echo "$R2" | f date) $(echo "$R2" | f start_time)" "$FRI 10:00"
ok "cheaper slot: ₹4000, venue balance ₹2400" "$(echo "$R2" | f amount)/$(echo "$R2" | f balance_due)" "4000.00/2400"
ok "advance is now non-refundable"            "$(echo "$R2" | f advance_forfeit)" "true"
ok "no reschedules left"                      "$(echo "$R2" | f reschedules_left)/$(echo "$R2" | f can_reschedule)" "0/false"
ok "third reschedule refused"                 "$(as $C1 "select customer_reschedule_booking('$B','$SAT','08:00',true)")" "RESCHEDULE_LIMIT"
ok "audit trail kept"                         "$($P -c "select count(*) from audit_log where action='booking.customer_reschedule'")" "2"

echo "== other cases"
U=$(book $C1 pickleball pickleball $D 09:00 2 | idof)
ok "unpaid (held) booking can't be moved"     "$(as $C1 "select customer_reschedule_booking('$U','$FRI','09:00')")" "NOT_CONFIRMED"
pay $C1 $U
ok "pickleball moves too"                     "$(as $C1 "select customer_reschedule_booking('$U','$FRI','09:00')" | f start_time)" "09:00"
H=$(book $C1 football football $D 06:00 2 5v5 | idof); pay $C1 $H
HC=$($P -c "select court_id from bookings where id='$H'")
X=$(book $C2 football football $FRI 06:00 2 5v5 | idof); pay $C2 $X
XC=$($P -c "select court_id from bookings where id='$X'")
as $C1 "select customer_reschedule_booking('$H','$FRI','06:00')" >/dev/null
ok "5v5: moves to the other half when this half is taken" "$($P -c "select court_id <> '$XC' and start_ts::time = '06:00' from bookings where id='$H'")" "t"

echo "RESULT: $pass passed, $fail failed"
[ $fail -eq 0 ]
