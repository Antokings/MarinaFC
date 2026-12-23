#!/usr/bin/env bash
# 025: refunds from the admin (bookings + fee invoices), Razorpay and Zoho Books stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_refund_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
idof() { grep -o '"id": "[0-9a-f-]*"' | head -1 | cut -d'"' -f4; }
stub() { su_ "insert into extensions.http_stub (method, uri_like, status, content, prio, content_like) values ($1)" >/dev/null; }
cnt() { $P -c "select count(*) from extensions.http_log where method='$1' and uri like '$2'"; }
SECRET=test_secret_abc123
sig() { $P -c "select encode(extensions.hmac(convert_to('$1|$2','UTF8'), convert_to('$SECRET','UTF8'), 'sha256'),'hex')"; }
R=https://api.razorpay.com/v1
B=https://www.zohoapis.in/books/v3

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222; C1=44444444-4444-4444-4444-444444444444
PAR=66666666-6666-6666-6666-666666666666

psql -d $DB -X -q -f "$(dirname "$0")/00_stub.sql" >/dev/null 2>&1
for m in 017_razorpay 018_no_gst_online_fee 020_zoho_crm 021_zoho_books 022_booking_channels 023_trial_leads 024_books_due_date 025_refunds 026_service_charge_channels; do
  psql -d $DB -X -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../migrations/$m.sql" >/dev/null 2>/tmp/ref_mig.err || { echo "migration $m failed"; cat /tmp/ref_mig.err; exit 1; }; done

echo "== reset"
su_ "truncate bookings, payment_transactions, customers, blocked_slots, rate_limits, audit_log, admin_users, coaching_windows, students, fee_invoices, refunds, zoho_queue, zoho_links cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 delete from price_rules; update offers set is_active=false; update court_settings set coaching_enabled=false; update payment_config set mode='demo', razorpay_key_id='rzp_test_UEznXi8Y1Yz1oB';
 update business_settings set online_fee_percent = 0 where id = 1;
 update court_settings set advance_percent=40, open_time='00:00', close_time='24:00', slot_minutes=30, advance_days=30, hold_minutes=10, min_slots=case when sport='football' then 2 else 1 end, max_slots=8, cancel_cutoff_hours=24, refund_percent=100;
 update zoho_config set enabled=false, books_org_id=null;
 insert into vault.decrypted_secrets(name, decrypted_secret) values ('razorpay_key_secret', '$SECRET');
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$C1','asha@x.in'),('$PAR','priya@mail.com');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
as $C1 "select customer_save_profile('Asha Raj','9840011111')" >/dev/null
stub "'GET','$R/payments/%',200,'{\"id\":\"pay_X\",\"method\":\"upi\",\"status\":\"captured\"}',0,null"
stub "'POST','$R/payments/%/refund',200,'{\"id\":\"rfnd_T{{rand}}\",\"status\":\"processed\"}',0,null"
D=$($P -c "select d::date from generate_series(ist_now()::date + 3, ist_now()::date + 10, '1 day') d where extract(dow from d) = 2 limit 1")
n=0
paid_booking() {  # sport court date time [slots players] → booking id, paid online through (stubbed) Razorpay
  local n=$(( $($P -c "select count(*) from payment_transactions") + 1 )); local o=$(printf 'order_REF%05d' $n) p=$(printf 'pay_REF%07d' $n)
  su_ "delete from extensions.http_stub where uri_like='$R/orders'; insert into extensions.http_stub (method, uri_like, status, content, prio) values ('POST','$R/orders',200,'{\"id\":\"$o\"}',0)" >/dev/null
  local id=$(as $C1 "select customer_create_booking('$1','$2','$3','$4',${5:-2},${6:-8},null,null)" | idof)
  as $C1 "select pay_start('booking','$id')" >/dev/null
  as $C1 "select pay_verify('$o','$p','$(sig $o $p)')" >/dev/null
  echo $id
}

echo "== who can refund"
B0=$(paid_booking football football $D 07:00)
ok "booking paid online"                  "$($P -c "select status||'/'||payment_status from bookings where id='$B0'")" "confirmed/advance_paid"
ok "customer can't see the quote"         "$(as $C1 "select admin_refund_quote('booking','$B0')")" "NOT_ALLOWED"
ok "staff can see the quote"              "$(as $STAFF "select admin_refund_quote('booking','$B0')->>'online'")" "true"
ok "staff can't refund"                   "$(as $STAFF "select admin_refund('booking','$B0',1,'cash',null)")" "NOT_ALLOWED"
ok "customer can't refund"                "$(as $C1 "select admin_refund('booking','$B0',1,'cash',null)")" "NOT_ALLOWED"
ok "refunds table hidden from users"      "$(as $OWNER "select count(*) from refunds")" "permission denied"

