alter table public.access_points
  add column controller_mac text,
  add constraint access_points_controller_mac_format
    check (controller_mac is null or controller_mac ~* '^([0-9a-f]{2}:){5}[0-9a-f]{2}$');

create unique index access_points_controller_site_mac_uidx
  on public.access_points (controller_site_id, controller_mac)
  where controller_site_id is not null and controller_mac is not null;

alter table public.guest_device_sessions
  add column omada_client_ip inet,
  add column omada_ssid_name text,
  add column omada_radio_id smallint,
  add column omada_site_id text,
  add column omada_timestamp_ms bigint,
  add constraint guest_device_sessions_omada_context_check check (
    (
      omada_client_ip is null
      and omada_ssid_name is null
      and omada_radio_id is null
      and omada_site_id is null
      and omada_timestamp_ms is null
    )
    or (
      device_reference is not null
      and access_point_reference is not null
      and omada_client_ip is not null
      and omada_ssid_name is not null
      and char_length(omada_ssid_name) between 1 and 32
      and octet_length(omada_ssid_name) <= 32
      and omada_radio_id is not null
      and omada_radio_id in (0, 1)
      and omada_site_id is not null
      and char_length(omada_site_id) between 1 and 128
      and omada_timestamp_ms is not null
      and omada_timestamp_ms > 0
    )
  );

alter table public.device_access_authorizations
  add column controller_attempted_at timestamptz;

create function public.claim_device_access_attempt(target_authorization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Controller access attempts require server credentials';
  end if;

  update public.device_access_authorizations
  set controller_attempted_at = now()
  where id = target_authorization_id
    and status = 'pending_controller'
    and (
      controller_attempted_at is null
      or controller_attempted_at <= now() - interval '30 seconds'
    );
  return found;
end;
$$;

revoke all on function public.claim_device_access_attempt(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_device_access_attempt(uuid)
  to service_role;
