#!/usr/bin/env bash
# Step 7: Zoho CRM sync (Leads, Accounts, Contacts, Deals). Zoho's API is stubbed.
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_zoho_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
no()  { if [[ "$2" != *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      should not contain: $3"; echo "      got: $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
stub() { su_ "insert into extensions.http_stub (method, uri_like, status, content, prio, content_like) values ($1)" >/dev/null; }
last() { $P -c "select $1 from extensions.http_log where uri like '$2' order by at desc limit 1"; }

OWNER=11111111-1111-1111-1111-111111111111; C1=44444444-4444-4444-4444-444444444444; PAR=66666666-6666-6666-6666-666666666666
CID=1000.ABCDEFGHIJ1234567890; CSEC=abcdef0123456789abcdef0123456789ab; CODE=1000.0123456789abcdef.fedcba9876543210

for f in 00_stub; do psql -d $DB -X -q -f "$(dirname "$0")/$f.sql" >/dev/null 2>&1; done
for m in 020_zoho_crm 021_zoho_books 022_booking_channels 023_trial_leads; do psql -d $DB -X -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../migrations/$m.sql" >/dev/null 2>/tmp/zoho_mig.err || { echo "migration $m failed"; cat /tmp/zoho_mig.err; exit 1; }; done

echo "== reset"
su_ "truncate leads, students, fee_invoices, bookings, rate_limits, admin_users, zoho_queue, zoho_links cascade; delete from auth.users;
 delete from vault.decrypted_secrets; delete from extensions.http_stub; delete from extensions.http_log;
 update zoho_config set enabled=false, books_org_id=null, books_org_name=null, books_item_id=null, org_name=null, access_token=null, token_expires=null, last_error=null, last_sync_at=null, api_url='https://www.zohoapis.in';
 insert into auth.users(id,email) values ('$OWNER','owner@x.in'),('$C1','asha@x.in'),('$PAR','priya@mail.com');
 insert into admin_users(user_id,email,role) values ('$OWNER','owner@x.in','owner');" >/dev/null

echo "== not connected"
ok "status: not connected"               "$(as $OWNER "select zoho_status()->>'connected'")" "false"
ok "org is Marina FC's"                  "$(as $OWNER "select zoho_status()->>'org_id'")" "60081461217"
ok "parent can't see status"             "$(as $PAR "select zoho_status()")" "NOT_ALLOWED"
ok "anon can't see status"               "$(anon "select zoho_status()")" "permission denied"
ok "anon can't connect"                  "$(anon "select zoho_connect('a','b','c')")" "permission denied"
ok "parent can't connect"                "$(as $PAR "select zoho_connect('$CID','$CSEC','$CODE')")" "NOT_ALLOWED"
ok "anon can't run sync"                 "$(anon "select zoho_sync(5)")" "permission denied"
ok "logged-in can't run sync directly"   "$(as $PAR "select zoho_sync(5)")" "permission denied"
ok "zoho tables hidden from admins' browser too" "$(as $OWNER "select count(*) from zoho_config")" "permission denied"
ok "secret helper hidden"                "$(as $OWNER "select _zoho_secret('zoho_refresh_token')")" "permission denied"
anon "select submit_lead('enquiry','{\"name\":\"Early Bird\",\"phone\":\"9840000001\",\"message\":\"hi\"}')" >/dev/null
ok "nothing queued before connecting"    "$($P -c "select count(*) from zoho_queue")" "0"
ok "copy-all refused before connecting"  "$(as $OWNER "select zoho_copy_all()")" "ZOHO_NOT_CONNECTED"

echo "== connect"
ok "bad input refused"                   "$(as $OWNER "select zoho_connect('abc','short','nope')")" "ZOHO_INPUT"
stub "'POST','https://accounts.zoho.in/oauth/v2/token',200,'{\"error\":\"invalid_code\"}',0,'%authorization_code%'"
ok "expired code refused"                "$(as $OWNER "select zoho_connect('$CID','$CSEC','$CODE')")" "ZOHO_AUTH: invalid_code"
su_ "delete from extensions.http_stub" >/dev/null
stub "'POST','https://accounts.zoho.in/oauth/v2/token',200,'{\"access_token\":\"1000.tokA\",\"refresh_token\":\"1000.refresh1\",\"expires_in\":3600,\"api_domain\":\"https://www.zohoapis.in\"}',0,'%authorization_code%'"
stub "'GET','https://www.zohoapis.in/crm/v8/org',200,'{\"org\":[{\"zgid\":\"999\",\"domain_name\":\"org999\",\"company_name\":\"Vins Info\"}]}',0,null"
ok "another org's login refused"         "$(as $OWNER "select zoho_connect('$CID','$CSEC','$CODE')")" "ZOHO_WRONG_ORG: Vins Info"
ok "nothing kept after refusal"          "$($P -c "select count(*) from vault.decrypted_secrets where name like 'zoho%'")" "0"
ok "still not enabled"                   "$($P -c "select enabled from zoho_config")" "f"
su_ "delete from extensions.http_stub where uri_like like '%/org'" >/dev/null
stub "'GET','https://www.zohoapis.in/crm/v8/org',200,'{\"org\":[{\"zgid\":\"60081461217\",\"domain_name\":\"org60081461217\",\"company_name\":\"Marina FC\"}]}',0,null"
S=$(as $OWNER "select zoho_connect('$CID','$CSEC','$CODE')")
ok "connected"                           "$S" '"connected": true'
ok "org name shown"                      "$S" '"org_name": "Marina FC"'
no "secrets never returned"              "$S" "$CSEC"
no "refresh token never returned"        "$S" "refresh1"
ok "code sent in the body, not the URL"  "$(last "uri" '%oauth%')" "https://accounts.zoho.in/oauth/v2/token"
ok "form body has the code"              "$(last "content" '%oauth%')" "code=$CODE"
ok "org id sent on CRM calls"            "$(last "hdrs" '%/crm/v8/org')" "X-CRM-ORG: 60081461217"
ok "3 secrets in Vault"                  "$($P -c "select string_agg(name, ',' order by name) from vault.decrypted_secrets")" "zoho_client_id,zoho_client_secret,zoho_refresh_token"
ok "reconnect updates, no duplicates"    "$(as $OWNER "select zoho_connect('$CID','$CSEC','$CODE')->>'connected'"; $P -c "select count(*) from vault.decrypted_secrets")" "3"

echo "== leads"
stub "'POST','https://www.zohoapis.in/crm/v8/Leads',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"L{{rand}}\"}}]}',0,null"
stub "'PUT','https://www.zohoapis.in/crm/v8/Leads',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"same\"}}]}',0,null"
REF=$(anon "select submit_lead('registration','{\"player\":\"Arjun K\",\"parent\":\"Meena K\",\"phone\":\"9840000002\",\"email\":\"Meena@x.in\",\"program\":\"Foundation Pathway\",\"batch\":\"Weekend\",\"dob\":\"2018-04-02\",\"gender\":\"Boy\",\"trial\":\"on\"}')")
ok "website form queued"                 "$($P -c "select count(*) from zoho_queue where entity='lead'")" "1"
R=$($P -c "select zoho_sync(50)")
ok "sync sent it"                        "$R" '"sent": 1'
C=$(last "content" '%/Leads')
ok "Lead name is the parent"             "$C" '"Last_Name": "Meena K"'
ok "trial registration → Free trial request" "$C" '"Company": "Free trial request"'
ok "player in description"               "$C" "Player: Arjun K"
ok "ref in description"                  "$C" "Ref: $REF"
ok "status mapped"                       "$C" '"Lead_Status": "Not Contacted"'
ok "workflows not triggered"             "$C" '"trigger": []'
ok "Zoho token used"                     "$(last "auth" '%/Leads')" "Zoho-oauthtoken 1000.tokA"
ok "org header on Leads"                 "$(last "hdrs" '%/Leads')" "X-CRM-ORG: 60081461217"
ok "link saved"                          "$($P -c "select zoho_id like 'L%' from zoho_links where entity='lead'")" "t"
ok "queue empty"                         "$($P -c "select count(*) from zoho_queue")" "0"
su_ "update leads set status='contacted' where ref='$REF'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "update goes as PUT with the id"      "$(last "method || ' ' || content" '%/Leads')" '"id": "L'
ok "updated status"                      "$(last "content" '%/Leads')" '"Lead_Status": "Contacted"'
ok "no second lead created"              "$($P -c "select count(*) from extensions.http_log where method='POST' and uri like '%/Leads'")" "1"
# a picklist value Zoho doesn't know: drop that field and try again
stub "'PUT','https://www.zohoapis.in/crm/v8/Leads',202,'{\"data\":[{\"code\":\"INVALID_DATA\",\"status\":\"error\",\"message\":\"invalid data\",\"details\":{\"api_name\":\"Lead_Status\"}}]}',5,'%Lost Lead%'"
su_ "update leads set status='closed' where ref='$REF'" >/dev/null
R=$($P -c "select zoho_sync(50)")
ok "rejected picklist value is dropped, record still saved" "$R" '"sent": 1'
no "retry left Lead_Status out"          "$(last "content" '%/Leads')" "Lead_Status"
# job application
anon "select submit_lead('job','{\"name\":\"Coach Ravi\",\"phone\":\"9840000003\",\"email\":\"ravi@x.in\",\"role\":\"Head coach\",\"licence\":\"AFC C\",\"experience\":\"6\",\"area\":\"Adyar\"}')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
C=$(last "content" '%/Leads')
ok "coach application → Company"         "$C" '"Company": "Coach application"'
ok "role → Designation"                  "$C" '"Designation": "Head coach"'
ok "licence in description"              "$C" "Licence: AFC C"
anon "select submit_lead('enquiry','{\"name\":\"Trial Mum\",\"phone\":\"9840000004\",\"subject\":\"Free trial session\",\"message\":\"U-10\"}')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "enquiry about a free trial → Free trial request" "$(last "content" '%/Leads')" '"Company": "Free trial request"'
ok "flagged at the top of the description" "$(last "content" '%/Leads')" "FREE TRIAL REQUESTED"
anon "select submit_lead('registration','{\"player\":\"No Trial\",\"parent\":\"Plain P\",\"phone\":\"9840000005\"}')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "registration without trial stays Academy registration" "$(last "content" '%/Leads')" '"Company": "Academy registration"'

echo "== students → Accounts, Contacts, Deals"
stub "'POST','https://www.zohoapis.in/crm/v8/Accounts',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"A{{rand}}\"}}]}',0,null"
stub "'PUT','https://www.zohoapis.in/crm/v8/Accounts',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
stub "'POST','https://www.zohoapis.in/crm/v8/Contacts',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"C{{rand}}\"}}]}',0,null"
stub "'PUT','https://www.zohoapis.in/crm/v8/Contacts',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
stub "'POST','https://www.zohoapis.in/crm/v8/Deals',202,'{\"data\":[{\"code\":\"MANDATORY_NOT_FOUND\",\"status\":\"error\",\"details\":{\"api_name\":\"Pipeline\"}}]}',0,null"
stub "'POST','https://www.zohoapis.in/crm/v8/Deals',201,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"D{{rand}}\"}}]}',5,'%Pipeline%'"
stub "'PUT','https://www.zohoapis.in/crm/v8/Deals',200,'{\"data\":[{\"code\":\"SUCCESS\",\"status\":\"success\",\"details\":{\"id\":\"x\"}}]}',0,null"
S1=$($P -c "insert into students(name, dob, gender, program_id, plan, joined_on) values ('Diya P','2017-06-01','Girl','foundation','weekend','2026-12-01') returning id")
S2=$($P -c "insert into students(name, dob, gender, program_id, plan, monthly_fee) values ('Kabir P','2015-01-09','Boy','developmental','weekday',3000) returning id")
su_ "insert into student_guardians(student_id,name,email,phone,relation) values ('$S1','Priya P','Priya@Mail.com','9840011122','Mother'),('$S2','Priya P','priya@mail.com','9840011122','Mother')" >/dev/null
ok "contact + 2 deals queued"            "$($P -c "select string_agg(entity, ',' order by entity) from zoho_queue")" "contact,deal,deal"
R=$($P -c "select zoho_sync(50)")
ok "all sent"                            "$R" '"sent": 3'
ok "one family account for siblings"     "$($P -c "select count(*) from zoho_links where entity='account'")" "1"
ok "one parent contact"                  "$($P -c "select count(*) from zoho_links where entity='contact'")" "1"
ok "two deals"                           "$($P -c "select count(*) from zoho_links where entity='deal'")" "2"
ok "account created once"                "$($P -c "select count(*) from extensions.http_log where method='POST' and uri like '%/Accounts'")" "1"
ok "account name"                        "$($P -c "select content from extensions.http_log where uri like '%/Accounts' order by at limit 1")" '"Account_Name": "Priya P family"'
ok "account lists both players"          "$($P -c "select content from extensions.http_log where uri like '%/Accounts' order by at desc limit 1")" "Players: Diya P, Kabir P"
CT=$($P -c "select content from extensions.http_log where method='POST' and uri like '%/Contacts' limit 1")
ok "contact email lowercased"            "$CT" '"Email": "priya@mail.com"'
ok "contact linked to the account"       "$CT" "\"Account_Name\": {\"id\": \"$($P -c "select zoho_id from zoho_links where entity='account'")\"}"
D=$($P -c "select content from extensions.http_log where uri like '%/Deals' and content like '%Kabir%' order by at desc limit 1")
ok "deal name"                           "$D" '"Deal_Name": "Kabir P – Developmental Pathway (Weekday)"'
ok "own fee as amount"                   "$D" '"Amount": 3000'
ok "active = Closed Won"                 "$D" '"Stage": "Closed Won"'
ok "deal linked to parent contact"       "$D" "\"Contact_Name\": {\"id\": \"$($P -c "select zoho_id from zoho_links where entity='contact'")\"}"
ok "Pipeline added when Zoho asks"       "$D" '"Pipeline": "Standard (Standard)"'
D1=$($P -c "select content from extensions.http_log where uri like '%/Deals' and content like '%Diya%' order by at desc limit 1")
ok "weekend fee from settings"           "$D1" "\"Amount\": $($P -c "select weekend_fee from business_settings where id=1")"
ok "closing date = joined on"            "$D1" '"Closing_Date": "2026-12-01"'

echo "== fees and status flow through"
su_ "insert into fee_invoices(student_id, period_month, description, amount, total, status) values ('$S1','2026-12-01','Dec fee',2500,2500,'unpaid')" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "fees due on the deal"                "$(last "content" '%/Deals')" "Fees due: Rs 2500"
ok "update is a PUT"                     "$(last "method" '%/Deals')" "PUT"
su_ "update fee_invoices set status='paid', paid_at='2026-12-05 10:00+05:30', paid_via='upi' where student_id='$S1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "last paid on"                        "$(last "content" '%/Deals')" "Last paid on: 05 Dec 2026"
su_ "update students set status='left' where id='$S2'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "left = Closed Lost"                  "$(last "content" '%/Deals')" '"Stage": "Closed Lost"'

echo "== failures are kept and shown"
stub "'PUT','https://www.zohoapis.in/crm/v8/Deals',400,'{\"data\":[{\"code\":\"LIMIT_EXCEEDED\",\"status\":\"error\",\"message\":\"API limit reached\"}]}',9,null"
su_ "update students set notes='x' where id='$S1'" >/dev/null
R=$($P -c "select zoho_sync(50)")
ok "failure counted"                     "$R" '"failed": 1'
ST=$(as $OWNER "select zoho_status()")
ok "error shown to admin"                "$ST" "API limit reached"
ok "still waiting to retry"              "$ST" '"waiting": 1'
su_ "update zoho_queue set attempts=5" >/dev/null
ok "after 5 tries: marked failed"        "$(as $OWNER "select zoho_status()->>'failed'")" "1"
$P -c "select zoho_sync(50)" >/dev/null
ok "failed ones not retried by cron"     "$($P -c "select attempts from zoho_queue")" "5"
su_ "delete from extensions.http_stub where prio=9" >/dev/null
ok "Sync now retries failed ones"        "$(as $OWNER "select zoho_sync_now()->>'sent'")" "1"
ok "error cleared"                       "$(as $OWNER "select coalesce(zoho_status()->>'last_error','none')")" "none"
# record deleted in Zoho: make it again
stub "'PUT','https://www.zohoapis.in/crm/v8/Deals',202,'{\"data\":[{\"code\":\"INVALID_DATA\",\"status\":\"error\",\"details\":{\"api_name\":\"id\"}}]}',9,null"
OLD=$($P -c "select zoho_id from zoho_links where entity='deal' and local_key='$S1'")
su_ "update students set notes='y' where id='$S1'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "deleted in Zoho → created again"     "$($P -c "select zoho_id <> '$OLD' from zoho_links where entity='deal' and local_key='$S1'")" "t"
su_ "delete from extensions.http_stub where prio=9" >/dev/null

echo "== token refresh"
su_ "update zoho_config set token_expires = now() - interval '1 minute'" >/dev/null
stub "'POST','https://accounts.zoho.in/oauth/v2/token',200,'{\"access_token\":\"1000.tokB\",\"expires_in\":3600}',0,'%refresh_token%'"
su_ "update leads set notes='n' where ref='$REF'" >/dev/null
$P -c "select zoho_sync(50)" >/dev/null
ok "refresh uses the Vault token"        "$(last "content" '%oauth%')" "refresh_token=1000.refresh1"
ok "new token used"                      "$(last "auth" '%/Leads')" "Zoho-oauthtoken 1000.tokB"
su_ "update zoho_config set token_expires = now() - interval '1 minute'; delete from extensions.http_stub where content_like='%refresh_token%'" >/dev/null
stub "'POST','https://accounts.zoho.in/oauth/v2/token',400,'{\"error\":\"invalid_client\"}',0,'%refresh_token%'"
su_ "update leads set notes='m' where ref='$REF'" >/dev/null
ok "revoked key: sync stops, error kept" "$($P -c "select zoho_sync(50)"; as $OWNER "select zoho_status()->>'last_error'")" "ZOHO_AUTH: invalid_client"
ok "website still works when Zoho is down" "$(anon "select submit_lead('enquiry','{\"name\":\"Later One\",\"phone\":\"9840000009\"}')")" "L-"
su_ "delete from extensions.http_stub where content_like='%refresh_token%'" >/dev/null
stub "'POST','https://accounts.zoho.in/oauth/v2/token',200,'{\"access_token\":\"1000.tokC\",\"expires_in\":3600}',0,'%refresh_token%'"

echo "== copy everything"
su_ "delete from zoho_queue" >/dev/null
S=$(as $OWNER "select zoho_copy_all()")
ok "all leads, parents, students queued" "$S" '"waiting": 9'
R=$(as $OWNER "select zoho_sync_now()")
ok "copied"                              "$R" '"waiting": 0'
ok "no duplicate deals"                  "$($P -c "select count(*) from zoho_links where entity='deal'")" "2"
ok "early enquiry now in Zoho too"       "$($P -c "select count(*) from zoho_links where entity='lead'")" "6"
ok "parent can't copy"                   "$(as $PAR "select zoho_copy_all()")" "NOT_ALLOWED"

echo "== disconnect"
S=$(as $OWNER "select zoho_disconnect()")
ok "disconnected"                        "$S" '"connected": false'
ok "secrets removed from Vault"          "$($P -c "select count(*) from vault.decrypted_secrets where name like 'zoho%'")" "0"
anon "select submit_lead('enquiry','{\"name\":\"After Off\",\"phone\":\"9840000010\"}')" >/dev/null
ok "nothing queued after disconnect"     "$($P -c "select count(*) from zoho_queue")" "0"
ok "parent can't disconnect"             "$(as $PAR "select zoho_disconnect()")" "NOT_ALLOWED"

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
