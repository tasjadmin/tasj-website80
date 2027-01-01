begin;
set local lock_timeout='3s';
alter table public.members alter column emergency_contact drop default;
-- Allow registration clients to write the split contact fields during the rollout.
do $$
declare
  def text := pg_get_functiondef('tasj_portal_private.bind_checkout()'::regprocedure);
begin
  if def not like '%''emergency_contact''%' then raise exception 'Unexpected checkout definition'; end if;
  execute replace(def,'''emergency_contact''','''emergency_contact'',''contact_first_name'',''contact_last_name'',''contact_phone'',''contact_email'',''contact_relationship''');
end $$;

create or replace function tasj_portal_private.member_email_exists(query_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from public.members m
    where nullif(lower(trim(query_email)), '') in (lower(trim(m.email)), lower(trim(m.contact_email))));
$$;

create or replace function tasj_portal_private.my_member_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  with identity_email as (
    select lower(trim(u.email)) as email from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
      and not coalesce(u.is_anonymous,false) and trim(u.email) <> ''
  ), candidates as (
    select m.*,
      coalesce(lower(trim(m.email))=i.email,false) as is_primary
    from public.members m join identity_email i
      on i.email in (lower(trim(m.email)),lower(trim(m.contact_email)))
  ), matches as (
    select c.*, count(*) over () as match_count from candidates c
    where c.is_primary or not exists(select from candidates where is_primary)
  )
  select jsonb_build_object(
    'first_name',m.first_name,'last_name',m.last_name,'email',m.email,'phone',m.phone,
    'address',m.address,'city',m.city,'state',m.state,'zip_code',m.zip_code,
    'contact_first_name',m.contact_first_name,'contact_last_name',m.contact_last_name,
    'contact_email',m.contact_email,'contact_phone',m.contact_phone,'contact_relationship',m.contact_relationship,
    'membership_type',m.membership_type,'status',m.status,
    'events',coalesce((
      select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'event_date',e.event_date,
        'event_time',e.event_time,'location_name',e.location_name)
        order by e.event_date desc,e.event_time desc,e.id)
      from public.events e where exists(
        select from public.event_registrations r where r.event_id=e.id
          and lower(trim(r.email))=lower(trim(m.email)) and r.attended is true)
    ),'[]'::jsonb)
  ) from matches m where m.match_count=1;
$$;
commit;
