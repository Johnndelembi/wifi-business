-- Account-scoped observed guest traffic. The first counter reading is a baseline,
-- not retroactive traffic assigned to the migration day.
create table private.guest_traffic_cursors (
  account_id uuid not null references public.accounts(id) on delete cascade,
  device_mac text not null check (device_mac ~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'),
  access_point_id uuid not null,
  download_bytes bigint not null check (download_bytes >= 0),
  upload_bytes bigint not null check (upload_bytes >= 0),
  observed_at timestamptz not null,
  primary key(account_id, device_mac),
  foreign key(account_id, access_point_id) references public.access_points(account_id, id)
);
revoke all on private.guest_traffic_cursors from public, anon, authenticated, service_role;

create table public.account_daily_data_usage (
  account_id uuid not null references public.accounts(id) on delete cascade,
  day date not null,
  download_bytes bigint not null default 0 check (download_bytes >= 0),
  upload_bytes bigint not null default 0 check (upload_bytes >= 0),
  first_observed_at timestamptz not null,
  last_observed_at timestamptz not null,
  primary key(account_id, day),
  check (last_observed_at >= first_observed_at)
);
alter table public.account_daily_data_usage enable row level security;
revoke all on public.account_daily_data_usage from public, anon, authenticated;
grant select on public.account_daily_data_usage to authenticated;
grant all on public.account_daily_data_usage to service_role;
create policy "Owners read account data usage" on public.account_daily_data_usage
  for select to authenticated using ((select private.is_account_owner(account_id)));

create function public.record_guest_traffic(
  target_access_point_id uuid, target_observed_at timestamptz, target_clients jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare ap public.access_points%rowtype;
  previous private.guest_traffic_cursors%rowtype;
  candidate record;
  inserted_rows integer;
  observed_clients integer := 0;
  delta_down bigint;
  delta_up bigint;
  observed_day date;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Traffic observations require server credentials';
  end if;
  select * into ap from public.access_points where id = target_access_point_id;
  if ap.id is null or ap.controller_mac is null or ap.controller_site_id is null
    or ap.adoption_confirmed_at is null then
    raise exception 'A verified access point is required';
  end if;
  if target_observed_at is null or target_observed_at > now() + interval '1 minute'
    or target_observed_at < now() - interval '5 minutes'
    or target_clients is null or jsonb_typeof(target_clients) <> 'array'
    or jsonb_array_length(target_clients) > 100000 then
    raise exception 'Invalid traffic snapshot';
  end if;
  if exists (
    select 1 from jsonb_array_elements(target_clients) as item
    where jsonb_typeof(item) <> 'object'
      or (item ? 'downloadBytes' and jsonb_typeof(item->'downloadBytes') not in ('number', 'null'))
      or (item ? 'uploadBytes' and jsonb_typeof(item->'uploadBytes') not in ('number', 'null'))
  ) or exists (
    select 1 from jsonb_to_recordset(target_clients)
      as c(mac text, ssid text, "downloadBytes" numeric, "uploadBytes" numeric)
    where c.mac is null or c.mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
      or c.ssid is distinct from ap.ssid_name
      or (c."downloadBytes" is not null and
        (c."downloadBytes" < 0 or c."downloadBytes" > 9007199254740991
          or c."downloadBytes" <> trunc(c."downloadBytes")))
      or (c."uploadBytes" is not null and
        (c."uploadBytes" < 0 or c."uploadBytes" > 9007199254740991
          or c."uploadBytes" <> trunc(c."uploadBytes")))
  ) or exists (
    select c.mac from jsonb_to_recordset(target_clients) as c(mac text)
    group by c.mac having count(*) > 1
  ) then raise exception 'Invalid traffic observation'; end if;

  observed_day := (target_observed_at at time zone 'Africa/Dar_es_Salaam')::date;
  for candidate in
    select c.mac, c."downloadBytes"::bigint as down_bytes,
      c."uploadBytes"::bigint as up_bytes
    from jsonb_to_recordset(target_clients)
      as c(mac text, ssid text, "downloadBytes" numeric, "uploadBytes" numeric)
    where c."downloadBytes" is not null and c."uploadBytes" is not null
      and exists (
        select 1 from public.guest_device_sessions s
        where s.account_id = ap.account_id and s.device_reference = c.mac
          and s.access_point_reference = ap.controller_mac
          and s.omada_site_id = ap.controller_site_id and s.omada_ssid_name = ap.ssid_name
          and s.state = 'online' and s.controller_confirmed_at is not null
          and s.controller_confirmed_at <= target_observed_at
          and s.access_expires_at > target_observed_at
      )
  loop
    insert into private.guest_traffic_cursors
      (account_id, device_mac, access_point_id, download_bytes, upload_bytes, observed_at)
    values (ap.account_id, candidate.mac, ap.id, candidate.down_bytes, candidate.up_bytes,
      target_observed_at)
    on conflict do nothing;
    get diagnostics inserted_rows = row_count;
    if inserted_rows = 1 then
      delta_down := 0;
      delta_up := 0;
    else
      select * into previous from private.guest_traffic_cursors
        where account_id = ap.account_id and device_mac = candidate.mac for update;
      if previous.observed_at >= target_observed_at then continue; end if;
      delta_down := case when candidate.down_bytes >= previous.download_bytes
        then candidate.down_bytes - previous.download_bytes else candidate.down_bytes end;
      delta_up := case when candidate.up_bytes >= previous.upload_bytes
        then candidate.up_bytes - previous.upload_bytes else candidate.up_bytes end;
      update private.guest_traffic_cursors set access_point_id = ap.id,
        download_bytes = candidate.down_bytes, upload_bytes = candidate.up_bytes,
        observed_at = target_observed_at
        where account_id = ap.account_id and device_mac = candidate.mac;
    end if;
    insert into public.account_daily_data_usage
      (account_id, day, download_bytes, upload_bytes, first_observed_at, last_observed_at)
    values (ap.account_id, observed_day, delta_down, delta_up,
      target_observed_at, target_observed_at)
    on conflict (account_id, day) do update set
      download_bytes = public.account_daily_data_usage.download_bytes + excluded.download_bytes,
      upload_bytes = public.account_daily_data_usage.upload_bytes + excluded.upload_bytes,
      first_observed_at = least(public.account_daily_data_usage.first_observed_at,
        excluded.first_observed_at),
      last_observed_at = greatest(public.account_daily_data_usage.last_observed_at,
        excluded.last_observed_at);
    observed_clients := observed_clients + 1;
  end loop;
  return observed_clients;
end;$$;
revoke all on function public.record_guest_traffic(uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_guest_traffic(uuid, timestamptz, jsonb) to service_role;

create function public.owner_period_metrics(target_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner_account uuid;
  local_now timestamp;
  local_start timestamp;
  period_start timestamptz;
  mobile_income bigint;
  voucher_income bigint;
  users_count bigint;
  down_total bigint;
  up_total bigint;
  tracking_started timestamptz;
begin
  if target_period is null or target_period not in ('day', 'week', 'month') then
    raise exception 'Invalid overview period';
  end if;
  select m.account_id into owner_account from public.account_memberships m
    join public.accounts a on a.id = m.account_id
    where m.user_id = (select auth.uid()) and m.role = 'owner'
      and m.status = 'active' and a.status = 'active';
  if owner_account is null then raise exception 'Only an owner can read the dashboard'; end if;

  local_now := now() at time zone 'Africa/Dar_es_Salaam';
  local_start := date_trunc(case target_period when 'day' then 'day'
    when 'week' then 'week' else 'month' end, local_now);
  period_start := local_start at time zone 'Africa/Dar_es_Salaam';
  select coalesce(sum(p.amount_tzs), 0) into mobile_income from public.payments p
    where p.account_id = owner_account and p.status = 'succeeded' and p.provider_mode = 'live'
      and p.paid_at >= period_start and p.paid_at <= now();
  select coalesce(sum(v.price_tzs_snapshot), 0) into voucher_income from public.vouchers v
    where v.account_id = owner_account and v.status = 'used'
      and v.used_at >= period_start and v.used_at <= now();
  select count(distinct s.device_reference) into users_count from public.guest_device_sessions s
    where s.account_id = owner_account and s.device_reference is not null
      and s.controller_confirmed_at is not null and s.controller_confirmed_at <= now();
  select coalesce(sum(d.download_bytes), 0), coalesce(sum(d.upload_bytes), 0)
    into down_total, up_total from public.account_daily_data_usage d
    where d.account_id = owner_account and d.day >= local_start::date
      and d.day <= local_now::date;
  select min(d.first_observed_at) into tracking_started from public.account_daily_data_usage d
    where d.account_id = owner_account;
  return jsonb_build_object(
    'period', target_period,
    'periodStart', period_start,
    'revenueTzs', mobile_income + voucher_income,
    'mobileRevenueTzs', mobile_income,
    'voucherRevenueTzs', voucher_income,
    'totalUsers', users_count,
    'downloadBytes', down_total,
    'uploadBytes', up_total,
    'dataTrackedSince', tracking_started
  );
end;$$;
revoke all on function public.owner_period_metrics(text) from public, anon;
grant execute on function public.owner_period_metrics(text) to authenticated;
notify pgrst, 'reload schema';
