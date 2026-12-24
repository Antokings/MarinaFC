-- 033: names start with a capital letter (24 Dec 2026)
--   Students and their parents/guardians are saved as "Test Player", not "test player", so every list, invoice, report
--   and download shows them properly. Only a word typed entirely in lower case is changed ("McDonald" and "AIFF" stay).
--   Existing records are tidied once. Run after 032. Safe to run again.

create or replace function public._title_case(p text) returns text
language sql immutable as $$
  select nullif(string_agg(case when w = lower(w) then upper(left(w, 1)) || substr(w, 2) else w end, ' '), '')
    from regexp_split_to_table(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), ' ') as w
$$;

create or replace function public._name_capitals() returns trigger language plpgsql as $$
begin
  new.name := public._title_case(new.name);
  return new;
end $$;

drop trigger if exists trg_students_name_capitals on public.students;
create trigger trg_students_name_capitals before insert or update of name on public.students
  for each row execute function public._name_capitals();
drop trigger if exists trg_guardians_name_capitals on public.student_guardians;
create trigger trg_guardians_name_capitals before insert or update of name on public.student_guardians
  for each row execute function public._name_capitals();

-- tidy what is already saved (only rows that change are touched)
update public.students         set name = public._title_case(name) where name is distinct from public._title_case(name);
update public.student_guardians set name = public._title_case(name) where name is not null and name is distinct from public._title_case(name);
