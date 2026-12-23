#!/usr/bin/env bash
# Step 6: real Razorpay payments (booking advance + academy fee invoices). Razorpay's API is stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_razorpay_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }
SECRET=test_secret_abc123
sig() { $P -c "select encode(extensions.hmac(convert_to('$1|$2','UTF8'), convert_to('$SECRET','UTF8'), 'sha256'),'hex')"; }

OWNER=11111111-1111-1111-1111-111111111111; C1=44444444-4444-4444-4444-444444444444; C2=55555555-5555-5555-5555-555555555555
PAR=66666666-6666-6666-6666-666666666666

for f in 00_stub; do psql -d $DB -X -q -f "$(dirname "$0")/$f.sql" >/dev/null 2>&1; done
for f in 017_razorpay 018_no_gst_online_fee 026_service_charge_channels; do psql -d $DB -X -q -f "$(dirname "$0")/../migrations/$f.sql" >/dev/null 2>&1; done
su_ "update business_settings set online_fee_percent = 2 where id = 1" >/dev/null

echo "== reset"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, tournament_events, rate_limits, audit_log, admin_users, coaching_windows, students, fee_invoices cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 delete from price_rules; update offers set is_active=false; update court_settings set coaching_enabled=false; update payment_config set mode='demo', razorpay_key_id='rzp_test_UEznXi8Y1Yz1oB';
 update court_settings set advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10, min_slots=case when sport='football' then 2 else 1 end, max_slots=8;
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$C1','asha@x.in'),('$C2','vijay@x.in'),('$PAR','priya@mail.com');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
as $C2 "select customer_save_profile('Vijay K','9840022222')" >/dev/null
D=$($P -c "select d::date from generate_series(ist_now()::date + 3, ist_now()::date + 10, '1 day') d where extract(dow from d) = 2 limit 1")

echo "== without the secret: demo keeps working"
ok "mode is demo"                         "$(anon "select payment_mode()")" "demo"
B0=$(as $C1 "select customer_create_booking('football','football','$D','07:00',2,8,null,null)" | idof)
ok "pay_start refused in demo mode"       "$(as $C1 "select pay_start('booking','$B0')")" "PAYMENT_MODE"
ok "anon can't read the secret helper"    "$(anon "select _rzp_secret()")" "permission denied"
ok "customer can't read the secret helper" "$(as $C1 "select _rzp_secret()")" "permission denied"
ok "anon can't start a payment"           "$(anon "select pay_start('booking','$B0')")" "permission denied"

echo "== secret saved in Vault: real mode"
su_ "insert into vault.decrypted_secrets(name, decrypted_secret) values ('razorpay_key_secret', '$SECRET');
 insert into extensions.http_stub values ('POST', 'https://api.razorpay.com/v1/orders', 200, '{\"id\":\"order_TEST000001\",\"amount\":0,\"status\":\"created\"}', 0);
 insert into extensions.http_stub values ('GET', 'https://api.razorpay.com/v1/payments/%', 200, '{\"id\":\"pay_X\",\"method\":\"upi\",\"status\":\"captured\"}', 0);" >/dev/null
