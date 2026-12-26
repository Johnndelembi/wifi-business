-- Complimentary access is a distinct entitlement, never a payment or voucher.
create table public.free_time_settings (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  enabled boolean not null default false,
  duration_minutes integer not null default 30 check(duration_minutes between 1 and 10080),
  audience text not null default 'new_only'
    check(audience in ('new_only','every_24_hours','returning_after_days')),
  repeat_days integer not null default 7 check(repeat_days between 1 and 365),
  updated_at timestamptz not null default now()
);
create trigger free_time_settings_updated_at before update on public.free_time_settings
  for each row execute function private.set_updated_at();
alter table public.free_time_settings enable row level security;
revoke all on public.free_time_settings from public,anon,authenticated;
grant select,insert,update on public.free_time_settings to authenticated;
grant all on public.free_time_settings to service_role;
create policy "Owners read free time settings" on public.free_time_settings for select to authenticated
  using((select private.is_account_owner(account_id)));
create policy "Owners create free time settings" on public.free_time_settings for insert to authenticated
  with check((select private.is_account_owner(account_id)));
create policy "Owners update free time settings" on public.free_time_settings for update to authenticated
  using((select private.is_account_owner(account_id)))
  with check((select private.is_account_owner(account_id)));

create table public.free_time_claims (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  device_session_id uuid not null unique,
  device_mac text not null,
  site_id text not null,
  duration_minutes_snapshot integer not null check(duration_minutes_snapshot between 1 and 10080),
  speed_limit_mbps_snapshot integer,
  data_limit_mb_snapshot integer,
  claimed_at timestamptz not null default now(),
  unique(account_id,id),
  foreign key(account_id,device_session_id)
    references public.guest_device_sessions(account_id,id) on delete cascade
);
create index free_time_claims_device_idx on public.free_time_claims(account_id,device_mac,claimed_at desc);
create index guest_sessions_device_confirmed_idx on public.guest_device_sessions
  (account_id,device_reference,controller_confirmed_at,id)
  where controller_confirmed_at is not null;
alter table public.free_time_claims enable row level security;
revoke all on public.free_time_claims from public,anon,authenticated;
grant select on public.free_time_claims to authenticated;
grant all on public.free_time_claims to service_role;
create policy "Owners read free time claims" on public.free_time_claims for select to authenticated
  using((select private.is_account_owner(account_id)));

alter table public.guest_device_sessions drop constraint guest_device_sessions_access_method_check;
alter table public.guest_device_sessions add constraint guest_device_sessions_access_method_check
  check(access_method in ('payment','voucher','binding','free_time'));
alter table public.device_access_authorizations add column free_time_claim_id uuid unique;
alter table public.device_access_authorizations add constraint authorization_free_time_claim_fk
  foreign key(account_id,free_time_claim_id) references public.free_time_claims(account_id,id);
alter table public.device_access_authorizations drop constraint authorization_entitlement_check;
alter table public.device_access_authorizations add constraint authorization_entitlement_check check(
  num_nonnulls(payment_id,voucher_id,binding_id,free_time_claim_id)=1
  and ((payment_id is not null and payment_webhook_event_id is not null)
       or (payment_id is null and payment_webhook_event_id is null)));

-- The server may display an offer using this read, but the claim function repeats the check under a lock.
create function public.available_free_time(target_account_id uuid,target_site_id text,target_client_mac text,
  target_ap_mac text,target_ssid_name text)
