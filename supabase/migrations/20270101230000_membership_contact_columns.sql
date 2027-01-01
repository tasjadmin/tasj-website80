begin;
set local lock_timeout = '3s';
lock table public.members in access exclusive mode;
do $$
begin
  if exists (select from public.members where bio is not null or occupation is not null
    or profile_image_base64 is not null or social is distinct from '{}'::jsonb) then
    raise exception 'Member profile data present. Review before cleanup.';
  end if;
end $$;
alter table public.members
  drop column bio, drop column occupation, drop column social, drop column profile_image_base64,
  add column contact_first_name text, add column contact_last_name text,
  add column contact_phone text, add column contact_email text, add column contact_relationship text;

-- Keep the portal and older registration clients compatible with emergency_contact.
create function tasj_portal_private.sync_membership_contact()
returns trigger language plpgsql set search_path = '' as $$
declare
  c jsonb := new.emergency_contact;
  full_name text := nullif(trim(c->>'name'), '');
begin
  if (tg_op = 'INSERT' and c is null) or
     (tg_op = 'UPDATE' and c is not distinct from old.emergency_contact and
      row(new.contact_first_name,new.contact_last_name,new.contact_phone,new.contact_email,new.contact_relationship)
      is distinct from row(old.contact_first_name,old.contact_last_name,old.contact_phone,old.contact_email,old.contact_relationship)) then
    if num_nonnulls(new.contact_first_name,new.contact_last_name,new.contact_phone,new.contact_email,new.contact_relationship)>0 or tg_op='UPDATE' then
      new.emergency_contact := coalesce(c,'{}'::jsonb) || jsonb_build_object(
        'name', nullif(concat_ws(' ',new.contact_first_name,new.contact_last_name),''),
        'first_name',new.contact_first_name,'last_name',new.contact_last_name,
        'phone',new.contact_phone,'email',new.contact_email,'relationship',new.contact_relationship);
    end if;
  else
    if c ? 'first_name' or c ? 'last_name' then
      new.contact_first_name := c->>'first_name';
      new.contact_last_name := c->>'last_name';
    elsif tg_op='INSERT' or full_name is distinct from nullif(trim(old.emergency_contact->>'name'),'') or
          (new.contact_first_name is null and new.contact_last_name is null) then
      new.contact_first_name := split_part(full_name,' ',1);
      new.contact_last_name := nullif(trim(substr(full_name,length(new.contact_first_name)+1)),'');
    end if;
    new.contact_phone := c->>'phone';
    new.contact_email := c->>'email';
    new.contact_relationship := c->>'relationship';
  end if;
  return new;
end $$;
revoke all on function tasj_portal_private.sync_membership_contact() from public;
create trigger sync_membership_contact before insert or update of emergency_contact,
  contact_first_name, contact_last_name, contact_phone, contact_email, contact_relationship
  on public.members for each row execute function tasj_portal_private.sync_membership_contact();
update public.members set emergency_contact=emergency_contact where emergency_contact is not null;
commit;
