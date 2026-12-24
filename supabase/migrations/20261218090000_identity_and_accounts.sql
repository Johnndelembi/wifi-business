-- Account owners sign up directly. Owners add phone-login voucher agents to one account.
-- Agent identity is created by a server workflow; row-level security scopes account data.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique check (email is null or email = lower(email)),
  phone text unique check (phone is null or phone ~ '^\+255[67][0-9]{8}$'),
  full_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_have_login check (email is not null or phone is not null)
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name varchar(160) not null check (length(btrim(name)) between 2 and 160),
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.account_memberships (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'voucher_agent')),
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, id)
);

create index account_memberships_account_status_idx
  on public.account_memberships (account_id, status, role);

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger accounts_set_updated_at
  before update on public.accounts
  for each row execute function private.set_updated_at();

create trigger account_memberships_set_updated_at
  before update on public.account_memberships
  for each row execute function private.set_updated_at();

create function private.is_account_member(target_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_memberships m
    where m.account_id = target_account_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create function private.is_account_owner(target_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_memberships m
    where m.account_id = target_account_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
      and m.status = 'active'
  );
$$;

create function private.owner_can_read_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_memberships owner_membership
    join public.account_memberships target_membership
      on target_membership.account_id = owner_membership.account_id
    where owner_membership.user_id = (select auth.uid())
      and owner_membership.role = 'owner'
      and owner_membership.status = 'active'
      and target_membership.user_id = target_user_id
      and target_membership.role = 'voucher_agent'
  );
$$;

revoke all on function private.is_account_member(uuid) from public, anon;
revoke all on function private.is_account_owner(uuid) from public, anon;
revoke all on function private.owner_can_read_profile(uuid) from public, anon;
grant execute on function private.is_account_member(uuid) to authenticated;
grant execute on function private.is_account_owner(uuid) to authenticated;
grant execute on function private.owner_can_read_profile(uuid) to authenticated;

create function private.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
  account_id uuid;
  account_name text;
begin
  profile_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(lower(coalesce(new.email, '')), '@', 1), ''),
    new.phone
  );

  if profile_name is null then
    raise exception 'HashiNet accounts require a name';
  end if;

  insert into public.profiles (id, email, phone, full_name)
  values (
    new.id,
    lower(new.email),
    new.phone,
    profile_name
  );

  -- Public owner sign-up uses email. Phone-only users are created by the owner-only agent flow.
  if new.email is not null then
    account_name := coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'account_name'), ''),
      profile_name || '''s WiFi'
    );

    insert into public.accounts (name)
    values (account_name)
    returning id into account_id;

    insert into public.account_memberships (account_id, user_id, role)
    values (account_id, new.id, 'owner');
  end if;

  return new;
end;
$$;

revoke all on function private.create_profile_for_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.create_profile_for_auth_user();

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.account_memberships enable row level security;

revoke all on public.profiles, public.accounts, public.account_memberships from anon, authenticated;
grant select on public.profiles, public.accounts, public.account_memberships to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

create policy "People can read their own profile and owners can read their agents"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select private.owner_can_read_profile(id)));

create policy "People can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Account members can read their account"
  on public.accounts for select to authenticated
  using ((select private.is_account_member(id)));

create policy "Account members can read their own membership and owners can read their team"
  on public.account_memberships for select to authenticated
  using (
    user_id = (select auth.uid()) or
    (select private.is_account_owner(account_id))
  );

create function public.add_voucher_agent(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_account_id uuid;
  agent_membership_id uuid;
begin
  select m.account_id into owner_account_id
  from public.account_memberships m
  where m.user_id = (select auth.uid())
    and m.role = 'owner'
    and m.status = 'active';

  if owner_account_id is null then
    raise exception 'Only an account owner can add voucher agents';
  end if;

  if target_user_id = (select auth.uid()) or not exists (
    select 1 from public.profiles p where p.id = target_user_id and p.phone is not null
  ) then
    raise exception 'The voucher agent account is invalid';
  end if;

  insert into public.account_memberships (account_id, user_id, role)
  values (owner_account_id, target_user_id, 'voucher_agent')
  returning id into agent_membership_id;

  return agent_membership_id;
end;
$$;

revoke all on function public.add_voucher_agent(uuid) from public, anon;
grant execute on function public.add_voucher_agent(uuid) to authenticated;

create function public.list_voucher_agents()
returns table (
  membership_id uuid,
  user_id uuid,
  full_name text,
  phone text,
  status text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_account_id uuid;
begin
  select m.account_id into owner_account_id
  from public.account_memberships m
  where m.user_id = (select auth.uid())
    and m.role = 'owner'
    and m.status = 'active';

  if owner_account_id is null then
    raise exception 'Only an account owner can view voucher agents';
  end if;

  return query
  select m.id, m.user_id, p.full_name, p.phone, m.status, m.created_at
  from public.account_memberships m
  join public.profiles p on p.id = m.user_id
  where m.account_id = owner_account_id
    and m.role = 'voucher_agent'
  order by m.created_at desc;
end;
$$;

revoke all on function public.list_voucher_agents() from public, anon;
grant execute on function public.list_voucher_agents() to authenticated;

create function public.remove_voucher_agent(target_membership_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_account_id uuid;
  removed_count integer;
begin
  select m.account_id into owner_account_id
  from public.account_memberships m
  where m.user_id = (select auth.uid())
    and m.role = 'owner'
    and m.status = 'active';

  if owner_account_id is null then
    raise exception 'Only an account owner can remove voucher agents';
  end if;

  update public.account_memberships
  set status = 'removed'
  where id = target_membership_id
    and account_id = owner_account_id
    and role = 'voucher_agent'
    and status = 'active';

  get diagnostics removed_count = row_count;
  if removed_count = 0 then
    raise exception 'The voucher agent is not active in this account';
  end if;

  return true;
end;
$$;

revoke all on function public.remove_voucher_agent(uuid) from public, anon;
grant execute on function public.remove_voucher_agent(uuid) to authenticated;
