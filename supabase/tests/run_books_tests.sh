#!/usr/bin/env bash
# Step 7b: Zoho Books sync of academy fee invoices. Zoho is stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_books_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
no()  { if [[ "$2" != *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      should not contain: $3"; echo "      got: $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
stub() { su_ "insert into extensions.http_stub (method, uri_like, status, content, prio, content_like) values ($1)" >/dev/null; }
last() { $P -c "select $1 from extensions.http_log where uri like '$2' order by at desc limit 1"; }
cnt() { $P -c "select count(*) from extensions.http_log where method='$1' and uri like '$2'"; }
B=https://www.zohoapis.in/books/v3

OWNER=11111111-1111-1111-1111-111111111111; STAFF=22222222-2222-2222-2222-222222222222; PAR=66666666-6666-6666-6666-666666666666

psql -d $DB -X -q -f "$(dirname "$0")/00_stub.sql" >/dev/null 2>&1
for m in 020_zoho_crm 021_zoho_books 022_booking_channels 023_trial_leads 024_books_due_date; do psql -d $DB -X -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../migrations/$m.sql" >/dev/null 2>/tmp/books_mig.err || { echo "migration $m failed"; cat /tmp/books_mig.err; exit 1; }; done

echo "== reset (CRM already connected)"
su_ "truncate leads, students, fee_invoices, bookings, rate_limits, admin_users, zoho_queue, zoho_links cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 insert into vault.decrypted_secrets(name, decrypted_secret) values ('zoho_client_id','1000.X'),('zoho_client_secret','s'),('zoho_refresh_token','1000.r');
 update zoho_config set enabled=true, org_name='MARINA FOOTBALL CLUB', access_token='1000.tok', token_expires=now()+interval '1 hour', api_url='https://www.zohoapis.in',
   books_org_id=null, books_org_name=null, books_item_id=null, last_error=null;
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$STAFF','staff@x.in'),('$PAR','priya@mail.com');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner'),('$STAFF','staff@x.in','staff');" >/dev/null
for m in Accounts Contacts Deals; do
  stub "'POST','https://www.zohoapis.in/crm/v8/$m',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"Z{{rand}}\"}}]}',0,null"
  stub "'PUT','https://www.zohoapis.in/crm/v8/$m',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
done
S1=$($P -c "insert into students(name, dob, program_id, plan) values ('Diya P','2017-06-01','foundation','weekend') returning id")
S2=$($P -c "insert into students(name, dob, program_id, plan) values ('Orphan K','2016-02-02','foundation','weekday') returning id")
su_ "insert into student_guardians(student_id,name,email,phone) values ('$S1','Priya P','priya@mail.com','9840011122')" >/dev/null
I0=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$S1','2026-11-01','Monthly coaching fee',2500,2500,'2026-11-10') returning id")
$P -c "select zoho_sync(50)" >/dev/null

echo "== Books off until the owner sets the org"
ok "invoice not queued for Books yet"     "$($P -c "select count(*) from zoho_queue where entity='invoice'")" "0"
ok "status shows no Books org"            "$(as $OWNER "select coalesce(zoho_status()->>'books_org_id','none')")" "none"
ok "staff can't set the Books org"        "$(as $STAFF "select zoho_set_books_org('60000001')")" "NOT_ALLOWED"
ok "parent can't set it"                  "$(as $PAR "select zoho_set_books_org('60000001')")" "NOT_ALLOWED"
ok "bad id refused"                       "$(as $OWNER "select zoho_set_books_org('abc')")" "ZOHO_INPUT"
stub "'GET','$B/organizations%',401,'{\"code\":57,\"message\":\"You are not authorized to perform this operation\"}',0,null"
ok "old code without Books scope: clear error" "$(as $OWNER "select zoho_set_books_org('60000001')")" "ZOHO_BOOKS_SCOPE"
su_ "delete from extensions.http_stub where uri_like like '%organizations%'" >/dev/null
stub "'GET','$B/organizations%',200,'{\"code\":0,\"organizations\":[{\"organization_id\":\"60000001\",\"name\":\"MARINA FOOTBALL CLUB\"},{\"organization_id\":\"777\",\"name\":\"Vins Info\"}]}',0,null"
ok "org the login can't open refused"     "$(as $OWNER "select zoho_set_books_org('60000999')")" "ZOHO_BOOKS_ORG: MARINA FOOTBALL CLUB (60000001), Vins Info (777)"
ok "nothing saved after refusal"          "$($P -c "select coalesce(books_org_id,'none') from zoho_config")" "none"
S=$(as $OWNER "select zoho_set_books_org('60000001')")
ok "Books org saved"                      "$S" '"books_org_id": "60000001"'
ok "Books org name shown"                 "$S" '"books_org_name": "MARINA FOOTBALL CLUB"'

echo "== new invoice → Books"
stub "'GET','$B/items%',200,'{\"code\":0,\"items\":[]}',0,null"
stub "'POST','$B/items%',201,'{\"code\":0,\"item\":{\"item_id\":\"ITEM1\"}}',0,null"
stub "'GET','$B/contacts%',200,'{\"code\":0,\"contacts\":[]}',0,null"
stub "'POST','$B/contacts%',201,'{\"code\":0,\"contact\":{\"contact_id\":\"CUST1\"}}',0,null"
stub "'POST','$B/invoices?%',201,'{\"code\":0,\"invoice\":{\"invoice_id\":\"INV{{rand}}\",\"invoice_number\":\"INV-000{{rand}}\"}}',0,null"
stub "'POST','$B/invoices/%/status/sent%',200,'{\"code\":0,\"message\":\"marked as sent\"}',0,null"
stub "'PUT','$B/invoices/%',200,'{\"code\":0,\"message\":\"updated\"}',0,null"
stub "'POST','$B/customerpayments%',201,'{\"code\":0,\"payment\":{\"payment_id\":\"PAY1\"}}',0,null"
stub "'POST','$B/invoices/%/status/void%',200,'{\"code\":0,\"message\":\"voided\"}',0,null"
I1=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$S1','2026-12-01','Monthly coaching fee',2500,2500,current_date + 10) returning id")
DUE=$($P -c "select to_char(current_date + 10,'YYYY-MM-DD')")
ok "new invoice queued"                   "$($P -c "select count(*) from zoho_queue where entity='invoice'")" "1"
R=$($P -c "select zoho_sync(50)")
ok "sent"                                 "$R" '"failed": 0'
ok "org id on every Books call"           "$($P -c "select bool_and(uri like '%organization_id=60000001') from extensions.http_log where uri like '$B/%'")" "t"
ok "service item made once"               "$(cnt POST "$B/items%")" "1"
ok "item name"                            "$(last content "$B/items%")" '"name": "Academy monthly fee"'
ok "looked up the parent by email first"  "$($P -c "select uri from extensions.http_log where method='GET' and uri like '$B/contacts?%' limit 1")" "email=priya%40mail.com"
C=$(last content "$B/contacts%")
ok "customer is the parent"               "$C" '"contact_name": "Priya P"'
ok "customer email"                       "$C" '"email": "priya@mail.com"'
V=$($P -c "select content from extensions.http_log where method='POST' and uri like '$B/invoices?%' order by at desc limit 1")
ok "invoice for the customer"             "$V" '"customer_id": "CUST1"'
ok "website number as reference"          "$V" "\"reference_number\": \"$($P -c "select number from fee_invoices where id='$I1'")\""
ok "amount"                               "$V" '"rate": 2500'
ok "uses the item"                        "$V" '"item_id": "ITEM1"'
ok "due date"                             "$V" "\"due_date\": \"$DUE\""
ok "line says student + month"            "$V" "Diya P (Dec 2026)"
no "no tax sent"                          "$V" "tax"
ok "marked sent"                          "$(cnt POST "$B/invoices/%/status/sent%")" "1"
ok "Books number written back"            "$($P -c "select zoho_invoice_no like 'INV-000%' from fee_invoices where id='$I1'")" "t"
ok "writing the number back didn't re-queue" "$($P -c "select count(*) from zoho_queue")" "0"
ok "Nov invoice (before Books) not sent"  "$($P -c "select count(*) from zoho_links where entity='books_invoice' and local_key='$I0'")" "0"

echo "== edit before payment, then paid"
su_ "update fee_invoices set amount=2000, total=2000 where id='$I1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "edit updates the Books invoice"       "$(last "method || ' ' || content" "$B/invoices/INV%")" '"rate": 2000'
ok "no second invoice"                    "$(cnt POST "$B/invoices?%")" "1"
su_ "update fee_invoices set status='paid', paid_at='2026-12-05 10:00+05:30', paid_via='online', payment_ref='pay_RZP123' where id='$I1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
Y=$(last content "$B/customerpayments%")
ok "payment recorded"                     "$Y" '"amount": 2000'
ok "applied to the invoice"               "$Y" '"amount_applied": 2000'
ok "payment date"                         "$Y" '"date": "2026-12-05"'
ok "Razorpay id as reference"             "$Y" '"reference_number": "pay_RZP123"'
ok "online → bank transfer mode"          "$Y" '"payment_mode": "banktransfer"'
ok "customer reused (no 2nd contact)"     "$(cnt POST "$B/contacts%")" "1"
su_ "update fee_invoices set notes='thanks' where id='$I1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "payment never recorded twice"         "$(cnt POST "$B/customerpayments%")" "1"
ok "paid invoice not edited"              "$(cnt PUT "$B/invoices/%")" "1"

echo "== cash, cancel, hand-entered, no parent"
I2=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total) values ('$S1','2027-01-01','Monthly coaching fee',2500,2500) returning id")
$P -c "select zoho_sync(50)" >/dev/null
su_ "select admin_mark_invoice_paid('$I2','cash','R-9')" >/dev/null 2>&1 || su_ "update fee_invoices set status='paid', paid_at=now(), paid_via='cash', payment_ref='R-9' where id='$I2'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "cash payment mode"                    "$(last content "$B/customerpayments%")" '"payment_mode": "cash"'
I3=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total) values ('$S1','2027-02-01','Monthly coaching fee',2500,2500) returning id")
$P -c "select zoho_sync(50)" >/dev/null
su_ "update fee_invoices set status='cancelled' where id='$I3'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "cancelled → voided in Books"          "$(cnt POST "$B/invoices/%/status/void%")" "1"
I4=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, status) values ('$S1','2027-03-01','x',1,1,'cancelled') returning id")
$P -c "select zoho_sync(50)" >/dev/null
ok "cancelled before reaching Books: nothing sent" "$(cnt POST "$B/invoices?%")" "3"
I5=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, zoho_invoice_no) values ('$S1','2027-04-01','Monthly coaching fee',2500,2500,'INV-MANUAL') returning id")
$P -c "select zoho_sync(50)" >/dev/null
ok "hand-entered Zoho number: left alone" "$(cnt POST "$B/invoices?%")" "3"
I6=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total) values ('$S2','2026-12-01','Monthly coaching fee',3500,3500) returning id")
$P -c "select zoho_sync(50)" >/dev/null
ok "student with no parent: clear error"  "$(as $OWNER "select zoho_status()->>'last_error'")" "Orphan K has no parent email"
ok "shown as a waiting failure"           "$(as $OWNER "select zoho_status()->'failures'")" "Orphan K"

