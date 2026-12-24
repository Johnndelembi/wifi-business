-- Supabase Auth stores phone logins without a leading plus and may store an empty email.
-- Application profiles use E.164; phone-only agents must never bootstrap owner accounts.
create or replace function private.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  profile_name text;
  profile_email text;
  profile_phone text;
  account_id uuid;
  account_name text;
begin
  profile_email := nullif(lower(btrim(new.email)), '');
  profile_phone := nullif(btrim(new.phone), '');
  if profile_phone is not null then
    profile_phone := '+' || ltrim(profile_phone, '+');
  end if;
  profile_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(profile_email, ''), '@', 1), ''),
    profile_phone
  );
  if profile_name is null then raise exception 'HashiNet accounts require a name'; end if;
  insert into public.profiles(id,email,phone,full_name)
    values(new.id,profile_email,profile_phone,profile_name);
  if profile_email is not null then
    account_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'account_name'), ''),
      profile_name || '''s WiFi');
    insert into public.accounts(name) values(account_name) returning id into account_id;
    insert into public.account_memberships(account_id,user_id,role) values(account_id,new.id,'owner');
  end if;
  return new;
end;
$$;
revoke all on function private.create_profile_for_auth_user() from public,anon,authenticated;
notify pgrst,'reload schema';