ok "mode is razorpay"                     "$(anon "select payment_mode()")" "razorpay"
ok "public config says razorpay"          "$(anon "select get_public_config()->'football'->>'payment_mode'")" "razorpay"
S=$(as $C1 "select pay_start('booking','$B0')")
ok "order created with the key id"        "$S" '"key_id": "rzp_test_UEznXi8Y1Yz1oB"'
ok "order id returned"                    "$S" '"order_id": "order_TEST000001"'
ADV=$($P -c "select round(advance_amount*100)::bigint from bookings where id='$B0'")
TOT=$($P -c "select round((advance_amount + online_fee_for(advance_amount))*100)::bigint from bookings where id='$B0'")
CHG=$($P -c "select online_fee_for(advance_amount) from bookings where id='$B0'")
ok "amount = advance + 2% service charge" "$S" "\"amount\": $TOT"
ok "service charge is 2% of the advance"  "$($P -c "select $CHG = round(advance_amount*0.02,2) and $CHG > 0 from bookings where id='$B0'")" "t"
ok "order carries the charge separately"  "$S" "\"online_charge\": $CHG"
ok "transaction remembers the charge"     "$($P -c "select service_charge from payment_transactions where booking_id='$B0' and status='created'")" "$CHG"
ok "prefill has customer's phone"         "$S" '"contact": "9840011111"'
ok "Razorpay called with Basic auth"      "$($P -c "select auth like 'Basic %' and uri like '%/v1/orders' from extensions.http_log order by at desc limit 1")" "t"
ok "secret never returned to the browser" "$(echo "$S" | grep -c "$SECRET")" "0"
ok "demo checkout now switched off"       "$(as $C1 "select customer_demo_pay_advance('$B0','upi')")" "PAYMENT_MODE"
ok "someone else can't start it"          "$(as $C2 "select pay_start('booking','$B0')")" "NOT_FOUND"

echo "== verify"
G=$(sig order_TEST000001 pay_TEST000001)
ok "wrong signature refused"              "$(as $C1 "select pay_verify('order_TEST000001','pay_TEST000001','$(printf 'a%.0s' {1..64})')")" "PAYMENT_INVALID"
ok "booking still pending after bad sig"  "$($P -c "select status from bookings where id='$B0'")" "pending"
ok "signature for another payment refused" "$(as $C1 "select pay_verify('order_TEST000001','pay_OTHER00001','$G')")" "PAYMENT_INVALID"
ok "unknown order refused"                "$(as $C1 "select pay_verify('order_NOPE000001','pay_TEST000001','$G')")" "PAYMENT_INVALID"
V=$(as $C1 "select pay_verify('order_TEST000001','pay_TEST000001','$G')")
ok "correct signature: booking confirmed" "$V" '"status": "confirmed"'
ok "advance_paid"                         "$V" '"payment_status": "advance_paid"'
ok "transaction paid, method upi"         "$($P -c "select status||'/'||method||'/'||provider_payment_id from payment_transactions where provider_order_id='order_TEST000001'")" "paid/upi/pay_TEST000001"
ok "verifying twice is harmless"          "$(as $C1 "select pay_verify('order_TEST000001','pay_TEST000001','$G')->'booking'->>'status'")" "confirmed"
ok "amount paid counted once (advance only)" "$($P -c "select amount_paid*100 = $ADV from bookings where id='$B0'")" "t"
ok "service charge kept on the booking"   "$($P -c "select service_charge from bookings where id='$B0'")" "$CHG"
ok "booking JSON shows the charge"        "$V" "\"service_charge\": $CHG"
ok "balance at venue unaffected by charge" "$($P -c "select balance_due = amount - advance_amount from (select amount, advance_amount, amount - amount_paid as balance_due from bookings where id='$B0') x")" "t"
ok "paying again refused"                 "$(as $C1 "select pay_start('booking','$B0')")" "ALREADY_PAID"

echo "== hold ran out before the money arrived"
B1=$(as $C2 "select customer_create_booking('football','football','$D','10:00',2,8,null,null)" | idof)
su_ "update extensions.http_stub set content='{\"id\":\"order_TEST000002\"}' where method='POST'" >/dev/null
as $C2 "select pay_start('booking','$B1')" >/dev/null
su_ "update bookings set status='expired' where id='$B1'" >/dev/null
as $C2 "select pay_verify('order_TEST000002','pay_TEST000002','$(sig order_TEST000002 pay_TEST000002)')" >/dev/null
ok "money recorded as refund due"         "$($P -c "select status||'/'||payment_status from bookings where id='$B1'")" "expired/refund_due"
ok "late payment: everything incl. charge refundable" "$($P -c "select round(amount_paid*100) = (select amount_paise from payment_transactions where booking_id='$B1') and service_charge = 0 from bookings where id='$B1'")" "t"

