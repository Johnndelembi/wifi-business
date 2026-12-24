-- Approved owner, agent and guest workflows. Existing payment proof remains authoritative.
alter table public.voucher_packages
  add column speed_limit_mbps integer check (speed_limit_mbps between 1 and 10000),
  add column data_limit_mb integer check (data_limit_mb between 1 and 1000000000);
alter table public.payments
  add column speed_limit_mbps_snapshot integer,
  add column data_limit_mb_snapshot integer;

alter table public.access_points drop constraint access_points_model_check;
alter table public.access_points alter column model set default 'Omada AP';
alter table public.access_points
  add column name text not null default 'Access point' check (char_length(btrim(name)) between 1 and 80),
  add column ssid_name text not null default 'HashiNet Guest' check (octet_length(ssid_name) between 1 and 32),
  add column firmware_version text,
  add column region text,
  add column controller_operation_id text,
  add column provisioning_error text,
  add column portal_applied_at timestamptz,
  add column latest_firmware_version text,
  add column firmware_checked_at timestamptz;
grant select (name, ssid_name, firmware_version, region, provisioning_error, portal_applied_at,
  latest_firmware_version, firmware_checked_at, controller_mac)
  on public.access_points to authenticated;

create table public.account_network_sites (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  controller_site_id text unique,
  status text not null default 'pending' check (status in ('pending', 'ready', 'needs_attention')),
  updated_at timestamptz not null default now()
);
alter table public.account_network_sites enable row level security;
revoke all on public.account_network_sites from public, anon, authenticated;
grant select on public.account_network_sites to authenticated;
grant all on public.account_network_sites to service_role;
create policy "Owners read their controller site"
  on public.account_network_sites for select to authenticated
  using ((select private.is_account_owner(account_id)));

create table public.voucher_batches (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  request_id uuid not null,
  package_id uuid not null,
  created_by uuid not null references public.profiles(id),
  quantity integer not null check (quantity between 1 and 50),
  created_at timestamptz not null default now(),
  unique (account_id, request_id),
  unique (account_id, id),
  foreign key (account_id, package_id) references public.voucher_packages(account_id, id)
);
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  batch_id uuid not null,
  created_by uuid not null references public.profiles(id),
  code_digest text not null check (code_digest ~ '^[0-9a-f]{64}$'),
  code_ciphertext text not null check (char_length(code_ciphertext) between 40 and 2048),
  package_name_snapshot text not null,
  duration_minutes_snapshot integer not null check (duration_minutes_snapshot between 1 and 525600),
  price_tzs_snapshot integer not null check (price_tzs_snapshot between 100 and 5000000),
  speed_limit_mbps_snapshot integer,
  data_limit_mb_snapshot integer,
  status text not null default 'unused' check (status in ('unused', 'redeeming', 'used')),
  device_session_id uuid unique,
  redeemed_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, code_digest),
  unique (account_id, id),
  foreign key (account_id, batch_id) references public.voucher_batches(account_id, id),
  foreign key (account_id, device_session_id) references public.guest_device_sessions(account_id, id),
  check ((status = 'unused' and device_session_id is null and used_at is null)
    or (status = 'redeeming' and device_session_id is not null and used_at is null)
    or (status = 'used' and device_session_id is not null and used_at is not null))
);
create index vouchers_inventory_idx on public.vouchers(account_id, created_by, created_at desc, id);
create index vouchers_batch_idx on public.vouchers(batch_id);
alter table public.voucher_batches enable row level security;
alter table public.vouchers enable row level security;
revoke all on public.voucher_batches, public.vouchers from public, anon, authenticated;
grant all on public.voucher_batches, public.vouchers to service_role;
grant select on public.voucher_batches to authenticated;
grant select (id, account_id, batch_id, created_by, package_name_snapshot,
  duration_minutes_snapshot, price_tzs_snapshot, speed_limit_mbps_snapshot, data_limit_mb_snapshot,
  status, device_session_id, redeemed_at, used_at, created_at) on public.vouchers to authenticated;
create policy "Members read their own batches and owners read account batches"
  on public.voucher_batches for select to authenticated
  using ((select private.is_account_owner(account_id)) or
    (created_by = (select auth.uid()) and (select private.is_account_member(account_id))));
