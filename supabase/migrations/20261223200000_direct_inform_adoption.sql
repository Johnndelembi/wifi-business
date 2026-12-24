-- Replace the Device Key runtime without discarding existing encrypted setup data.
create table private.retired_ap_onboarding (
  access_point_id uuid primary key references public.access_points(id) on delete cascade,
  device_key_ciphertext text not null,
  controller_operation_id text,
  retired_at timestamptz not null default now()
);
revoke all on private.retired_ap_onboarding from public, anon, authenticated;
insert into private.retired_ap_onboarding(access_point_id,device_key_ciphertext,controller_operation_id)
select id,device_key_ciphertext,controller_operation_id from public.access_points;

alter table public.access_points
  drop column device_key_ciphertext,
  drop column controller_operation_id,
  add column registered_mac text check (registered_mac ~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'),
  add column inform_confirmed_at timestamptz,
  add column adoption_username_ciphertext text,
  add column adoption_password_ciphertext text,
  add column adoption_started_at timestamptz,
  add column adoption_confirmed_at timestamptz,
  add column serial_verified_at timestamptz,
  add column setup_state text not null default 'awaiting_inform'
    check (setup_state in ('awaiting_inform','searching','needs_mac','needs_credentials','adopting','adopted','failed')),
  add constraint access_points_adoption_credentials_pair check (
    (adoption_username_ciphertext is null) = (adoption_password_ciphertext is null)
  );
update public.access_points set registered_mac=upper(controller_mac),
  adoption_confirmed_at=coalesce(last_seen_at,updated_at),setup_state='adopted'
where controller_mac is not null;
create unique index access_points_registered_mac_uidx on public.access_points(registered_mac)
where registered_mac is not null;
grant select(registered_mac,inform_confirmed_at,adoption_started_at,adoption_confirmed_at,serial_verified_at,setup_state)
  on public.access_points to authenticated;

-- A queued legacy import must not turn into an implicit direct adoption command.
update public.network_operations set status='failed', lease_until=null,
  message='AP setup changed. Add the sticker MAC and confirm the Controller Inform setting to continue.',
  updated_at=now()
where kind in ('onboard','sync') and status in ('queued','waiting','running');
update public.access_points set provisioning_error=null, status='registered'
where controller_mac is null;

-- Server-only registration serializes against the existing account worker lease.
create function public.register_inform_access_point(
  target_account_id uuid,target_user_id uuid,target_serial text,target_mac text,
  target_name text,target_ssid text
) returns uuid language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required'; end if;
  if not exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
    where m.account_id=target_account_id and m.user_id=target_user_id and m.role='owner'
      and m.status='active' and a.status='active') then raise exception 'Only the account owner can register APs'; end if;
  if target_serial is null or target_serial !~ '^[A-Z0-9]{8,64}$'
    or (target_mac is not null and (target_mac !~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'
      or target_mac='00:00:00:00:00:00' or (get_byte(decode(replace(target_mac,':',''),'hex'),0) & 1)<>0))
    or target_name is null or char_length(btrim(target_name)) not between 1 and 80
    or target_ssid is null or octet_length(target_ssid) not between 1 and 32
    or target_ssid ~ '[[:cntrl:]]' then raise exception 'Invalid AP registration'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where serial_number=target_serial for update;
  if ap.id is not null and ap.account_id<>target_account_id then raise exception 'Device already registered'; end if;
  if exists(select 1 from public.access_points where registered_mac=target_mac and id is distinct from ap.id)
    then raise exception 'Device already registered'; end if;
  if ap.id is not null then
    if exists(select 1 from public.network_operations where access_point_id=ap.id
      and ((status='running' and lease_until>now())
        or (kind='onboard' and status in ('queued','waiting') and ap.adoption_started_at is not null)))
      then raise exception 'AP setup is already in progress'; end if;
    if target_mac is not null and ap.controller_mac is not null and upper(ap.controller_mac)<>target_mac
      then raise exception 'A verified AP identity cannot be changed'; end if;
    if target_mac is not null and ap.registered_mac is distinct from target_mac and ap.adoption_started_at is not null
      then raise exception 'An attempted AP identity cannot be changed'; end if;
    update public.access_points set registered_mac=coalesce(target_mac,registered_mac),name=btrim(target_name),ssid_name=target_ssid,
      portal_applied_at=case when ssid_name<>target_ssid then null else portal_applied_at end,
      provisioning_error=null where id=ap.id;
    return ap.id;
  end if;
  insert into public.access_points(account_id,serial_number,registered_mac,name,ssid_name)
    values(target_account_id,target_serial,target_mac,btrim(target_name),target_ssid) returning id into ap.id;
  return ap.id;
end; $$;
revoke all on function public.register_inform_access_point(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.register_inform_access_point(uuid,uuid,text,text,text,text) to service_role;

-- Encrypt credentials in the server route; the database never returns them to a browser.
-- Existing running/waiting jobs retain the original credentials and attempt timestamp.
create function public.prepare_inform_adoption(
  target_access_point_id uuid,target_account_id uuid,target_user_id uuid,
  target_username_ciphertext text,target_password_ciphertext text,target_inform_confirmed boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required'; end if;
  if not exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
    where m.account_id=target_account_id and m.user_id=target_user_id and m.role='owner'
      and m.status='active' and a.status='active') then raise exception 'Only the account owner can connect APs'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id and account_id=target_account_id for update;
  if ap.id is null then raise exception 'Register the AP first'; end if;
  if ap.controller_mac is not null then return true; end if;
  if exists(select 1 from public.network_operations where access_point_id=ap.id
    and ((status='running' and lease_until>now())
      or (kind='onboard' and status in ('queued','waiting') and ap.adoption_started_at is not null)))
    then return false; end if;
  if target_username_ciphertext is null or target_password_ciphertext is null then
    if ap.inform_confirmed_at is null and coalesce(target_inform_confirmed,false)<>true
      then raise exception 'Confirm the Controller Inform setting'; end if;
  else
    if octet_length(target_username_ciphertext)>4096 or octet_length(target_password_ciphertext)>4096
      then raise exception 'Invalid encrypted credentials'; end if;
    update public.access_points set adoption_username_ciphertext=target_username_ciphertext,
      adoption_password_ciphertext=target_password_ciphertext where id=ap.id;
  end if;
  update public.access_points set inform_confirmed_at=now(),provisioning_error=null,status='registered',
    setup_state='searching' where id=ap.id;
  return true;
end; $$;
revoke all on function public.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) to service_role;
notify pgrst,'reload schema';