echo "== booking cancelled 24h+ ahead: advance back to the original method"
ADV=$($P -c "select amount_paid from bookings where id='$B0'")
Q=$(as $OWNER "select admin_refund_quote('booking','$B0')")
ok "quote: whole advance suggested"       "$Q" "\"suggested\": $ADV"
ok "quote: rule explains 100%"            "$Q" "100% back"
ok "quote: Razorpay available"            "$Q" '"gateway": true'
ok "more than paid refused"               "$(as $OWNER "select admin_refund('booking','$B0',$ADV + 1,'original',null)")" "REFUND_TOO_MUCH"
ok "zero refused"                         "$(as $OWNER "select admin_refund('booking','$B0',0,'original',null)")" "REFUND_AMOUNT"
ok "bad method refused"                   "$(as $OWNER "select admin_refund('booking','$B0',1,'gold',null)")" "INVALID_INPUT"
X=$(as $OWNER "select admin_refund('booking','$B0',$ADV,'original','Rain')")
ok "refund sent"                          "$X" '"status": "processed"'
ok "Razorpay refund called for the payment" "$(cnt POST "$R/payments/pay_REF0000001/refund")" "1"
ok "amount sent in paise"                 "$($P -c "select (content::jsonb->>'amount')::numeric = $ADV*100 from extensions.http_log where uri like '%/refund' order by at desc limit 1")" "t"
ok "booking cancelled + refunded"         "$($P -c "select status||'/'||payment_status||'/'||(refund_amount=$ADV) from bookings where id='$B0'")" "cancelled/refunded/true"
ok "refund row keeps Razorpay refund id"  "$($P -c "select via||'/'||(provider_refund_id like 'rfnd_%') from refunds where booking_id='$B0'")" "original/true"
ok "transaction stays paid (no double count)" "$($P -c "select status from payment_transactions where booking_id='$B0'")" "paid"
ok "slot is free again"                   "$(as $C1 "select customer_create_booking('football','football','$D','07:00',2,8,null,null)" | grep -c '"id"')" "1"
ok "second refund refused"                "$(as $OWNER "select admin_refund('booking','$B0',1,'original',null)")" "REFUND_TOO_MUCH"
ok "logged in audit"                      "$($P -c "select count(*) from audit_log where action='booking.refund'")" "1"

echo "== Razorpay refuses: nothing recorded"
B1=$(paid_booking football football $D 11:00)
su_ "update extensions.http_stub set status=400, content='{\"error\":{\"description\":\"The refund amount provided is greater than amount captured\"}}' where uri_like like '%/refund'" >/dev/null
ok "gateway error shown"                  "$(as $OWNER "select admin_refund('booking','$B1',10,'original',null)")" "PAYMENT_GATEWAY: 400 The refund amount provided"
ok "no refund row"                        "$($P -c "select count(*) from refunds where booking_id='$B1'")" "0"
ok "booking untouched"                    "$($P -c "select status||'/'||payment_status from bookings where id='$B1'")" "confirmed/advance_paid"
su_ "update extensions.http_stub set status=200, content='{\"id\":\"rfnd_T{{rand}}\",\"status\":\"processed\"}' where uri_like like '%/refund'" >/dev/null

echo "== partial refunds add up"
as $OWNER "select admin_refund('booking','$B1',100,'original',null)" >/dev/null
ADV1=$($P -c "select amount_paid from bookings where id='$B1'")
ok "left after partial"                   "$(as $OWNER "select (admin_refund_quote('booking','$B1')->>'left')::numeric = $ADV1 - 100")" "t"
as $OWNER "select admin_refund('booking','$B1',$ADV1 - 100,'original',null)" >/dev/null
ok "rest refunded: total adds up"         "$($P -c "select refund_amount = $ADV1 from bookings where id='$B1'")" "t"
ok "nothing more to refund"               "$(as $OWNER "select admin_refund('booking','$B1',1,'original',null)")" "REFUND_TOO_MUCH"

echo "== late cancellation and pickleball: rules suggest nothing"
B2=$(paid_booking football football $D 15:00)
su_ "update bookings set start_ts = date_trunc('hour', ist_now()) + interval '3 hours', end_ts = date_trunc('hour', ist_now()) + interval '4 hours' where id='$B2'" >/dev/null
Q=$(as $OWNER "select admin_refund_quote('booking','$B2')")
ok "late: nothing suggested"              "$Q" '"suggested": 0'
ok "late: rule says why"                  "$Q" "no refund"
X=$(as $OWNER "select admin_refund('booking','$B2',200,'cash','Goodwill')")
ok "owner can still give some back in cash" "$X" '"via": "cash"'
ok "cash refund doesn't call Razorpay"    "$(cnt POST "$R/payments/pay_REF0000003/refund")" "0"
ok "cash refund recorded"                 "$($P -c "select amount||'/'||via||'/'||coalesce(provider_refund_id,'-') from refunds where booking_id='$B2'")" "200.00/cash/-"
B3=$(paid_booking pickleball pickleball $D 10:00 2 4)
ok "pickleball: nothing suggested"        "$(as $OWNER "select admin_refund_quote('booking','$B3')->>'rule'")" "Pickleball advance is not refunded"
su_ "update bookings set no_show=true where id='$B2'" >/dev/null

