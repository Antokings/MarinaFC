#!/usr/bin/env bash
# Phase 2: 40% advance paid online (demo checkout), 60% collected at the venue.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_payment_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222
C1=44444444-4444-4444-4444-444444444444; C2=55555555-5555-5555-5555-555555555555

echo "== reset (advance 40%, demo mode)"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows cascade; delete from auth.users;
 delete from price_rules; update offers set is_active=false; update pricing_settings set amount=0 where sport='pickleball' and kind='base';
 update court_settings set coaching_enabled=false;
 insert into coaching_windows (sport, weekday, start_time, end_time) select 'football', d, '16:30', '18:00' from generate_series(1,6) d;
 delete from pricing_settings where kind <> 'base';
 update payment_config set mode='demo';
 update court_settings set advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10,
   cancel_cutoff_hours=case when sport='football' then 24 else 2 end, min_slots=case when sport='football' then 2 else 1 end,
   max_slots=case when sport='football' then 8 else 6 end;
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$C1','asha@x.in'),('$C2','vijay@x.in');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
as $C2 "select customer_save_profile('Vijay K','9840022222')" >/dev/null
D=$($P -c "select d::date from generate_series(ist_now()::date + 3, ist_now()::date + 10, '1 day') d where extract(dow from d) = 2 limit 1")
RATE=$($P -c "select amount from pricing_settings where sport='football' and kind='base'")
cbook() { as "$1" "select customer_create_booking('football','football','$D','$2',${3:-2},8,null,null)"; }

echo "== config"
ok "public config shows 40% advance"    "$(anon "select get_public_config()->'football'->>'advance_percent'")" "40"
ok "public config shows demo mode"      "$(anon "select get_public_config()->'football'->>'payment_mode'")" "demo"

echo "== booking is held until the advance is paid"
J=$(cbook $C1 07:00 2); BID=$(echo "$J" | idof)
EXP=$($P -c "select ceil($RATE * 0.4)")
ok "new booking is pending (held)"      "$J" '"status": "pending"'
ok "advance = 40% of the total"         "$(as $C1 "select (customer_my_bookings()->0->>'advance_amount')::numeric = $EXP")" "t"
ok "slot is not bookable by others while held" "$(cbook $C2 07:00 2)" "SLOT_TAKEN"
ok "someone else can't pay it"          "$(as $C2 "select customer_demo_pay_advance('$BID','upi')")" "NOT_FOUND"
ok "unknown method refused"             "$(as $C1 "select customer_demo_pay_advance('$BID','bitcoin')")" "INVALID_INPUT"
ok "anon can't pay"                     "$(anon "select customer_demo_pay_advance('$BID','upi')")" "permission denied"
P1=$(as $C1 "select customer_demo_pay_advance('$BID','upi')")
ok "after paying: confirmed"            "$P1" '"status": "confirmed"'
ok "after paying: advance_paid"         "$P1" '"payment_status": "advance_paid"'
ok "amount paid = advance"              "$(as $C1 "select (customer_my_bookings()->0->>'amount_paid')::numeric = $EXP")" "t"
ok "balance due = 60%"                  "$(as $C1 "select (customer_my_bookings()->0->>'balance_due')::numeric = $RATE - $EXP")" "t"
ok "method recorded as upi (demo)"      "$P1" '"payment_method": "upi"'
ok "provider is demo"                   "$P1" '"payment_provider": "demo"'
ok "paying twice is harmless"           "$(as $C1 "select customer_demo_pay_advance('$BID','upi')->>'status'")" "confirmed"
ok "only one transaction stored"        "$($P -c "select count(*) from payment_transactions where booking_id='$BID'")" "1"
ok "customer can't cancel after paying (call us)" "$(as $C1 "select customer_cancel_booking('$BID')")" "CALL_TO_CANCEL"

echo "== dropping a hold"
J2=$(cbook $C2 10:00 2); B2=$(echo "$J2" | idof)
ok "unpaid hold can be cancelled anytime" "$(as $C2 "select customer_cancel_booking('$B2')->>'status'")" "cancelled"
ok "slot free again"                    "$(anon "select state from get_day_slots('football','$D') where slot_start='10:00'")" "available"
J3=$(cbook $C2 12:00 2); B3=$(echo "$J3" | idof)
su_ "update bookings set hold_expires_at = now() - interval '1 minute' where id='$B3'" >/dev/null
ok "expired hold can't be paid"         "$(as $C2 "select customer_demo_pay_advance('$B3','card')")" "HOLD_EXPIRED"

echo "== venue collects the balance"
ok "customer can't mark paid"           "$(as $C1 "select admin_mark_paid('$BID')")" "FORBIDDEN"
M=$(as $STAFF "select admin_mark_paid('$BID')")
ok "staff collects the balance => paid" "$M" '"payment_status": "paid"'
ok "nothing left to pay"                "$M" '"balance_due": 0'
ok "collecting twice refused"           "$(as $STAFF "select admin_mark_paid('$BID')")" "INVALID_STATE"
ok "revenue today counts full amount"   "$(as $OWNER "select (admin_stats()->>'revenue_today')::numeric = $RATE")" "t"

echo "== demo switched off"
su_ "update payment_config set mode='razorpay'" >/dev/null
J4=$(cbook $C2 14:00 2); B4=$(echo "$J4" | idof)
ok "demo pay refused in razorpay mode"  "$(as $C2 "select customer_demo_pay_advance('$B4','upi')")" "PAYMENT_MODE"
su_ "update payment_config set mode='demo'" >/dev/null

echo "== advance 0% => confirmed straight away (pay all at venue)"
su_ "update court_settings set advance_percent=0 where sport='football'" >/dev/null
ok "confirmed instantly"                "$(cbook $C2 16:00 1 2>/dev/null; cbook $C2 19:00 2)" '"status": "confirmed"'
su_ "update court_settings set advance_percent=40 where sport='football'" >/dev/null

echo "RESULT: $pass passed, $fail failed"
[[ $fail -eq 0 ]]
