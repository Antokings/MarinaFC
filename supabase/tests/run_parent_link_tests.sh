#!/usr/bin/env bash
# Parents link their own children from the portal (migration 032).
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_parent_link_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
su_() { $P -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
anon() { $P -c "set role anon; $1" 2>&1 | grep -v '^SET$'; }
as() { local u=$1; shift; $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$u',false); $*" 2>&1 | grep -v '^SET$' | grep -v '^[0-9a-f-]\{36\}$'; }
ADM=11111111-1111-1111-1111-111111111111; PA=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa; PB=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb; PC=cccccccc-cccc-cccc-cccc-cccccccccccc

echo "== reset"
for f in 032_parent_child_link; do psql -d $DB -X -q -f "$(dirname "$0")/../migrations/$f.sql" >/dev/null 2>&1; done
su_ "delete from parent_link_requests; delete from students where name in ('Arjun Kumar','Meera Rao','Dev Shah');
 delete from auth.users where id in ('$ADM','$PA','$PB','$PC'); delete from admin_users where user_id='$ADM'; delete from rate_limits where key like 'plink:%';
 insert into auth.users(id,email) values ('$ADM','owner@x.in'),('$PA','Anita@Mail.com'),('$PB','ravi@mail.com'),('$PC','nobody@mail.com');
 insert into admin_users(user_id,email,role) values ('$ADM','owner@x.in','owner');
 insert into students(name,dob,program_id) values ('Arjun Kumar','2016-04-02','foundation'),('Meera Rao','2014-09-10','foundation'),('Dev Shah','2014-09-10','foundation');
 insert into student_guardians(student_id,name,email,phone,relation) select id,'Kumar K','kumar@mail.com','+91 98400 11111','Father' from students where name='Arjun Kumar';
 insert into student_guardians(student_id,name,email,phone,relation) select id,'Rao R','rao@mail.com','9840022222','Mother' from students where name='Meera Rao';" >/dev/null

echo "== who may ask"
ok "anon can't ask"                          "$(anon "select parent_request_child_link('Arjun Kumar','2016-04-02','9840011111')")" "permission denied"

echo "== automatic link: name + birth date + a phone on record"
R=$(as $PA "select parent_request_child_link('  arjun KUMAR ','2016-04-02','098400 11111','Mother','Anita K')")
ok "linked at once"                          "$R" '"status": "linked"'
ok "…to the right child"                     "$R" '"child_name": "Arjun Kumar"'
ok "guardian row uses the login email"       "$($P -c "select g.email||'/'||g.relation from student_guardians g join students s on s.id=g.student_id where s.name='Arjun Kumar' and g.email='anita@mail.com'")" "anita@mail.com/Mother"
ok "parent_status now counts the child"      "$(as $PA "select parent_status()->>'children'")" "1"
ok "request recorded as auto-linked"         "$($P -c "select status||'/'||auto_linked from parent_link_requests where email='anita@mail.com'")" "linked/true"
ok "asking again does not duplicate"         "$(as $PA "select parent_request_child_link('Arjun Kumar','2016-04-02','9840011111')" >/dev/null; $P -c "select count(*) from student_guardians g join students s on s.id=g.student_id where s.name='Arjun Kumar'")" "2"
ok "other children are not visible to her"   "$(as $PA "select count(*) from student_guardians g join students s on s.id=g.student_id where s.name<>'Arjun Kumar'")" "0"

echo "== nothing links by guessing"
ok "wrong phone waits for the office"        "$(as $PB "select parent_request_child_link('Meera Rao','2014-09-10','9876543210')")" '"status": "pending"'
ok "wrong birth date waits"                  "$(as $PB "select parent_request_child_link('Meera Rao','2014-09-11','9840022222')")" '"status": "pending"'
ok "unknown child waits"                     "$(as $PB "select parent_request_child_link('Someone Else','2014-09-10','9840022222')")" '"status": "pending"'
ok "he is still not linked"                  "$(as $PB "select parent_status()->>'children'")" "0"
ok "same request is not queued twice"        "$(as $PB "select parent_request_child_link('Meera Rao','2014-09-10','9876543210')" >/dev/null; $P -c "select count(*) from parent_link_requests where email='ravi@mail.com' and child_name='Meera Rao' and child_dob='2014-09-10'")" "1"
ok "two kids with the same birth date: exact name decides" "$(as $PC "select parent_request_child_link('Dev Shah','2014-09-10','9840022222')")" '"status": "pending"'

echo "== input checks"
ok "bad phone refused"                       "$(as $PB "select parent_request_child_link('Meera Rao','2014-09-10','12345')")" "INVALID_PHONE"
ok "name too short refused"                  "$(as $PB "select parent_request_child_link('M','2014-09-10','9840022222')")" "INVALID_NAME"
ok "future birth date refused"               "$(as $PB "select parent_request_child_link('Meera Rao','2999-01-01','9840022222')")" "INVALID_DOB"
ok "missing birth date refused"              "$(as $PB "select parent_request_child_link('Meera Rao',null,'9840022222')")" "INVALID_DOB"
for i in 1 2 3 4 5 6 7; do as $PC "select parent_request_child_link('Try Number $i','2015-01-0$i','9840022222')" >/dev/null; done
ok "too many tries in an hour refused"       "$(as $PC "select parent_request_child_link('One More','2015-02-02','9840022222')")" "RATE_LIMITED"

echo "== requests are private; the office resolves them"
ok "a parent sees only her own requests"     "$(as $PB "select count(*) from parent_link_requests where email<>'ravi@mail.com'")" "0"
ok "anon sees none"                          "$(anon "select count(*) from parent_link_requests")" "permission denied"
ok "a parent can't write requests directly"  "$(as $PB "update parent_link_requests set status='linked' where email='ravi@mail.com' returning 'x'")" "permission denied"
ok "admin sees every request"                "$(as $ADM "select case when count(*) >= 6 then 'many' end from parent_link_requests")" "many"
RID=$($P -c "select id from parent_link_requests where email='ravi@mail.com' and child_name='Meera Rao' order by created_at limit 1")
SID=$($P -c "select id from students where name='Meera Rao'")
ok "a parent can't resolve"                  "$(as $PB "select admin_resolve_link_request('$RID','$SID')")" "FORBIDDEN"
ok "admin must choose a child"               "$(as $ADM "select admin_resolve_link_request('$RID',null)")" "CHOOSE_A_CHILD"
as $ADM "select admin_resolve_link_request('$RID','$SID')" >/dev/null
ok "approval links the parent"               "$(as $PB "select parent_status()->>'children'")" "1"
ok "request marked linked"                   "$($P -c "select status||'/'||auto_linked from parent_link_requests where id='$RID'")" "linked/false"
ok "can't be resolved twice"                 "$(as $ADM "select admin_resolve_link_request('$RID','$SID')")" "ALREADY_DONE"
RID2=$($P -c "select id from parent_link_requests where email='ravi@mail.com' and child_name='Someone Else'")
as $ADM "select admin_resolve_link_request('$RID2',null,true)" >/dev/null
ok "rejecting links nothing"                 "$($P -c "select status from parent_link_requests where id='$RID2'")" "rejected"

echo "== medical notes"
ok "linked parent updates the notes"         "$(as $PA "select parent_update_child_medical('$($P -c "select id from students where name='Arjun Kumar'")','Asthma: inhaler in the bag')"; $P -c "select medical from students where name='Arjun Kumar'")" "Asthma"
ok "an unlinked parent can't"                "$(as $PC "select parent_update_child_medical('$($P -c "select id from students where name='Arjun Kumar'")','x')")" "FORBIDDEN"
ok "over 500 letters refused"                "$(as $PA "select parent_update_child_medical('$($P -c "select id from students where name='Arjun Kumar'")', repeat('a',501))")" "TOO_LONG"

su_ "delete from parent_link_requests; delete from students where name in ('Arjun Kumar','Meera Rao','Dev Shah'); delete from auth.users where id in ('$ADM','$PA','$PB','$PC'); delete from admin_users where user_id='$ADM'; delete from rate_limits where key like 'plink:%';" >/dev/null
echo; echo "passed $pass, failed $fail"; [[ $fail -eq 0 ]]