echo "== admin cancel flags refund due with the rule amount"
B4=$(paid_booking football football $D 19:00)
ADV4=$($P -c "select amount_paid from bookings where id='$B4'")
C=$(as $STAFF "select admin_cancel_booking('$B4','Customer called')")
ok "refund due after cancel"              "$($P -c "select payment_status||'/'||(refund_amount=$ADV4) from bookings where id='$B4'")" "refund_due/true"
ok "cancelled time used for the rule"     "$(as $OWNER "select admin_refund_quote('booking','$B4')->>'suggested'")" "$ADV4"
B5=$(paid_booking football football $D 21:00)
su_ "update bookings set start_ts = date_trunc('hour', ist_now()) + interval '5 hours', end_ts = date_trunc('hour', ist_now()) + interval '6 hours' where id='$B5'" >/dev/null
as $STAFF "select admin_cancel_booking('$B5','late')" >/dev/null
ok "late cancel: no refund due"           "$($P -c "select status||'/'||payment_status||'/'||refund_amount from bookings where id='$B5'")" "cancelled/advance_paid/0"

echo "== paid in demo or at the venue: original method not possible"
B6=$(as $C1 "select customer_create_booking('football','football','$D','23:00',2,8,null,null)" | idof)
su_ "update bookings set status='confirmed', amount_paid=500, payment_status='advance_paid', hold_expires_at=null where id='$B6'" >/dev/null
ok "not online"                           "$(as $OWNER "select admin_refund_quote('booking','$B6')->>'online'")" "false"
ok "original method refused"              "$(as $OWNER "select admin_refund('booking','$B6',100,'original',null)")" "REFUND_NOT_ONLINE"
ok "UPI by hand works"                    "$(as $OWNER "select admin_refund('booking','$B6',500,'upi',null)->>'via'")" "upi"

echo "== fee invoices"
S1=$($P -c "insert into students(name, dob, program_id, plan) values ('Diya P','2017-06-01','foundation','weekend') returning id")
su_ "insert into student_guardians(student_id,name,email,phone) values ('$S1','Priya P','priya@mail.com','9840011122')" >/dev/null
NEXTM=$($P -c "select (date_trunc('month', ist_now()) + interval '1 month')::date")
THISM=$($P -c "select date_trunc('month', ist_now())::date")
F1=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$S1','$NEXTM','Monthly coaching fee',2500,2500,'$NEXTM'::date + 9) returning id")
F2=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$S1','$THISM','Monthly coaching fee',2500,2500,'$THISM'::date + 9) returning id")
ok "unpaid invoice: nothing to refund"    "$(as $OWNER "select admin_refund_quote('invoice','$F1')->>'left'")" "0"
as $OWNER "select admin_mark_invoice_paid('$F1','cash',null)" >/dev/null
as $OWNER "select admin_mark_invoice_paid('$F2','upi',null)" >/dev/null
ok "next month: full fee suggested"       "$(as $OWNER "select admin_refund_quote('invoice','$F1')->>'suggested'")" "2500"
ok "this month: nothing suggested"        "$(as $OWNER "select admin_refund_quote('invoice','$F2')->>'rule'")" "once the month has started"

echo "== fee refund goes to Zoho Books"
su_ "delete from vault.decrypted_secrets where name like 'zoho%';
 insert into vault.decrypted_secrets(name, decrypted_secret) values ('zoho_client_id','1000.X'),('zoho_client_secret','s'),('zoho_refresh_token','1000.r');
 update zoho_config set enabled=true, org_name='MARINA FOOTBALL CLUB', access_token='1000.tok', token_expires=now()+interval '1 hour', api_url='https://www.zohoapis.in',
   books_org_id='60000001', books_org_name='MARINA FOOTBALL CLUB', books_item_id='ITEM1', last_error=null;" >/dev/null
for m in Accounts Contacts Deals; do
  stub "'POST','https://www.zohoapis.in/crm/v8/$m',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"Z{{rand}}\"}}]}',0,null"
  stub "'PUT','https://www.zohoapis.in/crm/v8/$m',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
