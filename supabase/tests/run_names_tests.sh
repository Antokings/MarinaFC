#!/usr/bin/env bash
# Student and guardian names start with a capital letter (migration 033).
#   PGHOST=... PGPORT=... PGUSER=postgres DB=mfc bash supabase/tests/run_names_tests.sh
set -u
DB=${DB:-mfc}
P="psql -d $DB -X -q -t -A"
pass=0; fail=0
ok()  { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ✓ $1"; else fail=$((fail+1)); echo "  ✗ $1"; echo "      expected: $3"; echo "      got:      $2"; fi; }
q() { $P -c "$1" 2>&1; }

echo "== reset"
psql -d $DB -X -q -f "$(dirname "$0")/../migrations/033_name_capitals.sql" >/dev/null 2>&1
q "delete from students where name ilike any (array['%cap test%'])" >/dev/null

echo "== the helper"
ok "lower case words get a capital"       "$(q "select _title_case('test player')")" "Test Player"
ok "extra spaces tidied"                  "$(q "select _title_case('  arjun   kumar ')")" "Arjun Kumar"
ok "mixed case is left alone"             "$(q "select _title_case('mcDonald AIFF u-9')")" "mcDonald AIFF U-9"
ok "empty becomes null"                   "$(q "select coalesce(_title_case('   '), 'NULL')")" "NULL"

echo "== saved names"
q "insert into students(name, program_id) values ('cap test one','foundation'), ('CAP TEST Two','foundation')" >/dev/null
ok "new student saved with capitals"      "$(q "select name from students where name ilike 'cap test one'")" "Cap Test One"
ok "an already-capitalised name stays"    "$(q "select name from students where name ilike 'cap test two'")" "CAP TEST Two"
q "update students set name = 'cap test three' where name = 'Cap Test One'" >/dev/null
ok "renaming also gets capitals"          "$(q "select name from students where name ilike 'cap test three'")" "Cap Test Three"
q "insert into student_guardians(student_id,name,email) select id,'ravi kumar','ravi.cap@x.in' from students where name='Cap Test Three'" >/dev/null
ok "parent name gets capitals"            "$(q "select name from student_guardians where email='ravi.cap@x.in'")" "Ravi Kumar"
q "insert into student_guardians(student_id,email) select id,'noname.cap@x.in' from students where name='Cap Test Three'" >/dev/null
ok "a parent without a name is fine"      "$(q "select coalesce(name,'NULL') from student_guardians where email='noname.cap@x.in'")" "NULL"

q "delete from students where name ilike '%cap test%'" >/dev/null
echo; echo "passed $pass, failed $fail"; [[ $fail -eq 0 ]]
