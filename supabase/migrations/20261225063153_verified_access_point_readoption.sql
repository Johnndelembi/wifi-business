-- A reset/re-informed AP retains its historical ownership and guest/session mapping.
-- Discovery alone cannot turn that history into permission to send another adoption command.
alter table public.access_points add column readoption_requested_at timestamptz;
grant select(readoption_requested_at) on public.access_points to authenticated;

create table private.access_point_readoption_attempts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  access_point_id uuid not null references public.access_points(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  controller_site_id text not null,
  controller_mac text not null,
  requested_at timestamptz not null,
  previous_adoption_started_at timestamptz,
  previous_adoption_confirmed_at timestamptz not null,
  started_at timestamptz,
  confirmed_at timestamptz,
  superseded_at timestamptz,
  unique(access_point_id,requested_at)
);
alter table private.access_point_readoption_attempts enable row level security;
revoke all on private.access_point_readoption_attempts from public,anon,authenticated,service_role;

-- The route first verifies the exact retained MAC is Pending in the account's site.
-- This RPC repeats ownership/binding checks under the same account -> AP lock order as workers.
create function public.prepare_access_point_readoption(
  target_access_point_id uuid,target_account_id uuid,target_user_id uuid,
  target_controller_site_id text,target_controller_mac text,
  target_username_ciphertext text,target_password_ciphertext text,target_inform_confirmed boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype; requested timestamptz;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  if not exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
    where m.account_id=target_account_id and m.user_id=target_user_id and m.role='owner'
      and m.status='active' and a.status='active') then raise exception 'Only the account owner can reconnect APs';end if;
  if target_inform_confirmed is distinct from true or target_username_ciphertext is null
    or target_password_ciphertext is null or octet_length(target_username_ciphertext) not between 1 and 4096
    or octet_length(target_password_ciphertext) not between 1 and 4096 then
    raise exception 'Confirm the Inform address and provide the current encrypted AP admin login';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id and account_id=target_account_id for update;
  if ap.id is null or ap.removed_at is not null or ap.adoption_confirmed_at is null
    or ap.controller_mac is null or ap.controller_site_id is null
    or ap.controller_mac is distinct from target_controller_mac
    or ap.controller_site_id is distinct from target_controller_site_id
    or (ap.registered_mac is not null and ap.registered_mac<>ap.controller_mac)
    or not exists(select 1 from public.account_network_sites s where s.account_id=ap.account_id
      and s.controller_site_id=ap.controller_site_id) then
    raise exception 'The previously confirmed AP and account site must match';end if;
  if exists(select 1 from public.network_operations n where n.account_id=ap.account_id
      and n.kind<>'refresh_clients' and n.status='running' and n.lease_until>now())
    or (ap.readoption_requested_at is not null and ap.adoption_started_at is not null
      and exists(select 1 from public.network_operations n where n.access_point_id=ap.id
        and n.kind='onboard' and n.status in ('queued','waiting')))
    or exists(select 1 from private.guest_controller_leases l join public.guest_device_sessions s on s.id=l.session_id
      where s.account_id=ap.account_id and s.omada_site_id=ap.controller_site_id
        and s.access_point_reference=ap.controller_mac and l.expires_at>now()) then return false;end if;
  update public.network_operations set status='failed',message='Superseded by owner-confirmed AP reconnect.',
    lease_until=null,updated_at=now() where access_point_id=ap.id and kind<>'refresh_clients'
      and (status in ('queued','waiting') or (status='running' and coalesce(lease_until,now())<=now()));
  update private.access_point_readoption_attempts set superseded_at=now()
    where access_point_id=ap.id and confirmed_at is null and superseded_at is null;
  requested:=clock_timestamp();
  insert into private.access_point_readoption_attempts(account_id,access_point_id,requested_by,
    controller_site_id,controller_mac,requested_at,previous_adoption_started_at,previous_adoption_confirmed_at)
    values(ap.account_id,ap.id,target_user_id,ap.controller_site_id,ap.controller_mac,requested,
      ap.adoption_started_at,ap.adoption_confirmed_at);
  update public.access_points set readoption_requested_at=requested,adoption_started_at=null,
    adoption_username_ciphertext=target_username_ciphertext,adoption_password_ciphertext=target_password_ciphertext,
    inform_confirmed_at=now(),portal_applied_at=null,portal_applied_url=null,provisioning_error=null,
    status='registered',setup_state='searching',updated_at=now() where id=ap.id;
  return true;
