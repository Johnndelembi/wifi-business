-- Owners and agents both sign in using email/password. Only trusted Admin app metadata
-- identifies an owner-created agent; public user metadata cannot select account roles.
create or replace function private.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  profile_name text;
  profile_email text;
  account_id uuid;
  account_name text;
begin
  profile_email := nullif(lower(btrim(new.email)), '');
  if profile_email is null then raise exception 'HashiNet logins require an email'; end if;
  profile_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(profile_email, '@', 1), ''));
  if profile_name is null then raise exception 'HashiNet accounts require a name'; end if;
  insert into public.profiles(id,email,full_name) values(new.id,profile_email,profile_name);
  if coalesce(new.raw_app_meta_data ->> 'hashinet_role','') <> 'voucher_agent' then
    account_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'account_name'), ''),
      profile_name || '''s WiFi');
    insert into public.accounts(name) values(account_name) returning id into account_id;
    insert into public.account_memberships(account_id,user_id,role) values(account_id,new.id,'owner');
  end if;
  return new;
end;
$$;
revoke all on function private.create_profile_for_auth_user() from public,anon,authenticated;

create or replace function public.add_voucher_agent(target_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare owner_account uuid; membership_id uuid;
begin
  select m.account_id into owner_account from public.account_memberships m
    where m.user_id=(select auth.uid()) and (select private.is_account_owner(m.account_id));
  if owner_account is null then raise exception 'Only an active owner can add voucher agents'; end if;
  if target_user_id=(select auth.uid()) or not exists(
    select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=target_user_id and p.email is not null
      and u.raw_app_meta_data->>'hashinet_role'='voucher_agent'
  ) then raise exception 'The voucher agent login is invalid'; end if;
  insert into public.account_memberships(account_id,user_id,role)
    values(owner_account,target_user_id,'voucher_agent') returning id into membership_id;
  return membership_id;
end;
$$;
revoke all on function public.add_voucher_agent(uuid) from public,anon;
grant execute on function public.add_voucher_agent(uuid) to authenticated;

drop function public.list_voucher_agents();
create function public.list_voucher_agents()
returns table(membership_id uuid,user_id uuid,full_name text,email text,status text,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare owner_account uuid;
begin
  select m.account_id into owner_account from public.account_memberships m
    where m.user_id=(select auth.uid()) and (select private.is_account_owner(m.account_id));
  if owner_account is null then raise exception 'Only an active owner can view voucher agents'; end if;
  return query select m.id,m.user_id,p.full_name,p.email,m.status,m.created_at
    from public.account_memberships m join public.profiles p on p.id=m.user_id
    where m.account_id=owner_account and m.role='voucher_agent' order by m.created_at desc;
end;
$$;
revoke all on function public.list_voucher_agents() from public,anon;
grant execute on function public.list_voucher_agents() to authenticated;
drop function public.remove_voucher_agent(uuid);
notify pgrst,'reload schema';
