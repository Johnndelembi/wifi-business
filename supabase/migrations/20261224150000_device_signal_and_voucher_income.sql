-- Observed WiFi presence is separate from a confirmed entitlement.
alter table public.guest_device_sessions
  add column controller_rssi_dbm smallint check (controller_rssi_dbm between -127 and -1),
  add column controller_last_seen_at timestamptz;
update public.guest_device_sessions set controller_last_seen_at = controller_seen_at
  where controller_online and controller_seen_at is not null;

-- Apply one complete AP snapshot atomically, without briefly marking all clients offline.
create function public.record_controller_clients(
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
  return affected;
end;
$$;
revoke all on function public.record_controller_clients(uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.record_controller_clients(uuid, timestamptz, jsonb) to service_role;

create or replace view public.account_device_sessions with (security_invoker = true) as
select s.id, s.account_id, s.device_reference, s.access_point_reference, s.omada_site_id,
  s.omada_ssid_name, s.access_method, s.created_at, s.controller_confirmed_at, s.access_expires_at,
  case when s.access_expires_at <= now() then 'expired' else s.state end as state,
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
  s.controller_seen_at as connection_checked_at
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id = s.id and a.account_id = s.account_id
left join public.vouchers v on v.id = a.voucher_id and v.account_id = s.account_id
left join public.payments p on p.id = a.payment_id and p.account_id = s.account_id
left join public.access_points ap on ap.account_id = s.account_id and ap.controller_site_id = s.omada_site_id
  and ap.controller_mac = s.access_point_reference;

-- A used voucher contributes its immutable face value once, on controller-confirmed activation.
create or replace function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner_account uuid; day_start timestamptz; day_end timestamptz;
  mobile_income bigint; voucher_income bigint;
begin
  select m.account_id into owner_account from public.account_memberships m
    join public.accounts a on a.id = m.account_id
    where m.user_id = (select auth.uid()) and m.role = 'owner' and m.status = 'active' and a.status = 'active';
  if owner_account is null then raise exception 'Only an owner can read the dashboard'; end if;
  day_start := date_trunc('day', now() at time zone 'Africa/Dar_es_Salaam') at time zone 'Africa/Dar_es_Salaam';
  day_end := day_start + interval '1 day';
  select coalesce(sum(amount_tzs), 0) into mobile_income from public.payments
    where account_id = owner_account and status = 'succeeded' and provider_mode = 'live'
      and paid_at >= day_start and paid_at < day_end;
  select coalesce(sum(price_tzs_snapshot), 0) into voucher_income from public.vouchers
    where account_id = owner_account and status = 'used' and used_at >= day_start and used_at < day_end;
  return jsonb_build_object(
    'todayIncomeTzs', mobile_income + voucher_income,
    'todayMobileMoneyIncomeTzs', mobile_income,
    'todayVoucherIncomeTzs', voucher_income,
    'testIncomeTzs', (select coalesce(sum(amount_tzs), 0) from public.payments where account_id = owner_account
      and status = 'succeeded' and provider_mode = 'test' and paid_at >= day_start and paid_at < day_end),
    'connectedDevices', (select count(distinct device_reference) from public.guest_device_sessions where account_id = owner_account
      and state = 'online' and access_expires_at > now() and controller_online and controller_seen_at > now() - interval '2 minutes'),
    'authorizedDevices', (select count(distinct device_reference) from public.guest_device_sessions where account_id = owner_account
      and state = 'online' and access_expires_at > now()),
    'connectedAccessPoints', (select count(*) from public.access_points where account_id = owner_account and status = 'connected'),
    'accessPoints', (select count(*) from public.access_points where account_id = owner_account),
    'activePackages', (select count(*) from public.voucher_packages where account_id = owner_account and status = 'active'),
    'unusedVouchers', (select count(*) from public.vouchers where account_id = owner_account and status = 'unused'),
    'usedVouchers', (select count(*) from public.vouchers where account_id = owner_account and status = 'used'),
    'portalPublished', (select published from public.portal_settings where account_id = owner_account),
    'week', (select coalesce(jsonb_agg(row_to_json(d) order by d.day), '[]'::jsonb) from (
      select days.day::date as day, coalesce(sum(s.amount_tzs), 0) as amount_tzs
      from generate_series((now() at time zone 'Africa/Dar_es_Salaam')::date - 6,
        (now() at time zone 'Africa/Dar_es_Salaam')::date, interval '1 day') days(day)
      left join (
        select (paid_at at time zone 'Africa/Dar_es_Salaam')::date as day, amount_tzs
          from public.payments where account_id = owner_account and status = 'succeeded' and provider_mode = 'live'
        union all
        select (used_at at time zone 'Africa/Dar_es_Salaam')::date as day, price_tzs_snapshot as amount_tzs
          from public.vouchers where account_id = owner_account and status = 'used'
      ) s on s.day = days.day::date
      group by days.day
    ) d)
  );
end;
$$;
