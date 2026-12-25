-- Historical sessions keep their original SSID after a WiFi rename.
-- Authorizations still require the current SSID; revocations use the retained AP identity.
create or replace function private.lock_session_access_point(target_session_id uuid,target_require_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype; ap public.access_points%rowtype;
begin
  select * into session from public.guest_device_sessions where id=target_session_id;
  if session.id is null then return false;end if;
  perform pg_advisory_xact_lock(hashtextextended(session.account_id::text,1));
  select * into ap from public.access_points where account_id=session.account_id
    and controller_site_id=session.omada_site_id and controller_mac=session.access_point_reference
    and (not target_require_active or ssid_name=session.omada_ssid_name) for update;
  return ap.id is not null and (not target_require_active or (ap.removed_at is null and ap.readoption_requested_at is null));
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
   and ap.controller_mac=session.access_point_reference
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

notify pgrst,'reload schema';