create policy "Members read own vouchers; owners read account vouchers"
  on public.vouchers for select to authenticated
  using ((select private.is_account_owner(account_id)) or
    (created_by = (select auth.uid()) and (select private.is_account_member(account_id))));

grant select on public.guest_device_sessions to authenticated;
create policy "Owners read account device sessions"
  on public.guest_device_sessions for select to authenticated
  using ((select private.is_account_owner(account_id)));
alter table public.guest_device_sessions
  add column access_method text not null default 'payment' check (access_method in ('payment', 'voucher')),
  add column access_expires_at timestamptz,
  add column controller_online boolean not null default false,
  add column controller_seen_at timestamptz;
alter table public.device_access_authorizations alter column payment_id drop not null;
alter table public.device_access_authorizations alter column payment_webhook_event_id drop not null;
alter table public.device_access_authorizations
  add column voucher_id uuid unique,
  add column access_expires_at timestamptz,
  add constraint authorization_voucher_fk foreign key (account_id, voucher_id)
    references public.vouchers(account_id, id),
  add constraint authorization_entitlement_check check (
    (payment_id is not null and payment_webhook_event_id is not null and voucher_id is null)
    or (payment_id is null and payment_webhook_event_id is null and voucher_id is not null)
  );

create function public.issue_voucher_batch(
  target_account_id uuid, target_user_id uuid, target_request_id uuid,
  target_package_id uuid, target_entries jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  package public.voucher_packages%rowtype;
  batch public.voucher_batches%rowtype;
  quantity integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Voucher issuance requires server credentials';
  end if;
  if not exists (select 1 from public.account_memberships m join public.accounts a on a.id = m.account_id
    where m.account_id = target_account_id and m.user_id = target_user_id and m.status = 'active'
      and m.role in ('owner', 'voucher_agent') and a.status = 'active') then
    raise exception 'Voucher issuer is not active';
  end if;
  if jsonb_typeof(target_entries) <> 'array' then raise exception 'Invalid voucher batch'; end if;
  quantity := jsonb_array_length(target_entries);
  if quantity not between 1 and 50 then raise exception 'Choose 1 to 50 vouchers'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text || target_request_id::text, 0));
  select * into batch from public.voucher_batches
    where account_id = target_account_id and request_id = target_request_id;
  if batch.id is not null then
    if batch.package_id <> target_package_id or batch.quantity <> quantity or batch.created_by <> target_user_id then
      raise exception 'Voucher request ID was already used for a different batch';
    end if;
    return batch.id;
  end if;
  if (select count(*) from public.voucher_batches where created_by = target_user_id
      and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Wait before generating another voucher batch';
  end if;
  select * into package from public.voucher_packages
    where id = target_package_id and account_id = target_account_id and status = 'active' for share;
  if package.id is null then raise exception 'Choose an active account package'; end if;
  insert into public.voucher_batches(account_id, request_id, package_id, created_by, quantity)
    values (target_account_id, target_request_id, target_package_id, target_user_id, quantity)
    returning * into batch;
  insert into public.vouchers(account_id, batch_id, created_by, code_digest, code_ciphertext,
    package_name_snapshot, duration_minutes_snapshot, price_tzs_snapshot,
    speed_limit_mbps_snapshot, data_limit_mb_snapshot)
  select target_account_id, batch.id, target_user_id, e->>'digest', e->>'ciphertext',
    package.name, package.duration_minutes, package.price_tzs, package.speed_limit_mbps, package.data_limit_mb
  from jsonb_array_elements(target_entries) e;
  return batch.id;
end;
$$;
revoke all on function public.issue_voucher_batch(uuid,uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.issue_voucher_batch(uuid,uuid,uuid,uuid,jsonb) to service_role;

create function public.redeem_voucher(
  target_account_id uuid, target_code_digest text, target_token_hash bytea,
  target_client_mac text, target_ap_mac text, target_client_ip inet,
  target_ssid_name text, target_radio_id smallint, target_site_id text, target_timestamp_ms bigint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  voucher public.vouchers%rowtype;
  session public.guest_device_sessions%rowtype;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Voucher redemption requires server credentials';
  end if;
  if octet_length(target_token_hash) <> 32 then raise exception 'Invalid connection token'; end if;
  if not exists (select 1 from public.access_points ap join public.accounts a on a.id = ap.account_id
      join public.portal_settings portal on portal.account_id = a.id
    where ap.account_id = target_account_id and ap.controller_site_id = target_site_id
      and ap.controller_mac = target_ap_mac and ap.status = 'connected'
      and ap.ssid_name = target_ssid_name and ap.portal_applied_at is not null and a.status = 'active' and portal.published) then
    raise exception 'This WiFi access point is not ready';
  end if;
  select * into voucher from public.vouchers
    where account_id = target_account_id and code_digest = target_code_digest for update;
  if voucher.id is null then raise exception 'Voucher is invalid or already used'; end if;
  if voucher.status <> 'unused' then
    select * into session from public.guest_device_sessions where id = voucher.device_session_id;
    if session.token_hash = target_token_hash and session.device_reference = target_client_mac
      and session.access_point_reference = target_ap_mac and session.omada_site_id = target_site_id then
      return session.id; -- Retry the same activation; never issue a second entitlement.
    end if;
    raise exception 'Voucher is invalid or already used';
  end if;
  insert into public.guest_device_sessions(account_id, token_hash, device_reference,
    access_point_reference, omada_client_ip, omada_ssid_name, omada_radio_id,
    omada_site_id, omada_timestamp_ms, state, access_method)
  values (target_account_id, target_token_hash, target_client_mac, target_ap_mac, target_client_ip,
    target_ssid_name, target_radio_id, target_site_id, target_timestamp_ms, 'access_pending', 'voucher')
  returning * into session;
  update public.vouchers set status = 'redeeming', device_session_id = session.id, redeemed_at = now()
    where id = voucher.id;
  insert into public.device_access_authorizations(account_id, device_session_id, voucher_id)
    values (target_account_id, session.id, voucher.id);
  return session.id;
end;
$$;
revoke all on function public.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint)
  from public, anon, authenticated;
grant execute on function public.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint)
  to service_role;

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
  if grant_row.id is null or grant_row.status <> 'pending_controller'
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

create view public.account_device_sessions with (security_invoker = true) as
select s.id, s.account_id, s.device_reference, s.access_point_reference, s.omada_site_id,
  s.omada_ssid_name, s.access_method, s.created_at, s.controller_confirmed_at, s.access_expires_at,
  case when s.access_expires_at <= now() then 'expired' else s.state end as state,
  coalesce(v.package_name_snapshot, p.package_name_snapshot) as package_name,
  coalesce(v.duration_minutes_snapshot, p.duration_minutes_snapshot) as duration_minutes,
  ap.name as access_point_name,
  case when s.state = 'online' and s.access_expires_at > now() and s.controller_online
      and s.controller_seen_at > now() - interval '2 minutes' then 'online'
    when not s.controller_online and s.controller_seen_at is not null then 'offline' else 'unknown' end as connection_state
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id = s.id and a.account_id = s.account_id
left join public.vouchers v on v.id = a.voucher_id and v.account_id = s.account_id
left join public.payments p on p.id = a.payment_id and p.account_id = s.account_id
left join public.access_points ap on ap.account_id = s.account_id and ap.controller_site_id = s.omada_site_id
  and ap.controller_mac = s.access_point_reference;
grant select on public.account_device_sessions to authenticated;

create view public.account_guest_history with (security_invoker = true) as
select s.account_id, s.device_reference, count(distinct s.id)::integer as visits,
  max(s.controller_confirmed_at) as last_visit_at,
  min(s.controller_confirmed_at) as first_visit_at,
  max(p.customer_phone) as mobile_number,
  coalesce(sum(p.amount_tzs) filter (where p.status = 'succeeded' and p.provider_mode = 'live'), 0)::bigint as total_paid_tzs
from public.guest_device_sessions s
left join public.payments p on p.device_session_id = s.id and p.account_id = s.account_id
where s.controller_confirmed_at is not null
  and s.device_reference is not null
group by s.account_id, s.device_reference;
grant select on public.account_guest_history to authenticated;

create function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner_account uuid; day_start timestamptz;
begin
  select m.account_id into owner_account from public.account_memberships m
    join public.accounts a on a.id = m.account_id
    where m.user_id = (select auth.uid()) and m.role = 'owner' and m.status = 'active' and a.status = 'active';
  if owner_account is null then raise exception 'Only an owner can read the dashboard'; end if;
  day_start := date_trunc('day', now() at time zone 'Africa/Dar_es_Salaam') at time zone 'Africa/Dar_es_Salaam';
  return jsonb_build_object(
    'todayIncomeTzs', (select coalesce(sum(amount_tzs), 0) from public.payments where account_id = owner_account
      and status = 'succeeded' and provider_mode = 'live' and paid_at >= day_start),
    'testIncomeTzs', (select coalesce(sum(amount_tzs), 0) from public.payments where account_id = owner_account
      and status = 'succeeded' and provider_mode = 'test' and paid_at >= day_start),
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
      select days.day::date as day, coalesce(sum(p.amount_tzs), 0) as amount_tzs
      from generate_series((now() at time zone 'Africa/Dar_es_Salaam')::date - 6,
        (now() at time zone 'Africa/Dar_es_Salaam')::date, interval '1 day') days(day)
      left join public.payments p on p.account_id = owner_account and p.status = 'succeeded'
        and p.provider_mode = 'live' and (p.paid_at at time zone 'Africa/Dar_es_Salaam')::date = days.day::date
      group by days.day
    ) d)
  );
