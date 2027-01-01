begin;
set local lock_timeout='3s';
lock table public.members in access exclusive mode;
do $$
declare
  checkout text := pg_get_functiondef('tasj_portal_private.bind_checkout()'::regprocedure);
begin
  if exists(select from public.members where (family_members is not null and family_members <> '[]'::jsonb)
    or payment_id is not null or subscription_id is not null or payment_screenshot_url is not null) then
    raise exception 'Member data changed. Review before dropping columns.';
  end if;
  -- Retain the existing checkout protections and remove just the obsolete member exceptions.
  checkout := replace(replace(checkout,'''family_members'',',''),'''payment_screenshot_url'',','');
  if checkout ~ 'family_members|payment_screenshot_url' then raise exception 'Review checkout trigger'; end if;
  execute checkout;
end $$;
create or replace function tasj_portal_private.pricing_eligibility(query_email text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('isMember',true,'membershipType',m.membership_type,
      'memberInfo',jsonb_build_object('first_name','TASJ','last_name','member'))
    from public.members m
    where nullif(trim(query_email),'') is not null
      and (m.payment_status='paid' or (m.status='approved' and m.payment_status is null))
      and lower(trim(m.email))=lower(trim(query_email))
    limit 1
  ),'{"isMember":false,"memberInfo":null}'::jsonb)
$$;
alter table public.members drop column family_members, drop column payment_id,
  drop column subscription_id, drop column payment_screenshot_url;
commit;
