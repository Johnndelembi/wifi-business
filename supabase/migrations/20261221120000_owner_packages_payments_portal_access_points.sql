alter table public.accounts
  add column public_portal_id uuid not null default gen_random_uuid();

create unique index accounts_public_portal_id_uidx on public.accounts (public_portal_id);

create table public.voucher_packages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  price_tzs integer not null check (price_tzs between 100 and 5000000),
  duration_minutes integer not null check (duration_minutes between 1 and 525600),
  device_limit integer not null default 1 check (device_limit between 1 and 20),
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, id)
);

create index voucher_packages_public_idx
  on public.voucher_packages (account_id, status, price_tzs);

create trigger voucher_packages_set_updated_at
  before update on public.voucher_packages
  for each row execute function private.set_updated_at();

create table public.portal_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  welcome_title text not null default 'Welcome to the WiFi',
  welcome_message text not null default 'Choose a package to get online.',
  background_colour text not null default '#0D1B2A' check (background_colour ~ '^#[0-9A-Fa-f]{6}$'),
  button_colour text not null default '#F59E2A' check (button_colour ~ '^#[0-9A-Fa-f]{6}$'),
  show_packages boolean not null default true,
  published_welcome_title text,
  published_welcome_message text,
  published_background_colour text check (published_background_colour is null or published_background_colour ~ '^#[0-9A-Fa-f]{6}$'),
  published_button_colour text check (published_button_colour is null or published_button_colour ~ '^#[0-9A-Fa-f]{6}$'),
  published_show_packages boolean,
  published boolean not null default false,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  check (char_length(btrim(welcome_title)) between 1 and 70),
  check (char_length(welcome_message) <= 280),
  check (published_welcome_title is null or char_length(btrim(published_welcome_title)) between 1 and 70),
  check (published_welcome_message is null or char_length(published_welcome_message) <= 280)
);

create trigger portal_settings_set_updated_at
  before update on public.portal_settings
  for each row execute function private.set_updated_at();

create function private.create_default_portal_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.portal_settings (account_id) values (new.id);
  return new;
end;
$$;

revoke all on function private.create_default_portal_settings() from public, anon, authenticated;

create trigger accounts_create_default_portal_settings
  after insert on public.accounts
  for each row execute function private.create_default_portal_settings();

insert into public.portal_settings (account_id)
select a.id from public.accounts a
on conflict (account_id) do nothing;

create table public.guest_device_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  token_hash bytea not null unique,
  access_point_reference text,
  device_reference text,
  state text not null default 'checkout' check (state in ('checkout', 'paid', 'access_pending', 'online', 'expired')),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  controller_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, id)
);

create table public.guest_checkout_rate_limits (
  account_id uuid not null references public.accounts (id) on delete cascade,
  key_hash text not null,
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0),
  primary key (account_id, key_hash),
  check (key_hash = 'global' or key_hash ~ '^[0-9a-f]{64}$')
);

create index guest_checkout_rate_limits_cleanup_idx
  on public.guest_checkout_rate_limits (account_id, window_started_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  package_id uuid,
  package_name_snapshot text not null,
  duration_minutes_snapshot integer not null check (duration_minutes_snapshot > 0),
  amount_tzs integer not null check (amount_tzs between 100 and 5000000),
  provider_fee_tzs integer not null default 0 check (provider_fee_tzs between 0 and amount_tzs),
  currency text not null default 'TZS' check (currency = 'TZS'),
  customer_phone text not null,
  reference text not null unique,
  provider_collection_id text unique,
  provider_mode text not null check (provider_mode in ('test', 'live')),
  status text not null default 'created' check (status in ('created', 'pending', 'succeeded', 'failed', 'expired')),
  failure_code text,
  device_session_id uuid,
  created_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, id),
  foreign key (account_id, package_id)
    references public.voucher_packages (account_id, id),
  foreign key (account_id, device_session_id)
    references public.guest_device_sessions (account_id, id)
);

create index payments_account_created_idx on public.payments (account_id, created_at desc);
create index payments_agent_created_idx on public.payments (account_id, created_by, created_at desc);

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function private.set_updated_at();

create table public.access_points (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  serial_number text not null check (serial_number ~ '^[A-Za-z0-9-]{8,64}$'),
  model text not null default 'EAP110' check (model = 'EAP110'),
  device_key_ciphertext text not null,
  hardware_version text,
  status text not null default 'registered'
    check (status in ('registered', 'connected', 'offline', 'needs_attention')),
  controller_site_id text,
  controller_device_id text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (serial_number),
  unique (account_id, id)
);