done
stub "'GET','$B/contacts%',200,'{\"code\":0,\"contacts\":[{\"contact_id\":\"CUST1\"}]}',0,null"
stub "'POST','$B/invoices?%',201,'{\"code\":0,\"invoice\":{\"invoice_id\":\"INV{{rand}}\",\"invoice_number\":\"INV-000{{rand}}\"}}',0,null"
stub "'POST','$B/invoices/%/status/sent%',200,'{\"code\":0}',0,null"
stub "'PUT','$B/invoices/%',200,'{\"code\":0}',0,null"
stub "'POST','$B/customerpayments?%',201,'{\"code\":0,\"payment\":{\"payment_id\":\"PAY1\"}}',0,null"
stub "'GET','$B/customerpayments/PAY1%',200,'{\"code\":0,\"payment\":{\"payment_id\":\"PAY1\",\"payment_mode\":\"cash\",\"account_id\":\"ACC9\"}}',0,null"
stub "'POST','$B/customerpayments/PAY1/refunds%',201,'{\"code\":0,\"payment_refund\":{\"payment_refund_id\":\"PR1\"}}',0,null"
as $OWNER "select zoho_copy_all()" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "invoice + payment in Books first"     "$($P -c "select count(*) from zoho_links where entity='books_payment' and local_key='$F1'")" "1"
ok "staff can't refund a fee"             "$(as $STAFF "select admin_refund('invoice','$F1',2500,'cash',null)")" "NOT_ALLOWED"
ok "fee paid in cash: not online"         "$(as $OWNER "select admin_refund('invoice','$F1',2500,'original',null)")" "REFUND_NOT_ONLINE"
X=$(as $OWNER "select admin_refund('invoice','$F1',2500,'cash','Moved away')")
ok "fee refunded in cash"                 "$X" '"amount": 2500'
ok "invoice shows refund"                 "$($P -c "select status||'/'||refund_amount||'/'||(refunded_at is not null) from fee_invoices where id='$F1'")" "paid/2500.00/true"
ok "invoice queued for Books"             "$($P -c "select count(*) from zoho_queue where entity='invoice' and local_key='$F1'")" "1"
$P -c "select zoho_sync(50)" >/dev/null
ok "Books refund posted against payment"  "$(cnt POST "$B/customerpayments/PAY1/refunds%")" "1"
L=$($P -c "select content from extensions.http_log where uri like '$B/customerpayments/PAY1/refunds%' order by at desc limit 1")
ok "Books refund uses the payment's account" "$L" '"from_account_id": "ACC9"'
ok "Books refund amount"                  "$L" '"amount": 2500'
ok "Books refund mode cash"               "$L" '"refund_mode": "cash"'
ok "Books refund linked"                  "$($P -c "select zoho_id from zoho_links where entity='books_refund'")" "PR1"
su_ "update fee_invoices set description = description where id='$F1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "no duplicate Books refund"            "$(cnt POST "$B/customerpayments/PAY1/refunds%")" "1"
ok "nothing failed"                       "$($P -c "select count(*) from zoho_queue where attempts > 0")" "0"
ok "refunding again refused"              "$(as $OWNER "select admin_refund('invoice','$F1',1,'cash',null)")" "REFUND_TOO_MUCH"

echo "== 2% service charge on a turf advance"
su_ "update business_settings set online_fee_percent = 2 where id = 1" >/dev/null
BS=$(paid_booking football football $D 12:00)
SC=$($P -c "select service_charge from bookings where id='$BS'")
AD=$($P -c "select amount_paid from bookings where id='$BS'")
ok "charge is 2% of the advance"          "$($P -c "select $SC = round($AD*0.02,2) and $SC > 0")" "t"
QS=$(as $OWNER "select admin_refund_quote('booking','$BS')")
ok "quote: money left includes the charge" "$($P -c "select ($(echo "$QS" | grep -o '"left": [0-9.]*' | cut -d' ' -f2)) = $AD + $SC")" "t"
ok "quote: suggestion is the advance only" "$QS" "\"suggested\": $AD"
ok "more than advance + charge refused"   "$(as $OWNER "select admin_refund('booking','$BS',$AD + $SC + 1,'original',null)")" "REFUND_TOO_MUCH"
XS=$(as $OWNER "select admin_refund('booking','$BS',$AD + $SC,'original','We cancelled')")
ok "owner can give the charge back too"   "$XS" '"status": "processed"'
ok "Razorpay refunded advance + charge"   "$($P -c "select (content::jsonb->>'amount')::numeric = ($AD + $SC)*100 from extensions.http_log where uri like '%/refund' order by at desc limit 1")" "t"
su_ "update business_settings set online_fee_percent = 0 where id = 1" >/dev/null

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
