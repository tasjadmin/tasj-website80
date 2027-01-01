begin;
set local lock_timeout='3s';
lock table public.members in access exclusive mode;
do $$
declare
  def text := pg_get_functiondef('tasj_portal_private.bind_checkout()'::regprocedure);
begin
  if exists(select from public.members where
    nullif(trim(emergency_contact->>'name'),'') is distinct from nullif(trim(concat_ws(' ',contact_first_name,contact_last_name)),'')
    or emergency_contact->>'email' is distinct from contact_email
    or emergency_contact->>'phone' is distinct from contact_phone
    or emergency_contact->>'relationship' is distinct from contact_relationship
    or emergency_contact - array['name','first_name','last_name','email','phone','relationship'] <> '{}'::jsonb)
  then raise exception 'Contact data mismatch'; end if;
  if def not like '%''contact_email''%' then raise exception 'Update checkout first'; end if;
  execute replace(def,'''emergency_contact'',','');
end $$;
drop trigger sync_membership_contact on public.members;
drop function tasj_portal_private.sync_membership_contact();
alter table public.members drop column emergency_contact;
commit;