create index access_points_account_created_idx
  on public.access_points (account_id, created_at desc);

create trigger access_points_set_updated_at
  before update on public.access_points
  for each row execute function private.set_updated_at();

create table public.device_access_authorizations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  payment_id uuid not null,
  device_session_id uuid not null,
  status text not null default 'pending_controller' check (status in ('pending_controller', 'online', 'failed')),
  payment_webhook_event_id text not null,
  controller_reference text,
  created_at timestamptz not null default now(),
  controller_confirmed_at timestamptz,
  unique (payment_id),
  foreign key (account_id, payment_id) references public.payments (account_id, id) on delete cascade,
  foreign key (account_id, device_session_id)
    references public.guest_device_sessions (account_id, id) on delete cascade
);

create table public.nurupay_webhook_events (
  event_id text primary key,
  event_type text not null,
  provider_collection_id text not null,
  reference text not null,
  amount_tzs integer not null,
  provider_fee_tzs integer not null check (provider_fee_tzs between 0 and amount_tzs),
  currency text not null,
  provider_mode text not null check (provider_mode in ('test', 'live')),
  processed_at timestamptz not null default now()
);

create function public.confirm_device_access(
  target_authorization_id uuid,
  target_controller_reference text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  authorization_row public.device_access_authorizations%rowtype;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Controller confirmation requires server credentials';
  end if;

  select * into authorization_row
  from public.device_access_authorizations a
  where a.id = target_authorization_id
  for update;
  if authorization_row.id is null then
    raise exception 'Device authorization was not found';
  end if;
  if not exists (
    select 1
    from public.payments p
    join public.nurupay_webhook_events e on e.event_id = authorization_row.payment_webhook_event_id
    where p.id = authorization_row.payment_id
      and p.account_id = authorization_row.account_id
      and p.status = 'succeeded'
      and e.event_type = 'collection.succeeded'
  ) then
    raise exception 'Verified successful payment is required before controller access';
  end if;
  if authorization_row.status = 'online' then
    return true;
  end if;
  if authorization_row.status <> 'pending_controller' then
    raise exception 'Device authorization is not waiting for a controller';
  end if;

  update public.device_access_authorizations
  set status = 'online',
      controller_reference = target_controller_reference,
      controller_confirmed_at = now()
  where id = authorization_row.id;

  update public.guest_device_sessions
  set state = 'online', controller_confirmed_at = now()
  where id = authorization_row.device_session_id and account_id = authorization_row.account_id;

  return true;
end;
$$;

revoke all on function public.confirm_device_access(uuid, text)
  from public, anon, authenticated;
grant execute on function public.confirm_device_access(uuid, text)
  to service_role;

create view public.account_transactions with (security_invoker = true) as
  select
    p.id,
    p.account_id,
    'payment'::text as transaction_type,
    p.amount_tzs,
    p.provider_fee_tzs,
    p.status,
    p.created_at,
    p.package_name_snapshot as description,
    p.customer_phone as counterparty,
    p.reference
  from public.payments p;

grant select on public.account_transactions to authenticated;
grant select on public.accounts, public.voucher_packages, public.portal_settings to service_role;

alter table public.voucher_packages enable row level security;
alter table public.portal_settings enable row level security;
alter table public.guest_device_sessions enable row level security;
alter table public.guest_checkout_rate_limits enable row level security;
alter table public.payments enable row level security;
alter table public.access_points enable row level security;
alter table public.device_access_authorizations enable row level security;
alter table public.nurupay_webhook_events enable row level security;

revoke all on public.voucher_packages, public.portal_settings, public.guest_device_sessions,
  public.guest_checkout_rate_limits,
  public.payments, public.access_points,
  public.device_access_authorizations, public.nurupay_webhook_events
  from anon, authenticated;

grant select, insert, update on public.voucher_packages to authenticated;
grant select on public.portal_settings to authenticated;
grant select (id, account_id, serial_number, model, hardware_version, status,
  controller_site_id, controller_device_id, last_seen_at, created_at, updated_at)
  on public.access_points to authenticated;
grant select on public.payments, public.device_access_authorizations to authenticated;
grant all on public.guest_device_sessions, public.payments, public.access_points,
  public.guest_checkout_rate_limits,
  public.device_access_authorizations, public.nurupay_webhook_events
  to service_role;

create function public.reserve_public_checkout_attempt(
  target_account_id uuid,
  target_phone_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  global_attempt_count integer;
  phone_attempt_count integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Public checkout rate limiting requires server credentials';
  end if;
  if target_phone_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Public checkout rate key is invalid';
  end if;

  delete from public.guest_checkout_rate_limits r
  where r.account_id = target_account_id
    and r.window_started_at < now() - interval '1 day';

  insert into public.guest_checkout_rate_limits (account_id, key_hash, window_started_at, attempt_count)
  values (target_account_id, 'global', now(), 1)
  on conflict (account_id, key_hash) do update
  set window_started_at = case
        when public.guest_checkout_rate_limits.window_started_at <= now() - interval '1 minute' then now()
        else public.guest_checkout_rate_limits.window_started_at
      end,
      attempt_count = case
        when public.guest_checkout_rate_limits.window_started_at <= now() - interval '1 minute' then 1
        else public.guest_checkout_rate_limits.attempt_count + 1
      end
  returning attempt_count into global_attempt_count;
  if global_attempt_count > 120 then
    return false;
  end if;

  insert into public.guest_checkout_rate_limits (account_id, key_hash, window_started_at, attempt_count)
  values (target_account_id, target_phone_hash, now(), 1)
  on conflict (account_id, key_hash) do update
  set window_started_at = case
        when public.guest_checkout_rate_limits.window_started_at <= now() - interval '5 minutes' then now()
        else public.guest_checkout_rate_limits.window_started_at
      end,
      attempt_count = case
        when public.guest_checkout_rate_limits.window_started_at <= now() - interval '5 minutes' then 1
        else public.guest_checkout_rate_limits.attempt_count + 1
      end
  returning attempt_count into phone_attempt_count;
  return phone_attempt_count <= 5;
end;
$$;

revoke all on function public.reserve_public_checkout_attempt(uuid, text)
  from public, anon, authenticated;
grant execute on function public.reserve_public_checkout_attempt(uuid, text)
  to service_role;

create policy "Members can read active packages and owners can read all packages"
  on public.voucher_packages for select to authenticated
  using (
    (select private.is_account_owner(account_id))
    or (status = 'active' and (select private.is_account_member(account_id)))
  );

create policy "Owners can create packages"
  on public.voucher_packages for insert to authenticated
  with check ((select private.is_account_owner(account_id)));

create policy "Owners can update packages"
  on public.voucher_packages for update to authenticated
  using ((select private.is_account_owner(account_id)))
  with check ((select private.is_account_owner(account_id)));

create policy "Owners can read their access points"
  on public.access_points for select to authenticated
  using ((select private.is_account_owner(account_id)));

create policy "Owners can read their portal settings"
  on public.portal_settings for select to authenticated
  using ((select private.is_account_owner(account_id)));

create policy "Owners can edit their portal settings"
  on public.portal_settings for update to authenticated
  using ((select private.is_account_owner(account_id)))
  with check ((select private.is_account_owner(account_id)));

revoke update on public.portal_settings from authenticated;

create function public.save_owner_portal(
  target_account_id uuid,
  target_welcome_title text,
  target_welcome_message text,
  target_background_colour text,
  target_button_colour text,
  target_show_packages boolean,
  target_action text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_account_owner(target_account_id)) then
    raise exception 'Only the account owner can edit the captive portal';
  end if;
  if target_action not in ('save', 'publish', 'unpublish') then
    raise exception 'Portal action is invalid';
  end if;

  if target_action = 'publish' then
    update public.portal_settings
    set welcome_title = target_welcome_title,
        welcome_message = target_welcome_message,
        background_colour = target_background_colour,
        button_colour = target_button_colour,
        show_packages = target_show_packages,
        published_welcome_title = target_welcome_title,
        published_welcome_message = target_welcome_message,
        published_background_colour = target_background_colour,
        published_button_colour = target_button_colour,
        published_show_packages = target_show_packages,
        published = true,
        published_at = now()
    where account_id = target_account_id;
  elsif target_action = 'unpublish' then
    update public.portal_settings
    set welcome_title = target_welcome_title,
        welcome_message = target_welcome_message,
        background_colour = target_background_colour,
        button_colour = target_button_colour,
        show_packages = target_show_packages,
        published = false,
        published_at = null
    where account_id = target_account_id;
  else
    update public.portal_settings
    set welcome_title = target_welcome_title,
        welcome_message = target_welcome_message,
        background_colour = target_background_colour,
        button_colour = target_button_colour,
        show_packages = target_show_packages
    where account_id = target_account_id;
  end if;

  if not found then
    raise exception 'Captive portal settings were not found';
  end if;
  return true;
end;
$$;

revoke all on function public.save_owner_portal(uuid, text, text, text, text, boolean, text)
  from public, anon;
grant execute on function public.save_owner_portal(uuid, text, text, text, text, boolean, text)
  to authenticated;

create policy "Owners and agents see permitted account payments"
  on public.payments for select to authenticated
  using (
    (select private.is_account_owner(account_id))
    or (created_by = (select auth.uid()) and (select private.is_account_member(account_id)))
  );

create policy "Owners can read account access authorizations"
  on public.device_access_authorizations for select to authenticated
  using ((select private.is_account_owner(account_id)));

create function public.apply_nurupay_webhook(
  target_event_id text,
  target_event_type text,
  target_payment_id uuid,
  target_collection_id text,
  target_reference text,
  target_amount_tzs integer,
  target_provider_fee_tzs integer,
  target_currency text,
  target_provider_mode text,
  target_failure_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment public.payments%rowtype;
  inserted_event_count integer;
  final_status text;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Webhook processing requires server credentials';
  end if;

  if target_event_type not in ('collection.succeeded', 'collection.failed', 'collection.expired') then
    raise exception 'Unsupported NuruPay event type';
  end if;
  if target_currency <> 'TZS' or target_provider_fee_tzs < 0 or target_provider_fee_tzs > target_amount_tzs then
    raise exception 'Payment currency or fee is invalid';
  end if;

  insert into public.nurupay_webhook_events (
    event_id, event_type, provider_collection_id, reference, amount_tzs,
    provider_fee_tzs, currency, provider_mode
  ) values (
    target_event_id, target_event_type, target_collection_id, target_reference, target_amount_tzs,
    target_provider_fee_tzs, target_currency, target_provider_mode
  ) on conflict (event_id) do nothing;
  get diagnostics inserted_event_count = row_count;
  if inserted_event_count = 0 then
    return true;
  end if;

  select * into payment
  from public.payments p
  where (p.provider_collection_id is null or p.provider_collection_id = target_collection_id)
    and p.reference = target_reference
    and p.id = target_payment_id
  for update;

  if payment.id is null
    or payment.amount_tzs <> target_amount_tzs
    or payment.currency <> target_currency
    or payment.provider_mode <> target_provider_mode then
    raise exception 'NuruPay event does not match a HashiNet payment';
  end if;

  final_status := split_part(target_event_type, '.', 2);
  if payment.status in ('succeeded', 'failed', 'expired') and payment.status <> final_status then
    raise exception 'NuruPay sent a conflicting final payment status';
  end if;

  update public.payments p
  set provider_collection_id = target_collection_id,
      status = final_status,
      provider_fee_tzs = target_provider_fee_tzs,
      failure_code = case when final_status = 'failed' then target_failure_code else null end,
      paid_at = case when final_status = 'succeeded' then coalesce(p.paid_at, now()) else p.paid_at end
  where p.id = payment.id;

  if final_status = 'succeeded' and payment.status <> 'succeeded' then
    if payment.device_session_id is not null then
      insert into public.device_access_authorizations (
        account_id, payment_id, device_session_id, payment_webhook_event_id
      ) values (
        payment.account_id, payment.id, payment.device_session_id, target_event_id
      ) on conflict (payment_id) do nothing;

      update public.guest_device_sessions
      set state = 'access_pending'
      where id = payment.device_session_id and account_id = payment.account_id;
    end if;
  end if;

  if final_status in ('failed', 'expired') and payment.device_session_id is not null then
    update public.guest_device_sessions
    set state = 'expired'
    where id = payment.device_session_id and account_id = payment.account_id;
  end if;

  return true;
end;
$$;

revoke all on function public.apply_nurupay_webhook(text, text, uuid, text, text, integer, integer, text, text, text)
  from public, anon, authenticated;
grant execute on function public.apply_nurupay_webhook(text, text, uuid, text, text, integer, integer, text, text, text)
  to service_role;
