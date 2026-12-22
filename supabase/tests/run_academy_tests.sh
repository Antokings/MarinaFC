#!/usr/bin/env bash
# Academy admin + parent access rules (migration 012).
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_academy_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }

ADM=11111111-1111-1111-1111-111111111111; PA=66666666-6666-6666-6666-666666666666; PB=77777777-7777-7777-7777-777777777777; CU=88888888-8888-8888-8888-888888888888

echo "== reset"
for f in 013_parent_portal 014_batches_fees_reminders; do psql -d $DB -X -q -f "$(dirname "$0")/../migrations/$f.sql" >/dev/null 2>&1; done
su_ "truncate fee_reminders, academy_month_runs, fee_invoices, media_students, media, student_guardians, students, announcements, admin_users, audit_log cascade; delete from storage.objects;
 delete from auth.users where id in ('$ADM','$PA','$PB','$CU');
 insert into auth.users(id,email) values ('$ADM','owner@x.in'),('$PA','Priya@Mail.com'),('$PB','ravi@mail.com'),('$CU','someone@mail.com');
 insert into admin_users(user_id,email,role) values ('$ADM','owner@x.in','owner');
 update academy_programs set monthly_fee = case id when 'foundation' then 2000 when 'developmental' then 2500 else 3000 end;
 update business_settings set gst_percent = 18, fee_due_day = 5, weekday_fee = 3500, weekend_fee = 2500, reminder_days = '{5,7,10}', auto_invoice = true;" >/dev/null

echo "== admin manages students"
S1=$(as $ADM "insert into students(name, program_id, batch) values ('Arjun', 'foundation', 'Batch 1') returning 'id:'||id" | sed -n 's/^id://p')
S2=$(as $ADM "insert into students(name, program_id, monthly_fee) values ('Meera', 'advanced', 3500) returning 'id:'||id" | sed -n 's/^id://p')
S3=$(as $ADM "insert into students(name, program_id, status) values ('Old Boy', 'advanced', 'left') returning 'id:'||id" | sed -n 's/^id://p')
ok "admin added 3 students"                  "$(as $ADM "select count(*) from students")" "3"
as $ADM "insert into student_guardians(student_id, email, name) values ('$S1','  PRIYA@mail.com ','Priya'), ('$S2','ravi@mail.com','Ravi'), ('$S2','priya@mail.com','Priya')" >/dev/null
ok "guardian emails stored lower-case"      "$($P -c "select string_agg(distinct email, ',') from student_guardians")" "priya@mail.com,ravi@mail.com"
ok "a parent can't add students"            "$(as $PA "insert into students(name) values ('Hack')")" "row-level security"
ok "anon can't read students"               "$(anon "select count(*) from students")" "permission denied"

echo "== parents see only their own children"
ok "Priya (2 children) sees 2"              "$(as $PA "select count(*) from students")" "2"
ok "Ravi sees only Meera"                   "$(as $PB "select string_agg(name, ',') from students")" "Meera"
ok "a customer with no children sees none"  "$(as $CU "select count(*) from students")" "0"

echo "== photos and documents"
M1=$(as $ADM "insert into media(kind,title,file_path) values ('photo','Training day','media/a/1.jpg') returning 'id:'||id" | sed -n 's/^id://p')
M2=$(as $ADM "insert into media(kind,title,period,file_path) values ('document','Progress report','Oct – Dec 2026','media/b/report.pdf') returning 'id:'||id" | sed -n 's/^id://p')
as $ADM "insert into media_students values ('$M1','$S1'),('$M1','$S2'),('$M2','$S1')" >/dev/null
su_ "insert into storage.objects(bucket_id,name) values ('academy','media/a/1.jpg'),('academy','media/b/report.pdf'),('academy','media/c/other.jpg')" >/dev/null
ok "Ravi sees the group photo only"         "$(as $PB "select string_agg(title, ',') from media")" "Training day"
ok "Priya sees photo + Arjun's report"      "$(as $PA "select count(*) from media")" "2"
ok "Ravi can't see Arjun's report file"     "$(as $PB "select count(*) from storage.objects where name='media/b/report.pdf'")" "0"
ok "Priya can open it"                      "$(as $PA "select count(*) from storage.objects where name='media/b/report.pdf'")" "1"
ok "untagged files stay private"            "$(as $PA "select count(*) from storage.objects where name='media/c/other.jpg'")" "0"
ok "admin sees every file"                  "$(as $ADM "select count(*) from storage.objects")" "3"
ok "parent can't upload"                    "$(as $PA "insert into storage.objects(bucket_id,name) values ('academy','x.jpg')")" "row-level security"

