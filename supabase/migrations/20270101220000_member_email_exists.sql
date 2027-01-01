begin;
create or replace function tasj_portal_private.member_email_exists(query_email text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where lower(trim(m.email)) = nullif(lower(trim(query_email)), '')
  );
$$;
create or replace function public.member_email_exists(query_email text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select tasj_portal_private.member_email_exists(query_email) $$;
revoke all on function tasj_portal_private.member_email_exists(text), public.member_email_exists(text) from public;
grant execute on function tasj_portal_private.member_email_exists(text), public.member_email_exists(text) to anon, authenticated;
commit;