echo "== Books errors"
su_ "delete from zoho_queue" >/dev/null
stub "'POST','$B/invoices?%',400,'{\"code\":1001,\"message\":\"Invoice date is in a locked period\"}',9,null"
su_ "insert into student_guardians(student_id,name,email) values ('$S2','Kumar K','kumar@x.in')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
su_ "update fee_invoices set notes='retry' where id='$I6'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "Books message shown to admin"         "$(as $OWNER "select zoho_status()->>'last_error'")" "locked period"
su_ "delete from extensions.http_stub where prio=9" >/dev/null
ok "Sync now gets it through"             "$(as $OWNER "select zoho_sync_now()->'linked'->>'invoices'")" "4"
ok "status counts payments"               "$(as $OWNER "select zoho_status()->'linked'->>'payments'")" "2"

echo "== copy all includes invoices"
su_ "delete from zoho_queue" >/dev/null
as $OWNER "select zoho_copy_all()" >/dev/null
ok "copy all queues every non-cancelled invoice" "$($P -c "select count(*) from zoho_queue where entity='invoice'")" "5"
as $OWNER "select zoho_sync_now()" >/dev/null
ok "re-copy makes no duplicates"          "$(cnt POST "$B/invoices?%")" "5"
ok "Nov invoice now copied too"           "$($P -c "select count(*) from zoho_links where entity='books_invoice' and local_key='$I0'")" "1"

echo "== invoice made after its due date"
su_ "delete from zoho_queue" >/dev/null
I8=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total, due_date) values ('$S1','2027-06-01','late',3500,3500, current_date - 12) returning id")
su_ "select zoho_sync(50)" >/dev/null
ok "late invoice reached Books"           "$($P -c "select count(*) from zoho_links where entity='books_invoice' and local_key='$I8'")" "1"
ok "Books due date not before invoice date" "$($P -c "select (content::jsonb->>'due_date') >= (content::jsonb->>'date') from extensions.http_log where method='POST' and uri like '$B/invoices?%' order by at desc limit 1")" "t"

echo "== switch Books off"
S=$(as $OWNER "select zoho_set_books_org('')")
ok "Books off"                            "$(echo "$S" | grep -c '"books_org_id": null')" "1"
I7=$($P -c "insert into fee_invoices(student_id, period_month, description, amount, total) values ('$S1','2027-05-01','x',1,1) returning id")
ok "no Books queue when off"              "$($P -c "select count(*) from zoho_queue where entity='invoice'")" "0"
ok "CRM deal still queued"                "$($P -c "select count(*) from zoho_queue where entity='deal'")" "1"

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