echo "== academy fees"
ST=$($P -c "insert into students(name, program_id, plan) values ('Arjun Test', 'foundation', 'weekday') returning id" | head -1)
su_ "insert into student_guardians(student_id, email, name, phone) values ('$ST','priya@mail.com','Priya','9840033333')" >/dev/null
INV=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$ST', date_trunc('month', current_date), 'Weekday batch', 3500, 3500, current_date + 5) returning id" | head -1)
su_ "update extensions.http_stub set content='{\"id\":\"order_TEST000003\"}' where method='POST'" >/dev/null
ok "a stranger can't pay the invoice"     "$(as $C1 "select pay_start('invoice','$INV')")" "NOT_FOUND"
FS=$(as $PAR "select pay_start('invoice','$INV')")
ok "parent pays ₹3,500 + ₹70 service charge" "$FS" '"amount": 357000'
ok "online charge shown separately"      "$FS" '"online_charge": 70'
ok "prefill has the parent's email"       "$FS" '"email": "priya@mail.com"'
ok "receipt is the invoice number"        "$($P -c "select content::jsonb->>'receipt' = (select number from fee_invoices where id='$INV') from extensions.http_log where method='POST' order by at desc limit 1")" "t"
FV=$(as $PAR "select pay_verify('order_TEST000003','pay_TEST000003','$(sig order_TEST000003 pay_TEST000003)')")
ok "invoice paid online"                  "$FV" '"status": "paid"'
ok "service charge stored on the invoice" "$($P -c "select online_fee from fee_invoices where id='$INV'")" "70.00"
ok "payment id kept as the reference"     "$($P -c "select paid_via||'/'||payment_ref from fee_invoices where id='$INV'")" "online/pay_TEST000003"

echo "== charge setting"
ok "₹2,500 fee → ₹50 charge (2%)"          "$($P -c "select online_fee_for(2500)")" "50"
su_ "update business_settings set online_fee_percent = 0 where id = 1" >/dev/null
ok "0% → no charge"                       "$($P -c "select online_fee_for(3500)")" "0"
ok "GST switched off"                     "$($P -c "select gst_percent from business_settings where id=1")" "0"

echo "== browser closed after paying: reconcile"
INV2=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$ST', date_trunc('month', current_date) + interval '1 month', 'Weekday batch', 3500, 3500, current_date + 35) returning id" | head -1)
su_ "update extensions.http_stub set content='{\"id\":\"order_TEST000004\"}' where method='POST';
 insert into extensions.http_stub values ('GET', 'https://api.razorpay.com/v1/orders/order_TEST000004/payments', 200, '{\"items\":[{\"id\":\"pay_TEST000004\",\"status\":\"authorized\",\"method\":\"card\"}]}', 5);
 insert into extensions.http_stub values ('POST', 'https://api.razorpay.com/v1/payments/pay_TEST000004/capture', 200, '{\"id\":\"pay_TEST000004\",\"status\":\"captured\",\"method\":\"card\"}', 5);" >/dev/null
as $PAR "select pay_start('invoice','$INV2')" >/dev/null
su_ "update payment_transactions set created_at = now() - interval '1 minute' where provider_order_id='order_TEST000004'" >/dev/null
ok "another customer's reconcile ignores it" "$(as $C1 "select pay_reconcile()")" "0"
ok "parent's reconcile captures + records it" "$(as $PAR "select pay_reconcile()")" "1"
ok "invoice now paid by card"             "$($P -c "select f.status||'/'||t.method from fee_invoices f join payment_transactions t on t.invoice_id=f.id where f.id='$INV2'")" "paid/card"

echo "== clean up (back to demo for the other suites)"
su_ "delete from vault.decrypted_secrets; select _sync_pay_mode();" >/dev/null
ok "demo again without the secret"        "$(anon "select payment_mode()")" "demo"

echo "RESULT: $pass passed, $fail failed"
[ $fail -eq 0 ]
