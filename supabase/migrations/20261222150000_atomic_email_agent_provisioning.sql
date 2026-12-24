-- GoTrue persists Admin app metadata after its initial INSERT. Reserve the exact Admin-supplied
-- user ID server-side before creating the identity, and assign its agent membership atomically.
create table public.agent_identity_reservations (
  user_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  email text not null check (email=lower(btrim(email)) and char_length(email) between 3 and 254),
  expires_at timestamptz not null default now()+interval '5 minutes',
  created_at timestamptz not null default now()
);
alter table public.agent_identity_reservations enable row level security;
revoke all on public.agent_identity_reservations from public,anon,authenticated;
grant all on public.agent_identity_reservations to service_role;

create or replace function private.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  profile_name text;
  profile_email text;
  account_id uuid;
  account_name text;
  reservation public.agent_identity_reservations%rowtype;
begin
  profile_email:=nullif(lower(btrim(new.email)),'');
  if profile_email is null then raise exception 'HashiNet logins require an email'; end if;
  profile_name:=coalesce(nullif(btrim(new.raw_user_meta_data->>'name'),''),nullif(split_part(profile_email,'@',1),''));
  if profile_name is null then raise exception 'HashiNet accounts require a name'; end if;
  select * into reservation from public.agent_identity_reservations where user_id=new.id for update;
  if reservation.user_id is not null then
    if reservation.email<>profile_email or reservation.expires_at<=now() or not exists(
      select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
        where m.account_id=reservation.account_id and m.user_id=reservation.created_by
          and m.role='owner' and m.status='active' and a.status='active'
    ) then raise exception 'Agent identity reservation is invalid or expired'; end if;
    insert into public.profiles(id,email,full_name) values(new.id,profile_email,profile_name);
    insert into public.account_memberships(account_id,user_id,role)
      values(reservation.account_id,new.id,'voucher_agent');
  else
    insert into public.profiles(id,email,full_name) values(new.id,profile_email,profile_name);
    account_name:=coalesce(nullif(btrim(new.raw_user_meta_data->>'account_name'),''),profile_name||'''s WiFi');
    insert into public.accounts(name) values(account_name) returning id into account_id;
    insert into public.account_memberships(account_id,user_id,role) values(account_id,new.id,'owner');
  end if;
  return new;
end;
$$;
revoke all on function private.create_profile_for_auth_user() from public,anon,authenticated;
drop function public.add_voucher_agent(uuid);
notify pgrst,'reload schema';
