-- 034: abbreviations stay in capitals in names (CRM, AIFF, AFC, FC, MFC): "test crm" -> "Test CRM", not "Test Crm".
--   Replaces the helper from 033 and tidies names already saved. Run after 033. Safe to run again.

create or replace function public._title_case(p text) returns text
language sql immutable as $$
  select nullif(string_agg(
           case when lower(w) in ('crm', 'aiff', 'afc', 'fc', 'mfc') then upper(w)
                when w = lower(w) then upper(left(w, 1)) || substr(w, 2)
                else w end, ' '), '')
    from regexp_split_to_table(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), ' ') as w
$$;

update public.students          set name = public._title_case(name) where name is distinct from public._title_case(name);
update public.student_guardians set name = public._title_case(name) where name is not null and name is distinct from public._title_case(name);