returns integer language plpgsql security definer set search_path='' as $$
declare offer public.free_time_settings%rowtype; last_claim timestamptz; has_history boolean;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Free time eligibility requires server credentials';end if;
  select * into offer from public.free_time_settings where account_id=target_account_id and enabled;
  if offer.account_id is null or target_client_mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
    or not exists(select 1 from public.accounts where id=target_account_id and status='active')
    or not exists(select 1 from public.portal_settings where account_id=target_account_id and published)
    or not exists(select 1 from public.access_points where account_id=target_account_id
      and controller_site_id=target_site_id and controller_mac=target_ap_mac and ssid_name=target_ssid_name
      and status='connected' and adoption_confirmed_at is not null and portal_applied_at is not null
      and removed_at is null) then return null;end if;
  if exists(select 1 from public.guest_device_sessions s join public.device_access_authorizations a
    on a.device_session_id=s.id and a.account_id=s.account_id
    where s.account_id=target_account_id and s.device_reference=target_client_mac
      and a.revocation_requested_at is null
      and ((a.status='online' and a.access_expires_at>now())
        or (a.status='pending_controller' and (a.access_expires_at>now()
          or (a.access_expires_at is null and a.created_at>now()-interval '10 minutes')))))
    then return null;end if;
  select exists(select 1 from public.guest_device_sessions s where s.account_id=target_account_id
    and s.device_reference=target_client_mac and s.controller_confirmed_at is not null) into has_history;
  if offer.audience='new_only' and has_history then return null;end if;
  if offer.audience='returning_after_days' and not has_history then return null;end if;
  select max(c.claimed_at) into last_claim from public.free_time_claims c
    join public.guest_device_sessions s on s.id=c.device_session_id and s.account_id=c.account_id
    where c.account_id=target_account_id and c.device_mac=target_client_mac
      and s.controller_confirmed_at is not null;
  if last_claim is not null and
    (offer.audience='new_only' or now()<last_claim +
      case when offer.audience='every_24_hours' then interval '24 hours'
        else make_interval(days=>offer.repeat_days) end) then return null;end if;
  return offer.duration_minutes;
end;$$;
revoke all on function public.available_free_time(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.available_free_time(uuid,text,text,text,text) to service_role;

create function public.claim_free_time(target_account_id uuid,target_token_hash bytea,
  target_client_mac text,target_ap_mac text,target_client_ip inet,target_ssid_name text,
  target_radio_id smallint,target_site_id text,target_timestamp_ms bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare existing public.guest_device_sessions%rowtype; session_id uuid; claim_id uuid; minutes integer;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Free time claims require server credentials';end if;
  if target_token_hash is null or octet_length(target_token_hash)<>32
    or target_client_mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
    or target_client_ip is null or target_radio_id not in (0,1)
    or target_timestamp_ms is null or target_timestamp_ms<=0 then
    raise exception 'Invalid free time device context';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text||':'||target_client_mac,71));
  select * into existing from public.guest_device_sessions where token_hash=target_token_hash for update;
  if existing.id is not null then
    if existing.account_id=target_account_id and existing.access_method='free_time'
      and existing.device_reference=target_client_mac and existing.omada_site_id=target_site_id
      and existing.access_point_reference=target_ap_mac then return existing.id;end if;
    raise exception 'Free time token belongs to a different claim';
  end if;
  minutes:=public.available_free_time(target_account_id,target_site_id,target_client_mac,target_ap_mac,target_ssid_name);
  if minutes is null then raise exception 'Free time is not available for this device';end if;
  insert into public.guest_device_sessions(account_id,token_hash,access_method,device_reference,
    access_point_reference,omada_client_ip,omada_ssid_name,omada_radio_id,omada_site_id,
    omada_timestamp_ms,state,expires_at)
  values(target_account_id,target_token_hash,'free_time',target_client_mac,target_ap_mac,target_client_ip,
    target_ssid_name,target_radio_id,target_site_id,target_timestamp_ms,'access_pending',
    now()+interval '10 minutes') returning id into session_id;
  insert into public.free_time_claims(account_id,device_session_id,device_mac,site_id,duration_minutes_snapshot)
    values(target_account_id,session_id,target_client_mac,target_site_id,minutes) returning id into claim_id;
  insert into public.device_access_authorizations(account_id,device_session_id,free_time_claim_id)
    values(target_account_id,session_id,claim_id);
  return session_id;
