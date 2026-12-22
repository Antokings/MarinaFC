#!/usr/bin/env bash
# Website registrations / enquiries (migration 015).
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_leads_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
ADM=11111111-1111-1111-1111-111111111111; CU=88888888-8888-8888-8888-888888888888

echo "== reset"
for f in 015_leads 016_job_applications; do psql -d $DB -X -q -f "$(dirname "$0")/../migrations/$f.sql" >/dev/null 2>&1; done
su_ "truncate leads cascade; delete from storage.objects where bucket_id='resumes'; delete from rate_limits where key like 'lead:%';
 delete from auth.users where id in ('$ADM','$CU'); delete from admin_users where user_id='$ADM';
 insert into auth.users(id,email) values ('$ADM','owner@x.in'),('$CU','someone@mail.com');
 insert into admin_users(user_id,email,role) values ('$ADM','owner@x.in','owner');" >/dev/null

REG='{"player":"Arjun K","dob":"2016-04-02","gender":"Boy","program":"Developmental Pathway (U-9 to U-10)","batch":"Weekend batch · Sat & Sun · ₹2,500 / month","parent":"Kumar K","phone":"98400 11111","email":"Kumar@Mail.com","trial":"on","medical":"asthma","via":"whatsapp"}'
echo "== anyone can send"
ok "anon sends a registration"              "$(anon "select submit_lead('registration', \$j\$$REG\$j\$)")" "L-"
ok "anon sends an enquiry"                  "$(anon "select submit_lead('enquiry', '{\"name\":\"Office Team\",\"phone\":\"+91 9876543210\",\"email\":\"a@b.in\",\"subject\":\"Corporate / private event\",\"message\":\"Friday league?\"}')")" "L-"
ok "fields are stored"                      "$($P -c "select name||'/'||parent_name||'/'||phone||'/'||email||'/'||plan||'/'||wants_trial||'/'||dob from leads where kind='registration'")" "Arjun K/Kumar K/9840011111/kumar@mail.com/weekend/true/2016-04-02"
ok "bad phone refused"                      "$(anon "select submit_lead('enquiry', '{\"name\":\"X Y\",\"phone\":\"12345\"}')")" "INVALID_PHONE"
ok "missing name refused"                   "$(anon "select submit_lead('enquiry', '{\"phone\":\"9876543210\"}')")" "INVALID_NAME"
ok "bot (honeypot) quietly ignored"         "$(anon "select submit_lead('enquiry', '{\"name\":\"Bot Bot\",\"phone\":\"9876543210\",\"website\":\"spam.com\"}')")" "L-OK"
ok "…and not stored"                        "$($P -c "select count(*) from leads where name='Bot Bot'")" "0"
for i in 1 2 3 4; do anon "select submit_lead('enquiry', '{\"name\":\"Same Phone\",\"phone\":\"9000000001\"}')" >/dev/null; done
ok "6th from one number in an hour refused" "$(anon "select submit_lead('enquiry', '{\"name\":\"Same Phone\",\"phone\":\"9000000001\"}'); select submit_lead('enquiry', '{\"name\":\"Same Phone\",\"phone\":\"9000000001\"}')")" "TOO_MANY_REQUESTS"

echo "== only admins can read"
ok "anon can't read leads"                  "$(anon "select count(*) from leads")" "permission denied"
ok "a customer sees none"                   "$(as $CU "select count(*) from leads")" "0"
ok "a customer can't change one"            "$(as $CU "update leads set status='closed' returning 'x'")" ""
ok "admin sees them"                        "$(as $ADM "select count(*) >= 6 from leads")" "t"

echo "== registration becomes a student"
L=$($P -c "select id from leads where kind='registration'")
ok "customer can't convert"                 "$(as $CU "select admin_convert_lead('$L')")" "FORBIDDEN"
as $ADM "select admin_convert_lead('$L')" >/dev/null
ok "student created with programme + batch" "$($P -c "select s.name||'/'||s.program_id||'/'||s.plan||'/'||s.medical from students s join leads l on l.student_id=s.id where l.id='$L'")" "Arjun K/developmental/weekend/asthma"
ok "parent login added"                     "$($P -c "select g.email from student_guardians g join leads l on l.student_id=g.student_id where l.id='$L'")" "kumar@mail.com"
ok "lead marked joined"                     "$($P -c "select status from leads where id='$L'")" "joined"
ok "converting twice makes no second child" "$(as $ADM "select admin_convert_lead('$L')"; $P -c "select count(*) from students where name='Arjun K'")" "1"
su_ "delete from students where name='Arjun K'" >/dev/null

echo "== coach job applications (016)"
U=3f1c2b9a-1111-4222-8333-944455556666
ok "anon uploads a CV to its own folder"    "$(anon "insert into storage.objects(bucket_id,name) values ('resumes','applications/$U/ravi-cv.pdf') returning 'up'")" "up"
ok "anon can't upload elsewhere"            "$(anon "insert into storage.objects(bucket_id,name) values ('resumes','other/x.pdf')")" "row-level security"
ok "anon can't upload to the photos bucket" "$(anon "insert into storage.objects(bucket_id,name) values ('academy','applications/$U/x.pdf')")" "row-level security"
ok "anon can't list CVs"                    "$(anon "select count(*) from storage.objects")" "permission denied"
ok "a customer can't open CVs"              "$(as $CU "select count(*) from storage.objects where bucket_id='resumes'")" "0"
ok "admin can open CVs"                     "$(as $ADM "select count(*) from storage.objects where bucket_id='resumes'")" "1"
ok "anon applies with CV"                   "$(anon "select submit_lead('job', '{\"name\":\"Ravi Coach\",\"phone\":\"9840044444\",\"email\":\"ravi@coach.in\",\"role\":\"Head coach\",\"licence\":\"AIFF C\",\"experience\":\"8\",\"area\":\"Porur\",\"about\":\"8 years with U-14\",\"resume_path\":\"applications/$U/ravi-cv.pdf\"}')")" "L-"
ok "stored with role, CV and description"   "$($P -c "select role||'/'||resume_path||'/'||message from leads where kind='job'")" "Head coach/applications/$U/ravi-cv.pdf/8 years with U-14"
ok "CV path outside the folder refused"     "$(anon "select submit_lead('job', '{\"name\":\"Bad Path\",\"phone\":\"9840055555\",\"email\":\"b@p.in\",\"role\":\"Other\",\"licence\":\"AIFF D\",\"experience\":\"2\",\"area\":\"Guindy\",\"resume_path\":\"../academy/x.pdf\"}')")" "INVALID_INPUT"
ok "application without area refused"      "$(anon "select submit_lead('job', '{\"name\":\"No Area\",\"phone\":\"9840066666\",\"email\":\"n@a.in\",\"role\":\"Other\",\"licence\":\"AIFF D\",\"experience\":\"3\"}')")" "MISSING_FIELDS"
ok "application without email refused"     "$(anon "select submit_lead('job', '{\"name\":\"No Mail\",\"phone\":\"9840077777\",\"role\":\"Other\",\"licence\":\"AIFF D\",\"experience\":\"3\",\"area\":\"Porur\"}')")" "MISSING_FIELDS"
ok "anon can't read applications"           "$(anon "select count(*) from leads where kind='job'")" "permission denied"

echo "RESULT: $pass passed, $fail failed"
[ $fail -eq 0 ]
