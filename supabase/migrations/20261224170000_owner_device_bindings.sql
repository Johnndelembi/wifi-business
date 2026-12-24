create table public.device_bindings (
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references public.accounts(id) on delete cascade,
 access_point_id uuid not null,
 package_id uuid not null,
 device_mac text not null check(device_mac ~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'),
 device_ip inet not null check(family(device_ip)=4 and masklen(device_ip)=32),
 package_name_snapshot text not null,
 duration_minutes_snapshot integer not null,
 price_tzs_snapshot integer not null,
 speed_limit_mbps_snapshot integer,
 data_limit_mb_snapshot integer,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 approved_by uuid references public.profiles(id),
 approved_at timestamptz,
 device_session_id uuid unique,
 unique(account_id,id),
 foreign key(account_id,access_point_id) references public.access_points(account_id,id),
 foreign key(account_id,package_id) references public.voucher_packages(account_id,id),
 foreign key(account_id,device_session_id) references public.guest_device_sessions(account_id,id),
 check((approved_at is null and approved_by is null and device_session_id is null) or
   (approved_at is not null and approved_by is not null and device_session_id is not null))
);
create unique index device_bindings_draft_idx on public.device_bindings(account_id,access_point_id,device_mac) where approved_at is null;
alter table public.device_bindings enable row level security;
revoke all on public.device_bindings from public,anon,authenticated;
grant select on public.device_bindings to authenticated;
grant all on public.device_bindings to service_role;
create policy "Owners read their device bindings" on public.device_bindings for select to authenticated
 using((select private.is_account_owner(account_id)));
alter table public.guest_device_sessions drop constraint guest_device_sessions_access_method_check;
alter table public.guest_device_sessions add constraint guest_device_sessions_access_method_check check(access_method in ('payment','voucher','binding'));
alter table public.device_access_authorizations add column binding_id uuid,
 add constraint authorization_binding_fk foreign key(account_id,binding_id) references public.device_bindings(account_id,id);
alter table public.device_access_authorizations drop constraint authorization_entitlement_check;
alter table public.device_access_authorizations add constraint authorization_entitlement_check check(
 num_nonnulls(payment_id,voucher_id,binding_id)=1 and ((payment_id is not null and payment_webhook_event_id is not null) or
 (payment_id is null and payment_webhook_event_id is null)));

create function public.save_device_binding(target_access_point_id uuid,target_package_id uuid,target_mac text,target_ip inet)
returns uuid language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype; package public.voucher_packages%rowtype; binding uuid;
begin
 select * into ap from public.access_points where id=target_access_point_id;
 if ap.id is null or not (select private.is_account_owner(ap.account_id)) then raise exception 'Only the account owner can bind this device';end if;
 select * into package from public.voucher_packages where id=target_package_id and account_id=ap.account_id and status='active';
 if package.id is null or target_mac is null or target_mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
   or target_ip is null or family(target_ip)<>4 or masklen(target_ip)<>32
   then raise exception 'A valid device and account package are required';end if;
 insert into public.device_bindings(account_id,access_point_id,package_id,device_mac,device_ip,
  package_name_snapshot,duration_minutes_snapshot,price_tzs_snapshot,speed_limit_mbps_snapshot,data_limit_mb_snapshot,created_by)
 values(ap.account_id,ap.id,package.id,target_mac,target_ip,package.name,package.duration_minutes,package.price_tzs,
  package.speed_limit_mbps,package.data_limit_mb,(select auth.uid()))
 on conflict(account_id,access_point_id,device_mac) where approved_at is null do update
 set device_ip=excluded.device_ip,package_id=excluded.package_id,package_name_snapshot=excluded.package_name_snapshot,
  duration_minutes_snapshot=excluded.duration_minutes_snapshot,price_tzs_snapshot=excluded.price_tzs_snapshot,
  speed_limit_mbps_snapshot=excluded.speed_limit_mbps_snapshot,data_limit_mb_snapshot=excluded.data_limit_mb_snapshot
 returning id into binding;
 return binding;
end;$$;

create function public.activate_device_binding(target_binding_id uuid,target_radio_id smallint)
returns uuid language plpgsql security definer set search_path='' as $$
declare binding public.device_bindings%rowtype; ap public.access_points%rowtype; session_id uuid;
begin
 select * into binding from public.device_bindings where id=target_binding_id for update;
 if binding.id is null or not (select private.is_account_owner(binding.account_id)) then raise exception 'Only the account owner can authorize this binding';end if;
 if binding.device_session_id is not null then return binding.device_session_id;end if;
 select * into ap from public.access_points where id=binding.access_point_id and account_id=binding.account_id;
 if ap.status<>'connected' or ap.adoption_confirmed_at is null or ap.portal_applied_at is null or ap.controller_mac is null
  or ap.controller_site_id is null or target_radio_id is null or target_radio_id not in (0,1)
  then raise exception 'The access point is not ready';end if;
 if not exists(select 1 from public.voucher_packages where id=binding.package_id and account_id=binding.account_id and status='active')
  then raise exception 'The package is no longer active';end if;
 insert into public.guest_device_sessions(account_id,token_hash,access_method,device_reference,access_point_reference,
  omada_client_ip,omada_ssid_name,omada_radio_id,omada_site_id,omada_timestamp_ms,state)
 values(binding.account_id,decode(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'hex'),'binding',binding.device_mac,ap.controller_mac,
  binding.device_ip,ap.ssid_name,target_radio_id,ap.controller_site_id,(extract(epoch from now())*1000)::bigint,'access_pending') returning id into session_id;
 update public.device_bindings set approved_by=(select auth.uid()),approved_at=now(),device_session_id=session_id where id=binding.id;
 insert into public.device_access_authorizations(account_id,device_session_id,binding_id)
 values(binding.account_id,session_id,binding.id);
 return session_id;
end;$$;
revoke all on function public.save_device_binding(uuid,uuid,text,inet),public.activate_device_binding(uuid,smallint) from public,anon;
grant execute on function public.save_device_binding(uuid,uuid,text,inet),public.activate_device_binding(uuid,smallint) to authenticated;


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
  elsif grant_row.binding_id is not null then
    select b.duration_minutes_snapshot into minutes from public.device_bindings b
      where b.id=grant_row.binding_id and b.account_id=grant_row.account_id and b.device_session_id=grant_row.device_session_id
        and b.approved_at is not null and b.approved_by is not null;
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
  elsif grant_row.binding_id is not null then
    if not exists(select 1 from public.device_bindings b where b.id=grant_row.binding_id and b.account_id=grant_row.account_id
      and b.device_session_id=grant_row.device_session_id and b.approved_at is not null and b.approved_by is not null)
      then raise exception 'Owner authorization is required';end if;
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
  a.controller_revoked_at, a.revocation_requested_at, a.revocation_reason, a.revocation_error
from public.guest_device_sessions s
left join public.device_access_authorizations a on a.device_session_id = s.id and a.account_id = s.account_id
left join public.vouchers v on v.id = a.voucher_id and v.account_id = s.account_id
left join public.payments p on p.id = a.payment_id and p.account_id = s.account_id
left join public.device_bindings b on b.id=a.binding_id and b.account_id=s.account_id
left join public.access_points ap on ap.account_id = s.account_id and ap.controller_site_id = s.omada_site_id
  and ap.controller_mac = s.access_point_reference;

create view public.account_device_bindings with(security_invoker=true) as
select b.*,ap.name as access_point_name,s.state as session_state,s.connection_state,s.access_expires_at,
 s.controller_confirmed_at,s.signal_dbm,s.controller_revoked_at
from public.device_bindings b join public.access_points ap on ap.id=b.access_point_id and ap.account_id=b.account_id
left join public.account_device_sessions s on s.id=b.device_session_id and s.account_id=b.account_id;
grant select on public.account_device_bindings to authenticated;