end;$$;
revoke all on function public.claim_free_time(uuid,bytea,text,text,inet,text,smallint,text,bigint)
  from public,anon,authenticated;
grant execute on function public.claim_free_time(uuid,bytea,text,text,inet,text,smallint,text,bigint)
  to service_role;

-- The public wrappers introduced by AP removal still own AP locking and service-role admission.
create or replace function private.claim_device_access_attempt(target_authorization_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare grant_row public.device_access_authorizations%rowtype; minutes integer;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Controller access attempts require server credentials';end if;
  select * into grant_row from public.device_access_authorizations where id=target_authorization_id for update;
  if grant_row.id is null or grant_row.status<>'pending_controller' or grant_row.revocation_requested_at is not null
    or grant_row.controller_attempted_at>now()-interval '30 seconds' then return false;end if;
  if grant_row.voucher_id is not null then
    select duration_minutes_snapshot into minutes from public.vouchers where id=grant_row.voucher_id
      and account_id=grant_row.account_id and status='redeeming';
  elsif grant_row.binding_id is not null then
    select duration_minutes_snapshot into minutes from public.device_bindings where id=grant_row.binding_id
      and account_id=grant_row.account_id and device_session_id=grant_row.device_session_id
      and approved_at is not null and approved_by is not null;
  elsif grant_row.free_time_claim_id is not null then
    select duration_minutes_snapshot into minutes from public.free_time_claims where id=grant_row.free_time_claim_id
      and account_id=grant_row.account_id and device_session_id=grant_row.device_session_id
      and (grant_row.access_expires_at is not null or claimed_at>now()-interval '10 minutes');
  else
    select p.duration_minutes_snapshot into minutes from public.payments p
      join public.nurupay_webhook_events e on e.event_id=grant_row.payment_webhook_event_id
      where p.id=grant_row.payment_id and p.account_id=grant_row.account_id
        and p.status='succeeded' and e.event_type='collection.succeeded';
  end if;
  if grant_row.free_time_claim_id is not null and
    (minutes is null or grant_row.access_expires_at<=now()) then
    update public.device_access_authorizations set status='failed' where id=grant_row.id;
    update public.guest_device_sessions set state='expired'
      where id=grant_row.device_session_id and account_id=grant_row.account_id;
    return false;
  end if;
  if minutes is null or grant_row.access_expires_at<=now() then return false;end if;
  update public.device_access_authorizations set controller_attempted_at=now(),
    access_expires_at=coalesce(access_expires_at,now()+make_interval(mins=>minutes))
    where id=target_authorization_id;
  update public.guest_device_sessions s set access_expires_at=a.access_expires_at,
    expires_at=greatest(s.expires_at,a.access_expires_at)
    from public.device_access_authorizations a where a.id=target_authorization_id and s.id=a.device_session_id;
  return true;
end;$$;

create or replace function private.confirm_device_access(target_authorization_id uuid,target_controller_reference text)
returns boolean language plpgsql security definer set search_path='' as $$
declare grant_row public.device_access_authorizations%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Controller confirmation requires server credentials';end if;
  if nullif(btrim(target_controller_reference),'') is null then raise exception 'Controller confirmation is required';end if;
  select * into grant_row from public.device_access_authorizations where id=target_authorization_id for update;
  if grant_row.id is null then raise exception 'Access authorization was not found';end if;
  if grant_row.revocation_requested_at is not null then raise exception 'Access revocation has been requested';end if;
  if grant_row.status='online' then return true;end if;
  if grant_row.status<>'pending_controller' or grant_row.access_expires_at is null
    or grant_row.access_expires_at<=now() then raise exception 'Access authorization is not ready';end if;
  if grant_row.voucher_id is not null then
    update public.vouchers set status='used',used_at=coalesce(used_at,now())
      where id=grant_row.voucher_id and account_id=grant_row.account_id
      and device_session_id=grant_row.device_session_id and status='redeeming';
    if not found then raise exception 'An unused reserved voucher is required';end if;
  elsif grant_row.binding_id is not null then
    if not exists(select 1 from public.device_bindings b where b.id=grant_row.binding_id
      and b.account_id=grant_row.account_id and b.device_session_id=grant_row.device_session_id
      and b.approved_at is not null and b.approved_by is not null)
      then raise exception 'Owner authorization is required';end if;
  elsif grant_row.free_time_claim_id is not null then
    if not exists(select 1 from public.free_time_claims c where c.id=grant_row.free_time_claim_id
      and c.account_id=grant_row.account_id and c.device_session_id=grant_row.device_session_id)
      then raise exception 'A reserved free time claim is required';end if;
  elsif not exists(select 1 from public.payments p join public.nurupay_webhook_events e
    on e.event_id=grant_row.payment_webhook_event_id where p.id=grant_row.payment_id
      and p.account_id=grant_row.account_id and p.status='succeeded' and e.event_type='collection.succeeded')
    then raise exception 'Verified successful payment is required';end if;
  update public.device_access_authorizations set status='online',controller_reference=target_controller_reference,
    controller_confirmed_at=now() where id=grant_row.id;
  update public.guest_device_sessions set state='online',controller_confirmed_at=now(),
    controller_online=true,controller_seen_at=now(),access_expires_at=grant_row.access_expires_at,
    expires_at=greatest(expires_at,grant_row.access_expires_at)
    where id=grant_row.device_session_id and account_id=grant_row.account_id;
  return true;
end;$$;

create or replace view public.account_device_sessions with (security_invoker=true) as
select s.id,s.account_id,s.device_reference,s.access_point_reference,s.omada_site_id,
  s.omada_ssid_name,s.access_method,s.created_at,s.controller_confirmed_at,s.access_expires_at,
  case when a.controller_cutoff_confirmed_at is not null and a.revocation_reason='owner' then 'unauthenticated'
    when a.revocation_requested_at is not null and a.controller_cutoff_confirmed_at is null
      and a.revocation_reason='owner' then 'revocation_pending'
    when s.access_expires_at<=now() then 'expired' else s.state end as state,
  coalesce(v.package_name_snapshot,p.package_name_snapshot,b.package_name_snapshot,
    case when c.id is not null then 'Free time' end) as package_name,
  coalesce(v.duration_minutes_snapshot,p.duration_minutes_snapshot,b.duration_minutes_snapshot,
    c.duration_minutes_snapshot) as duration_minutes,
  ap.name as access_point_name,
  case when s.state='online' and s.access_expires_at>now() and s.controller_online
      and s.controller_seen_at>now()-interval '2 minutes' then 'online'
    when s.controller_confirmed_at is not null and not s.controller_online
      and s.controller_seen_at>now()-interval '2 minutes' then 'offline' else 'unknown' end as connection_state,
  case when s.state='online' and s.access_expires_at>now() and s.controller_online
      and s.controller_seen_at>now()-interval '2 minutes' then s.controller_rssi_dbm else null end as signal_dbm,
  s.controller_last_seen_at as last_seen_at,s.controller_seen_at as connection_checked_at,
  a.controller_revoked_at,a.revocation_requested_at,a.revocation_reason,a.revocation_error,
  a.controller_cutoff_confirmed_at
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id=s.id and a.account_id=s.account_id
left join public.vouchers v on v.id=a.voucher_id and v.account_id=s.account_id
left join public.payments p on p.id=a.payment_id and p.account_id=s.account_id
left join public.device_bindings b on b.id=a.binding_id and b.account_id=s.account_id
left join public.free_time_claims c on c.id=a.free_time_claim_id and c.account_id=s.account_id
left join public.access_points ap on ap.account_id=s.account_id and ap.controller_site_id=s.omada_site_id
  and ap.controller_mac=s.access_point_reference;