echo "== monthly fee invoices"
ok "only admins generate"                   "$(as $PA "select admin_generate_fee_invoices('2027-01-01')")" "FORBIDDEN"
ok "generate January: 2 active students"    "$(as $ADM "select admin_generate_fee_invoices('2027-01-15')")" "2"
ok "running again adds none"                "$(as $ADM "select admin_generate_fee_invoices('2027-01-01')")" "0"
ok "weekday batch fee + 18% GST"            "$($P -c "select amount||'/'||gst_amount||'/'||total||'/'||due_date from fee_invoices where student_id='$S1'")" "3500.00/630.00/4130.00/2027-01-05"
ok "per-child fee overrides programme"      "$($P -c "select amount from fee_invoices where student_id='$S2'")" "3500.00"
ok "numbered MFC-YYYY-00001…"               "$($P -c "select count(*) from fee_invoices where number ~ '^MFC-[0-9]{4}-[0-9]{5}$'")" "2"
ok "Ravi sees only Meera's invoice"         "$(as $PB "select count(*) from fee_invoices")" "1"
ok "parent can't mark paid"                 "$(as $PB "select admin_mark_invoice_paid((select id from fee_invoices limit 1),'cash')")" "FORBIDDEN"
ok "parent can't edit an invoice"           "$(as $PB "update fee_invoices set status='paid' returning 'id:'||id" | sed -n 's/^id://p')" ""
I1=$($P -c "select id from fee_invoices where student_id='$S1'")
as $ADM "select admin_mark_invoice_paid('$I1','upi','UTR123')" >/dev/null
ok "admin records a UPI payment"            "$($P -c "select status||'/'||paid_via||'/'||payment_ref from fee_invoices where id='$I1'")" "paid/upi/UTR123"
ok "can't be paid twice"                    "$(as $ADM "select admin_mark_invoice_paid('$I1','cash')")" "INVALID_STATE"

echo "== news and offers"
as $ADM "insert into announcements(title,kind,audience) values ('Summer Cup','tournament','both'),('Corporate 5-a-side','corporate','website'),('Parents meeting','news','parents'),('Old news','news','both')" >/dev/null
su_ "update announcements set ends_on = current_date - 3 where title='Old news'" >/dev/null
ok "website shows public items only"        "$(anon "select string_agg(x->>'title', ',' order by x->>'title') from jsonb_array_elements(get_announcements('website')) x")" "Corporate 5-a-side,Summer Cup"
ok "parents see parent items"               "$(as $PA "select string_agg(x->>'title', ',' order by x->>'title') from jsonb_array_elements(get_announcements('parents')) x")" "Parents meeting,Summer Cup"
ok "anon can't ask for parent items"        "$(anon "select string_agg(x->>'title', ',' order by x->>'title') from jsonb_array_elements(get_announcements('parents')) x")" "Corporate 5-a-side,Summer Cup"
ok "anon can't write news"                  "$(anon "insert into announcements(title) values ('x')")" "permission denied"

echo "== admin logins (owner only)"
ok "owner makes Ravi staff"                 "$(as $ADM "select owner_set_admin('Ravi@mail.com','staff')")" "staff"
ok "Ravi is now an admin"                   "$(as $PB "select is_admin()")" "t"
ok "staff can't add admins"                 "$(as $PB "select owner_set_admin('someone@mail.com','owner')")" "FORBIDDEN"
ok "unknown email is refused"               "$(as $ADM "select owner_set_admin('nobody@mail.com','staff')")" "USER_NOT_FOUND"
ok "owner can't remove themselves"          "$(as $ADM "select owner_set_admin('owner@x.in', null)")" "CANNOT_REMOVE_SELF"
ok "owner removes Ravi"                     "$(as $ADM "select owner_set_admin('ravi@mail.com', null)")" "removed"
ok "Ravi is no longer admin"                "$(as $PB "select is_admin()")" "f"

