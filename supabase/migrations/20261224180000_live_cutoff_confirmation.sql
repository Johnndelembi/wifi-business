-- Retain old controller receipts; an inactive historical client was not proof of live AP cutoff.
alter table public.device_access_authorizations add column controller_cutoff_confirmed_at timestamptz;

create or replace function public.claim_guest_controller_operation(target_device_session_id uuid,target_kind text)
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
 if target_kind='revoke' and (grant_row.controller_cutoff_confirmed_at is not null or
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

create or replace function public.confirm_guest_revocation(target_device_session_id uuid,target_lease_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype;
begin
 if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
 select * into session from public.guest_device_sessions where id=target_device_session_id;
 if not exists(select 1 from private.guest_controller_leases where lease_id=target_lease_id and session_id=session.id
   and kind='revoke' and expires_at>now()) then return false;end if;
 if not exists(select 1 from public.access_points ap where ap.account_id=session.account_id and ap.controller_site_id=session.omada_site_id
   and ap.controller_mac=session.access_point_reference and ap.ssid_name=session.omada_ssid_name
   and ap.status='connected' and ap.last_seen_at>now()-interval '2 minutes') then return false;end if;
 if exists(select 1 from public.guest_device_sessions s join public.device_access_authorizations a on a.device_session_id=s.id
   where s.account_id=session.account_id and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
   and a.revocation_requested_at is null and a.access_expires_at>now() and a.status in ('online','pending_controller')) then return false;end if;
 with ended as (
   update public.device_access_authorizations a set controller_revoked_at=coalesce(a.controller_revoked_at,now()),
     controller_cutoff_confirmed_at=now(),revocation_error=null,revocation_reason=coalesce(a.revocation_reason,'expired')
   from public.guest_device_sessions s where a.device_session_id=s.id and s.account_id=session.account_id
     and s.omada_site_id=session.omada_site_id and s.device_reference=session.device_reference
     and (a.revocation_requested_at is not null or a.access_expires_at<=now())
   returning a.device_session_id
 ) update public.guest_device_sessions s set state='expired',controller_online=false,controller_rssi_dbm=null,
   controller_seen_at=now() from ended e where e.device_session_id=s.id;
 return found;
end;$$;

create or replace function public.request_guest_revocation(target_device_session_id uuid)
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
   revocation_reason=case when a.access_expires_at<=now() then coalesce(a.revocation_reason,'expired') else 'owner' end,revocation_error=null from public.guest_device_sessions s
   where a.device_session_id=s.id and s.account_id=session.account_id and s.omada_site_id=session.omada_site_id
     and s.device_reference=session.device_reference and s.created_at<=session.created_at and a.controller_cutoff_confirmed_at is null;
 return found;
end;$$;

create or replace view public.account_device_sessions with (security_invoker = true) as
select s.id, s.account_id, s.device_reference, s.access_point_reference, s.omada_site_id,
  s.omada_ssid_name, s.access_method, s.created_at, s.controller_confirmed_at, s.access_expires_at,
  case when a.controller_cutoff_confirmed_at is not null and a.revocation_reason='owner' then 'unauthenticated'
    when a.revocation_requested_at is not null and a.controller_cutoff_confirmed_at is null and a.revocation_reason='owner' then 'revocation_pending'
    when s.access_expires_at <= now() then 'expired' else s.state end as state,
  coalesce(v.package_name_snapshot, p.package_name_snapshot, b.package_name_snapshot) as package_name,
  coalesce(v.duration_minutes_snapshot, p.duration_minutes_snapshot, b.duration_minutes_snapshot) as duration_minutes,
  ap.name as access_point_name,
  case when s.state = 'online' and s.access_expires_at > now() and s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then 'online'
    when s.controller_confirmed_at is not null and not s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then 'offline' else 'unknown' end as connection_state,
  case when s.state = 'online' and s.access_expires_at > now() and s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then s.controller_rssi_dbm else null end as signal_dbm,
  s.controller_last_seen_at as last_seen_at,
  s.controller_seen_at as connection_checked_at,
  a.controller_revoked_at, a.revocation_requested_at, a.revocation_reason, a.revocation_error, a.controller_cutoff_confirmed_at
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id = s.id and a.account_id = s.account_id
left join public.vouchers v on v.id = a.voucher_id and v.account_id = s.account_id
left join public.payments p on p.id = a.payment_id and p.account_id = s.account_id
left join public.device_bindings b on b.id=a.binding_id and b.account_id=s.account_id
left join public.access_points ap on ap.account_id = s.account_id and ap.controller_site_id = s.omada_site_id
  and ap.controller_mac = s.access_point_reference;

create or replace view public.account_device_bindings with(security_invoker=true) as
select b.*,ap.name as access_point_name,s.state as session_state,s.connection_state,s.access_expires_at,
 s.controller_confirmed_at,s.signal_dbm,s.controller_revoked_at,s.controller_cutoff_confirmed_at
from public.device_bindings b join public.access_points ap on ap.id=b.access_point_id and ap.account_id=b.account_id
left join public.account_device_sessions s on s.id=b.device_session_id and s.account_id=b.account_id;
grant select on public.account_device_bindings to authenticated;


create or replace function public.record_controller_clients(
  target_access_point_id uuid, target_observed_at timestamptz, target_clients jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare ap public.access_points%rowtype; affected integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Client observations require server credentials';
  end if;
  select * into ap from public.access_points where id = target_access_point_id;
  if ap.id is null or ap.controller_mac is null or ap.controller_site_id is null
    or ap.adoption_confirmed_at is null then
    raise exception 'A verified access point is required';
  end if;
  if target_observed_at is null or target_observed_at > now() + interval '1 minute'
    or target_observed_at < now() - interval '5 minutes'
    or target_clients is null or jsonb_typeof(target_clients) <> 'array' then
    raise exception 'Invalid client snapshot';
  end if;
  if jsonb_array_length(target_clients) > 100000 then raise exception 'Client snapshot is too large'; end if;
  if exists (
    select 1 from jsonb_to_recordset(target_clients) as c(mac text, ssid text, "rssiDbm" integer)
    where c.mac is null or c.mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
      or c.ssid is distinct from ap.ssid_name
      or (c."rssiDbm" is not null and c."rssiDbm" not between -127 and -1)
  ) or exists (
    select c.mac from jsonb_to_recordset(target_clients) as c(mac text)
    group by c.mac having count(*) > 1
  ) then raise exception 'Invalid client observation'; end if;

  with clients as (
    select * from jsonb_to_recordset(target_clients) as c(mac text, ssid text, "rssiDbm" integer)
  ), observations as (
    select s.id, c."rssiDbm",
      coalesce((c.mac is not null and s.state = 'online' and s.access_expires_at > target_observed_at), false) as present
    from public.guest_device_sessions s
    left join clients c on c.mac = s.device_reference and c.ssid = s.omada_ssid_name
    where s.account_id = ap.account_id and s.access_point_reference = ap.controller_mac
      and s.omada_site_id = ap.controller_site_id and s.controller_confirmed_at is not null
      and (s.controller_seen_at is null or s.controller_seen_at <= target_observed_at)
  )
  update public.guest_device_sessions s set
    controller_online = o.present,
    controller_seen_at = target_observed_at,
    controller_last_seen_at = case when o.present then target_observed_at else s.controller_last_seen_at end,
    controller_rssi_dbm = case when o.present then o."rssiDbm" else null end
  from observations o where s.id = o.id;
  get diagnostics affected = row_count;
  update public.device_access_authorizations a set controller_cutoff_confirmed_at=null,
    revocation_requested_at=coalesce(a.revocation_requested_at,now()),revocation_reason=coalesce(a.revocation_reason,'expired'),
    revocation_attempted_at=null,revocation_error='The controller still reports authorized access after cutoff. HashiNet will retry.'
  from public.guest_device_sessions s,
    jsonb_to_recordset(target_clients) as c(mac text,ssid text,"authStatus" integer)
  where a.device_session_id=s.id and s.account_id=ap.account_id and s.omada_site_id=ap.controller_site_id
    and s.access_point_reference=ap.controller_mac and s.device_reference=c.mac and s.omada_ssid_name=c.ssid
    and c."authStatus"=2 and (a.access_expires_at<=target_observed_at or a.revocation_requested_at is not null)
    and not exists(select 1 from public.guest_device_sessions newer join public.device_access_authorizations valid
      on valid.device_session_id=newer.id where newer.account_id=s.account_id and newer.omada_site_id=s.omada_site_id
      and newer.device_reference=s.device_reference and valid.revocation_requested_at is null
      and valid.access_expires_at>target_observed_at and valid.status in ('online','pending_controller'));

  return affected;
end;
$$;