end;$$;
revoke all on function public.prepare_access_point_readoption(uuid,uuid,uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.prepare_access_point_readoption(uuid,uuid,uuid,text,text,text,text,boolean) to service_role;

-- Journal the command before sending it; a previous successful receipt cannot complete a fresh request.
create function public.advance_access_point_readoption(
  target_access_point_id uuid,target_account_id uuid,target_requested_at timestamptz,
  target_operation_id uuid,target_lease_id uuid,target_step text
) returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype; op public.network_operations%rowtype; changed_at timestamptz;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  if target_step is null or target_step not in ('started','confirmed') then raise exception 'Invalid adoption step';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id and account_id=target_account_id for update;
  select * into op from public.network_operations where id=target_operation_id and account_id=target_account_id for update;
  if ap.id is null or ap.removed_at is not null or ap.readoption_requested_at is distinct from target_requested_at
    or target_requested_at is null or op.id is null or op.access_point_id<>ap.id or op.kind<>'onboard'
    or op.status<>'running' or op.lease_id is distinct from target_lease_id or coalesce(op.lease_until<=now(),true)
    or not exists(select 1 from private.access_point_readoption_attempts a where a.access_point_id=ap.id
      and a.requested_at=target_requested_at and a.controller_site_id=ap.controller_site_id
      and a.controller_mac=ap.controller_mac and a.confirmed_at is null and a.superseded_at is null)
    then return false;end if;
  changed_at:=clock_timestamp();
  if target_step='started' then
    if ap.adoption_started_at is not null or ap.adoption_username_ciphertext is null or ap.adoption_password_ciphertext is null then return false;end if;
    if exists(select 1 from private.guest_controller_leases l join public.guest_device_sessions s on s.id=l.session_id
      where s.account_id=ap.account_id and s.omada_site_id=ap.controller_site_id
        and s.access_point_reference=ap.controller_mac and l.expires_at>now()) then return false;end if;
    update private.access_point_readoption_attempts set started_at=changed_at
      where access_point_id=ap.id and requested_at=target_requested_at;
    update public.access_points set adoption_started_at=changed_at,setup_state='adopting',provisioning_error=null,
      updated_at=now() where id=ap.id;
  else
    if ap.adoption_started_at is null then return false;end if;
    update private.access_point_readoption_attempts set confirmed_at=changed_at
      where access_point_id=ap.id and requested_at=target_requested_at and started_at=ap.adoption_started_at;
    if not found then return false;end if;
    update public.access_points set readoption_requested_at=null,adoption_username_ciphertext=null,
      adoption_password_ciphertext=null,updated_at=now() where id=ap.id;
  end if;
  return true;
end;$$;
revoke all on function public.advance_access_point_readoption(uuid,uuid,timestamptz,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.advance_access_point_readoption(uuid,uuid,timestamptz,uuid,uuid,text) to service_role;

-- New grants wait for re-adoption, while old entitlements still retain their cutoff mapping.
create or replace function private.lock_session_access_point(target_session_id uuid,target_require_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype; ap public.access_points%rowtype;
begin
  select * into session from public.guest_device_sessions where id=target_session_id;
  if session.id is null then return false;end if;
  perform pg_advisory_xact_lock(hashtextextended(session.account_id::text,1));
  select * into ap from public.access_points where account_id=session.account_id
    and controller_site_id=session.omada_site_id and controller_mac=session.access_point_reference
    and ssid_name=session.omada_ssid_name for update;
  return ap.id is not null and (not target_require_active or (ap.removed_at is null and ap.readoption_requested_at is null));
end;$$;

-- Keep the existing removal policy, including the new in-flight re-adoption marker.
alter function public.remove_access_point(uuid) rename to remove_access_point_before_readoption;
alter function public.remove_access_point_before_readoption(uuid) set schema private;
revoke all on function private.remove_access_point_before_readoption(uuid) from public,anon,authenticated,service_role;
create function public.remove_access_point(target_access_point_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  select * into ap from public.access_points where id=target_access_point_id;
  if ap.id is null or not (select private.is_account_owner(ap.account_id)) then raise exception 'Only the account owner can remove this access point';end if;
  perform pg_advisory_xact_lock(hashtextextended(ap.account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id for update;
  if ap.removed_at is null and ap.readoption_requested_at is not null and ap.adoption_started_at is not null
    and (ap.setup_state='adopting' or exists(select 1 from public.network_operations n where n.access_point_id=ap.id
      and n.kind='onboard' and n.status in ('queued','waiting'))) then
    raise exception 'An access-point operation is in progress. Wait for it to finish, then retry.';end if;
  perform private.remove_access_point_before_readoption(target_access_point_id);
  update private.access_point_readoption_attempts set superseded_at=now()
    where access_point_id=ap.id and confirmed_at is null and superseded_at is null;
  update public.access_points set readoption_requested_at=null where id=ap.id;
  return true;
end;$$;
revoke all on function public.remove_access_point(uuid) from public,anon;
grant execute on function public.remove_access_point(uuid) to authenticated;

notify pgrst,'reload schema';
