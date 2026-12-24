alter table public.device_access_authorizations
  add column revocation_requested_at timestamptz,
  add column revocation_reason text check (revocation_reason in ('expired','owner')),
  add column revocation_attempted_at timestamptz,
  add column controller_revoked_at timestamptz,
  add column revocation_error text;

create table private.guest_controller_leases (
  account_id uuid not null references public.accounts(id) on delete cascade,
  site_id text not null,
  client_mac text not null,
  lease_id uuid not null,
  session_id uuid not null references public.guest_device_sessions(id) on delete cascade,
  kind text not null check (kind in ('authorize','revoke')),
  expires_at timestamptz not null,
  primary key(account_id,site_id,client_mac)
);
revoke all on private.guest_controller_leases from public,anon,authenticated,service_role;

create function public.claim_guest_controller_operation(target_device_session_id uuid,target_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype; grant_row public.device_access_authorizations%rowtype;
  token uuid:=gen_random_uuid(); acquired uuid;
begin
 if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
 if target_kind not in ('authorize','revoke') then raise exception 'Invalid controller operation';end if;
 select * into session from public.guest_device_sessions where id=target_device_session_id;
 select * into grant_row from public.device_access_authorizations where device_session_id=target_device_session_id;
 if session.id is null or grant_row.id is null or session.device_reference is null or session.omada_site_id is null then return null;end if;
 if target_kind='authorize' and (grant_row.status<>'pending_controller' or grant_row.revocation_requested_at is not null
   or grant_row.access_expires_at<=now()) then return null;end if;
 if target_kind='revoke' and (grant_row.controller_revoked_at is not null or
   (grant_row.revocation_requested_at is null and
     (grant_row.access_expires_at is null or grant_row.access_expires_at>now() or grant_row.controller_attempted_at is null))) then return null;end if;
 insert into private.guest_controller_leases(account_id,site_id,client_mac,lease_id,session_id,kind,expires_at)
 values(session.account_id,session.omada_site_id,session.device_reference,token,session.id,target_kind,now()+interval '2 minutes')
 on conflict(account_id,site_id,client_mac) do update set lease_id=excluded.lease_id,session_id=excluded.session_id,
   kind=excluded.kind,expires_at=excluded.expires_at where private.guest_controller_leases.expires_at<=now()
 returning lease_id into acquired;
 if acquired is null then return null;end if;
 if target_kind='revoke' then
   if exists(select 1 from public.guest_device_sessions s join public.device_access_authorizations a on a.device_session_id=s.id
     where s.account_id=session.account_id and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
     and a.revocation_requested_at is null and a.access_expires_at>now() and a.status in ('online','pending_controller')) then
     update public.device_access_authorizations set revocation_attempted_at=now() where id=grant_row.id;
     delete from private.guest_controller_leases where lease_id=token;return null;
   end if;
   update public.device_access_authorizations set revocation_attempted_at=now(),revocation_error=null,
     revocation_requested_at=coalesce(revocation_requested_at,now()),revocation_reason=coalesce(revocation_reason,'expired')
     where id=grant_row.id;
 end if;
 return token;
end;$$;

create function public.release_guest_controller_operation(target_device_session_id uuid,target_lease_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
 delete from private.guest_controller_leases where session_id=target_device_session_id and lease_id=target_lease_id;
 return found;
end;$$;

create function public.confirm_guest_revocation(target_device_session_id uuid,target_lease_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype;
begin
 if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
 select * into session from public.guest_device_sessions where id=target_device_session_id;
 if not exists(select 1 from private.guest_controller_leases where lease_id=target_lease_id and session_id=session.id
   and kind='revoke' and expires_at>now()) then return false;end if;
 if exists(select 1 from public.guest_device_sessions s join public.device_access_authorizations a on a.device_session_id=s.id
   where s.account_id=session.account_id and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
   and a.revocation_requested_at is null and a.access_expires_at>now() and a.status in ('online','pending_controller')) then return false;end if;
 with ended as (
   update public.device_access_authorizations a set controller_revoked_at=coalesce(a.controller_revoked_at,now()),
     revocation_error=null,revocation_reason=coalesce(a.revocation_reason,'expired')
   from public.guest_device_sessions s where a.device_session_id=s.id and s.account_id=session.account_id
     and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
     and (a.revocation_requested_at is not null or a.access_expires_at<=now())
   returning a.device_session_id
 ) update public.guest_device_sessions s set state='expired',controller_online=false,controller_rssi_dbm=null,
   controller_seen_at=now() from ended e where e.device_session_id=s.id;
 return found;
end;$$;

create function public.request_guest_revocation(target_device_session_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype;
begin
 select * into session from public.guest_device_sessions where id=target_device_session_id;
 if session.id is null or not (select private.is_account_owner(session.account_id)) then raise exception 'Only the account owner can stop this device';end if;
 if exists(select 1 from public.guest_device_sessions s join public.device_access_authorizations a on a.device_session_id=s.id
   where s.account_id=session.account_id and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
     and s.created_at>session.created_at and a.access_expires_at>now() and a.revocation_requested_at is null
     and a.status in ('online','pending_controller')) then raise exception 'Select the latest active session';end if;
 update public.device_access_authorizations a set revocation_requested_at=coalesce(a.revocation_requested_at,now()),
   revocation_reason='owner',revocation_error=null from public.guest_device_sessions s
   where a.device_session_id=s.id and s.account_id=session.account_id and s.omada_site_id=session.omada_site_id
     and s.device_reference=session.device_reference and s.created_at<=session.created_at and a.controller_revoked_at is null;
 return found;
end;$$;

revoke all on function public.claim_guest_controller_operation(uuid,text),public.release_guest_controller_operation(uuid,uuid),
 public.confirm_guest_revocation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_guest_controller_operation(uuid,text),public.release_guest_controller_operation(uuid,uuid),
 public.confirm_guest_revocation(uuid,uuid) to service_role;
revoke all on function public.request_guest_revocation(uuid) from public,anon;
grant execute on function public.request_guest_revocation(uuid) to authenticated;


create or replace function public.claim_device_access_attempt(target_authorization_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  grant_row public.device_access_authorizations%rowtype;
  minutes integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Controller access attempts require server credentials';
  end if;
  select * into grant_row from public.device_access_authorizations
    where id = target_authorization_id for update;
  if grant_row.id is null or grant_row.status <> 'pending_controller' or grant_row.revocation_requested_at is not null
    or grant_row.controller_attempted_at > now() - interval '30 seconds' then return false; end if;
  if grant_row.voucher_id is not null then
    select v.duration_minutes_snapshot into minutes from public.vouchers v
      where v.id = grant_row.voucher_id and v.account_id = grant_row.account_id and v.status = 'redeeming';
  else
    select p.duration_minutes_snapshot into minutes from public.payments p
      join public.nurupay_webhook_events e on e.event_id = grant_row.payment_webhook_event_id
      where p.id = grant_row.payment_id and p.account_id = grant_row.account_id
        and p.status = 'succeeded' and e.event_type = 'collection.succeeded';
  end if;
  if minutes is null then return false; end if;
  if grant_row.access_expires_at <= now() then return false; end if;
  update public.device_access_authorizations
    set controller_attempted_at = now(),
      access_expires_at = coalesce(access_expires_at, now() + make_interval(mins => minutes))
    where id = target_authorization_id;
  update public.guest_device_sessions s set access_expires_at=a.access_expires_at,
    expires_at=greatest(s.expires_at,a.access_expires_at)
    from public.device_access_authorizations a where a.id=target_authorization_id and s.id=a.device_session_id;
  return true;
end;
$$;

create or replace function public.confirm_device_access(target_authorization_id uuid, target_controller_reference text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare grant_row public.device_access_authorizations%rowtype;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Controller confirmation requires server credentials';
  end if;
  if nullif(btrim(target_controller_reference), '') is null then
    raise exception 'Controller confirmation is required';
  end if;
  select * into grant_row from public.device_access_authorizations
    where id = target_authorization_id for update;
  if grant_row.id is null then raise exception 'Access authorization was not found'; end if;
  if grant_row.revocation_requested_at is not null then raise exception 'Access revocation has been requested'; end if;
  if grant_row.status = 'online' then return true; end if;
  if grant_row.status <> 'pending_controller' or grant_row.access_expires_at is null
    or grant_row.access_expires_at <= now() then raise exception 'Access authorization is not ready'; end if;
  if grant_row.voucher_id is not null then
    update public.vouchers set status = 'used', used_at = coalesce(used_at, now())
      where id = grant_row.voucher_id and account_id = grant_row.account_id
        and device_session_id = grant_row.device_session_id and status = 'redeeming';
    if not found then raise exception 'An unused reserved voucher is required'; end if;
  elsif not exists (select 1 from public.payments p
    join public.nurupay_webhook_events e on e.event_id = grant_row.payment_webhook_event_id
    where p.id = grant_row.payment_id and p.account_id = grant_row.account_id
      and p.status = 'succeeded' and e.event_type = 'collection.succeeded') then
    raise exception 'Verified successful payment is required';
  end if;
  update public.device_access_authorizations
    set status = 'online', controller_reference = target_controller_reference, controller_confirmed_at = now()
    where id = grant_row.id;
  update public.guest_device_sessions
    set state = 'online', controller_confirmed_at = now(), controller_online = true, controller_seen_at = now(), access_expires_at = grant_row.access_expires_at,
      expires_at = greatest(expires_at, grant_row.access_expires_at)
    where id = grant_row.device_session_id and account_id = grant_row.account_id;
  return true;
end;
$$;

create or replace view public.account_device_sessions with (security_invoker = true) as
select s.id, s.account_id, s.device_reference, s.access_point_reference, s.omada_site_id,
  s.omada_ssid_name, s.access_method, s.created_at, s.controller_confirmed_at, s.access_expires_at,
  case when a.controller_revoked_at is not null and a.revocation_reason='owner' then 'unauthenticated'
    when a.revocation_requested_at is not null and a.controller_revoked_at is null and a.revocation_reason='owner' then 'revocation_pending'
    when s.access_expires_at <= now() then 'expired' else s.state end as state,
  coalesce(v.package_name_snapshot, p.package_name_snapshot) as package_name,
  coalesce(v.duration_minutes_snapshot, p.duration_minutes_snapshot) as duration_minutes,
  ap.name as access_point_name,
  case when s.state = 'online' and s.access_expires_at > now() and s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then 'online'
    when s.controller_confirmed_at is not null and not s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then 'offline' else 'unknown' end as connection_state,
  case when s.state = 'online' and s.access_expires_at > now() and s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then s.controller_rssi_dbm else null end as signal_dbm,
  s.controller_last_seen_at as last_seen_at,
  s.controller_seen_at as connection_checked_at,
  a.controller_revoked_at, a.revocation_requested_at, a.revocation_reason, a.revocation_error
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id = s.id and a.account_id = s.account_id
left join public.vouchers v on v.id = a.voucher_id and v.account_id = s.account_id
left join public.payments p on p.id = a.payment_id and p.account_id = s.account_id
left join public.access_points ap on ap.account_id = s.account_id and ap.controller_site_id = s.omada_site_id
  and ap.controller_mac = s.access_point_reference;