echo "== parent portal (013)"
ok "Priya has 2 children"                   "$(as $PA "select parent_status()->>'children'")" "2"
ok "a customer with no children has 0"      "$(as $CU "select parent_status()->>'children'")" "0"
I2=$($P -c "select id from fee_invoices where student_id='$S2' and status='unpaid' limit 1")
ok "a stranger can't pay Meera's fee"       "$(as $CU "select parent_demo_pay_invoice('$I2','upi')")" "NOT_FOUND"
ok "bad method refused"                     "$(as $PB "select parent_demo_pay_invoice('$I2','cash')")" "INVALID_INPUT"
ok "Ravi pays Meera's fee online (demo)"    "$(as $PB "select parent_demo_pay_invoice('$I2','upi')->>'status'")" "paid"
ok "recorded as online with a DEMO ref"     "$($P -c "select paid_via||'/'||left(payment_ref,9) from fee_invoices where id='$I2'")" "online/DEMO-UPI-"
ok "paying twice is harmless"               "$(as $PA "select parent_demo_pay_invoice('$I2','card')->>'payment_ref'")" "DEMO-UPI-"
ok "anon can't pay"                         "$(anon "select parent_demo_pay_invoice('$I2','upi')")" "permission denied"

echo "== batches, automatic invoices, reminders (014)"
su_ "update business_settings set gst_percent = 0, fee_due_day = 10; update students set status='left'" >/dev/null
W1=$(as $ADM "insert into students(name, plan, joined_on) values ('Weekday Kid','weekday','2027-01-01') returning 'id:'||id" | sed -n 's/^id://p')
W2=$(as $ADM "insert into students(name, plan, joined_on) values ('Weekend Kid','weekend','2027-01-01') returning 'id:'||id" | sed -n 's/^id://p')
W3=$(as $ADM "insert into students(name, plan, joined_on, monthly_fee) values ('Sibling Kid','weekday','2027-01-01', 3000) returning 'id:'||id" | sed -n 's/^id://p')
ok "a child can't be in both batches"      "$(as $ADM "insert into students(name, plan) values ('Test Child','both')")" "students_plan_check"
as $ADM "insert into student_guardians(student_id,email,name) values ('$W2','ravi@mail.com','Ravi')" >/dev/null
ok "a parent can't run the job for another day" "$(as $PB "select academy_tick('2027-02-01')")" "FORBIDDEN"
ok "1 Feb: job raises 3 invoices"           "$(as $ADM "select academy_tick('2027-02-01')->>'invoices_created'")" "3"
ok "fees: weekend 2500, own fee 3000, weekday 3500" "$($P -c "select string_agg(amount::int::text, ',' order by amount) from fee_invoices where period_month='2027-02-01'")" "2500,3000,3500"
ok "due on the 10th"                        "$($P -c "select distinct due_date from fee_invoices where period_month='2027-02-01'")" "2027-02-10"
ok "description names the batch"            "$($P -c "select description from fee_invoices where student_id='$W2' and period_month='2027-02-01'")" "Weekend batch (Sat–Sun)"
su_ "update fee_invoices set status='cancelled' where student_id='$W3' and period_month='2027-02-01'" >/dev/null
ok "job runs once a month (cancelled stays cancelled)" "$(as $ADM "select academy_tick('2027-02-03')->>'invoices_created'")" "0"
ok "no reminder before the 5th"             "$($P -c "select count(*) from fee_reminders")" "0"
ok "5th: reminders for 2 unpaid"            "$(as $ADM "select academy_tick('2027-02-05')->>'reminders_added'")" "2"
ok "5th again: no duplicates"               "$(as $ADM "select academy_tick('2027-02-05')->>'reminders_added'")" "0"
ok "Ravi sees his reminder"                 "$(as $PB "select jsonb_array_length(parent_reminders())")" "1"
ok "Priya sees none (not her child)"        "$(as $PA "select jsonb_array_length(parent_reminders())")" "0"
as $PB "select parent_dismiss_reminders()" >/dev/null
ok "dismissed"                              "$(as $PB "select jsonb_array_length(parent_reminders())")" "0"
WI=$($P -c "select id from fee_invoices where student_id='$W2' and period_month='2027-02-01'")
as $PB "select parent_demo_pay_invoice('$WI','upi')" >/dev/null
ok "7th: only the still-unpaid one"         "$(as $ADM "select academy_tick('2027-02-07')->>'reminders_added'")" "1"
ok "10th (skipped 7th check): one more"     "$(as $ADM "select academy_tick('2027-02-12')->>'reminders_added'")" "1"
ok "turf coaching Mon–Fri 4:30–6:30, weekend 5–6" "$($P -c "select string_agg(weekday||':'||to_char(start_time,'HH24:MI')||'-'||to_char(end_time,'HH24:MI'), ' ' order by weekday) from coaching_windows where sport='football'")" "0:17:00-18:00 1:16:30-18:30 2:16:30-18:30 3:16:30-18:30 4:16:30-18:30 5:16:30-18:30 6:17:00-18:00"

echo "RESULT: $pass passed, $fail failed"
[ $fail -eq 0 ]