end;
$$;
revoke all on function public.owner_overview() from public, anon;
grant execute on function public.owner_overview() to authenticated;

create function public.save_account_profile(target_full_name text, target_business_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner_account uuid;
begin
  select account_id into owner_account from public.account_memberships
    where user_id = (select auth.uid()) and role = 'owner' and status = 'active';
  if owner_account is null or char_length(btrim(target_full_name)) not between 1 and 100
    or char_length(btrim(target_business_name)) not between 2 and 160 then
    raise exception 'Enter a valid owner and business name';
  end if;
  update public.profiles set full_name = btrim(target_full_name) where id = (select auth.uid());
  update public.accounts set name = btrim(target_business_name) where id = owner_account and status = 'active';
  if not found then raise exception 'Account is not active'; end if;
  return true;
end;
$$;
revoke all on function public.save_account_profile(text,text) from public, anon;
grant execute on function public.save_account_profile(text,text) to authenticated;

create function public.set_voucher_agent_access(target_membership_id uuid, target_active boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.account_memberships set status = case when target_active then 'active' else 'removed' end
    where id = target_membership_id and role = 'voucher_agent'
      and (select private.is_account_owner(account_id));
  if not found then raise exception 'Agent was not found in this account'; end if;
  return true;
end;
$$;
revoke all on function public.set_voucher_agent_access(uuid,boolean) from public, anon;
grant execute on function public.set_voucher_agent_access(uuid,boolean) to authenticated;

notify pgrst, 'reload schema';

alter table public.portal_settings
  add column business_name text check (business_name is null or char_length(btrim(business_name)) between 2 and 160),
  add column support_phone text check (support_phone is null or support_phone ~ '^\+255[67][0-9]{8}$'),
  add column published_business_name text,
  add column published_support_phone text;
update public.portal_settings p set business_name = a.name,
  published_business_name = case when p.published then a.name else null end
  from public.accounts a where a.id = p.account_id;
drop function public.save_owner_portal(uuid,text,text,text,text,boolean,text);
create function public.save_owner_portal(
  target_account_id uuid, target_welcome_title text, target_welcome_message text,
  target_background_colour text, target_button_colour text, target_show_packages boolean,
  target_action text, target_business_name text, target_support_phone text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_account_owner(target_account_id)) then raise exception 'Only an owner can edit this portal'; end if;
  if target_action not in ('save', 'publish', 'unpublish')
    or char_length(btrim(target_business_name)) not between 2 and 160
    or char_length(btrim(target_welcome_title)) not between 1 and 70
    or char_length(target_welcome_message) > 280
    or target_background_colour !~ '^#[0-9A-Fa-f]{6}$' or target_button_colour !~ '^#[0-9A-Fa-f]{6}$'
    or (target_support_phone is not null and target_support_phone !~ '^\+255[67][0-9]{8}$') then
    raise exception 'Invalid portal fields';
  end if;
  update public.portal_settings set
    business_name = btrim(target_business_name), support_phone = target_support_phone,
    welcome_title = btrim(target_welcome_title), welcome_message = target_welcome_message,
    background_colour = target_background_colour, button_colour = target_button_colour,
    show_packages = target_show_packages,
    published = case when target_action = 'publish' then true when target_action = 'unpublish' then false else published end,
    published_at = case when target_action = 'publish' then now() else published_at end,
    published_business_name = case when target_action = 'publish' then btrim(target_business_name) else published_business_name end,
    published_support_phone = case when target_action = 'publish' then target_support_phone else published_support_phone end,
    published_welcome_title = case when target_action = 'publish' then btrim(target_welcome_title) else published_welcome_title end,
    published_welcome_message = case when target_action = 'publish' then target_welcome_message else published_welcome_message end,
    published_background_colour = case when target_action = 'publish' then target_background_colour else published_background_colour end,
    published_button_colour = case when target_action = 'publish' then target_button_colour else published_button_colour end,
    published_show_packages = case when target_action = 'publish' then target_show_packages else published_show_packages end
  where account_id = target_account_id;
  return found;
end;
$$;
revoke all on function public.save_owner_portal(uuid,text,text,text,text,boolean,text,text,text) from public, anon;
grant execute on function public.save_owner_portal(uuid,text,text,text,text,boolean,text,text,text) to authenticated;
notify pgrst, 'reload schema';

alter table public.account_network_sites
  add column device_username text,
  add column device_password_ciphertext text,
  add column hotspot_operator_id text,
  add column hotspot_operator_name text,
  add column hotspot_password_ciphertext text;
revoke select on public.account_network_sites from authenticated;
grant select(account_id, controller_site_id, status, updated_at) on public.account_network_sites to authenticated;
alter table public.access_points
  add column controller_wlan_id text,
  add column controller_ssid_id text,
  add column controller_portal_id text,
  add column firmware_upgrade_target text,
  add column firmware_upgrade_requested_at timestamptz,
  add column firmware_release_notes text;
grant select(controller_wlan_id, controller_ssid_id, controller_portal_id, firmware_upgrade_target,
  firmware_upgrade_requested_at, firmware_release_notes) on public.access_points to authenticated;

create table public.network_operations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  access_point_id uuid not null,
  created_by uuid not null references public.profiles(id),
  kind text not null check (kind in ('onboard','sync','firmware_check','firmware_upgrade','refresh_clients')),
  status text not null default 'queued' check (status in ('queued','running','waiting','succeeded','failed')),
  payload jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  message text,
  lease_id uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (account_id, access_point_id) references public.access_points(account_id,id) on delete cascade
);
create unique index network_operation_active_idx on public.network_operations(access_point_id,kind)
  where status in ('queued','running','waiting');
create index network_operations_pending_idx on public.network_operations(next_attempt_at) where status in ('queued','waiting','running');
alter table public.network_operations enable row level security;
revoke all on public.network_operations from public, anon, authenticated;
grant select on public.network_operations to authenticated;
grant all on public.network_operations to service_role;
create policy "Owners read network operations" on public.network_operations for select to authenticated
  using ((select private.is_account_owner(account_id)));

create function public.enqueue_network_operation(target_access_point_id uuid,target_kind text,target_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare ap public.access_points%rowtype; op public.network_operations%rowtype;
begin
  select * into ap from public.access_points where id=target_access_point_id;
  if ap.id is null or not (select private.is_account_owner(ap.account_id)) then raise exception 'Only the owner can manage this AP'; end if;
  if target_kind not in ('onboard','sync','firmware_check','firmware_upgrade','refresh_clients') then raise exception 'Invalid network operation'; end if;
  if target_payload is null or jsonb_typeof(target_payload)<>'object' then raise exception 'Invalid operation details'; end if;
  if target_kind='firmware_upgrade' and (coalesce(jsonb_typeof(target_payload->'targetVersion'),'null') <> 'string'
    or coalesce((target_payload->>'confirmed')::boolean,false) <> true) then raise exception 'Confirm the firmware upgrade first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_access_point_id::text||target_kind,0));
  select * into op from public.network_operations where access_point_id=ap.id and kind=target_kind and status in ('queued','waiting','running');
  if op.id is not null then
    if op.payload <> target_payload then raise exception 'Another request is already in progress'; end if;
    update public.network_operations set next_attempt_at=now() where id=op.id and status<>'running';
    return op.id;
  end if;
  insert into public.network_operations(account_id,access_point_id,created_by,kind,payload)
    values(ap.account_id,ap.id,(select auth.uid()),target_kind,target_payload) returning id into op.id;
  return op.id;
end;
$$;
revoke all on function public.enqueue_network_operation(uuid,text,jsonb) from public,anon;
grant execute on function public.enqueue_network_operation(uuid,text,jsonb) to authenticated;

create function public.claim_network_operation(target_operation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op public.network_operations%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Network workers require server credentials'; end if;
  select * into op from public.network_operations where id=target_operation_id for update skip locked;
  if op.id is null or op.status in ('succeeded','failed') or op.next_attempt_at>now()
    or (op.status='running' and op.lease_until>now()) then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(op.account_id::text,1));
  if exists(select 1 from public.network_operations n where n.account_id=op.account_id and n.id<>op.id
    and n.status='running' and n.lease_until>now()) then return null; end if;
  if not exists(select 1 from public.accounts a join public.account_memberships m on m.account_id=a.id
    where a.id=op.account_id and a.status='active' and m.user_id=op.created_by and m.role='owner' and m.status='active') then
    update public.network_operations set status='failed',message='Account access is no longer active.' where id=op.id; return null;
  end if;
  update public.network_operations set status='running',lease_id=gen_random_uuid(),lease_until=now()+interval '5 minutes',
    attempts=attempts+1,updated_at=now() where id=op.id returning * into op;
  return to_jsonb(op);
end;
$$;
revoke all on function public.claim_network_operation(uuid) from public,anon,authenticated;
grant execute on function public.claim_network_operation(uuid) to service_role;
notify pgrst, 'reload schema';

create or replace function private.is_account_member(target_account_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
   where m.account_id=target_account_id and m.user_id=(select auth.uid()) and m.status='active' and a.status='active');
$$;
create or replace function private.is_account_owner(target_account_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
   where m.account_id=target_account_id and m.user_id=(select auth.uid()) and m.role='owner' and m.status='active' and a.status='active');
$$;
notify pgrst,'reload schema';

create function public.search_account_transactions(
  target_search text,target_status text,target_from timestamptz,target_to timestamptz,target_offset integer
) returns setof public.account_transactions language plpgsql stable security definer set search_path='' as $$
declare owner_account uuid;
begin
 select m.account_id into owner_account from public.account_memberships m
   where m.user_id=(select auth.uid()) and (select private.is_account_owner(m.account_id));
 if owner_account is null then raise exception 'Only an owner can read transactions'; end if;
 if char_length(target_search)>100 or target_offset not between 0 and 1000000
   or target_status not in ('','created','pending','succeeded','failed','expired') then raise exception 'Invalid transaction filters'; end if;
 return query select t.* from public.account_transactions t where t.account_id=owner_account
   and (target_status='' or t.status=target_status)
   and (target_from is null or t.created_at>=target_from)
   and (target_to is null or t.created_at<target_to)
   and (target_search='' or strpos(lower(coalesce(t.reference,'')||' '||t.description||' '||coalesce(t.counterparty,'')),lower(target_search))>0)
   order by t.created_at desc,t.id desc offset target_offset limit 51;
end;
$$;
revoke all on function public.search_account_transactions(text,text,timestamptz,timestamptz,integer) from public,anon;
grant execute on function public.search_account_transactions(text,text,timestamptz,timestamptz,integer) to authenticated;
notify pgrst,'reload schema';
