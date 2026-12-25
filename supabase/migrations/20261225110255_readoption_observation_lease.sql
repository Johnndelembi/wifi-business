create or replace function public.prepare_access_point_readoption(
  target_access_point_id uuid,target_account_id uuid,target_user_id uuid,
  target_controller_site_id text,target_controller_mac text,
  target_username_ciphertext text,target_password_ciphertext text,target_inform_confirmed boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype; requested timestamptz;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  if not exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
    where m.account_id=target_account_id and m.user_id=target_user_id and m.role='owner'
      and m.status='active' and a.status='active') then raise exception 'Only the account owner can reconnect APs';end if;
  if target_inform_confirmed is distinct from true or target_username_ciphertext is null
    or target_password_ciphertext is null or octet_length(target_username_ciphertext) not between 1 and 4096
    or octet_length(target_password_ciphertext) not between 1 and 4096 then
    raise exception 'Confirm the Inform address and provide the current encrypted AP admin login';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id and account_id=target_account_id for update;
  if ap.id is null or ap.removed_at is not null or ap.adoption_confirmed_at is null
    or ap.controller_mac is null or ap.controller_site_id is null
    or ap.controller_mac is distinct from target_controller_mac
    or ap.controller_site_id is distinct from target_controller_site_id
    or (ap.registered_mac is not null and ap.registered_mac<>ap.controller_mac)
    or not exists(select 1 from public.account_network_sites s where s.account_id=ap.account_id
      and s.controller_site_id=ap.controller_site_id) then
    raise exception 'The previously confirmed AP and account site must match';end if;
  if exists(select 1 from public.network_operations n where n.account_id=ap.account_id
      and n.status='running' and n.lease_until>now())
    or (ap.readoption_requested_at is not null and ap.adoption_started_at is not null
      and exists(select 1 from public.network_operations n where n.access_point_id=ap.id
        and n.kind='onboard' and n.status in ('queued','waiting')))
    or exists(select 1 from private.guest_controller_leases l join public.guest_device_sessions s on s.id=l.session_id
      where s.account_id=ap.account_id and s.omada_site_id=ap.controller_site_id
        and s.access_point_reference=ap.controller_mac and l.expires_at>now()) then return false;end if;
  update public.network_operations set status='failed',message='Superseded by owner-confirmed AP reconnect.',
    lease_until=null,updated_at=now() where access_point_id=ap.id and kind<>'refresh_clients'
      and (status in ('queued','waiting') or (status='running' and coalesce(lease_until,now())<=now()));
  update private.access_point_readoption_attempts set superseded_at=now()
    where access_point_id=ap.id and confirmed_at is null and superseded_at is null;
  requested:=clock_timestamp();
  insert into private.access_point_readoption_attempts(account_id,access_point_id,requested_by,
    controller_site_id,controller_mac,requested_at,previous_adoption_started_at,previous_adoption_confirmed_at)
    values(ap.account_id,ap.id,target_user_id,ap.controller_site_id,ap.controller_mac,requested,
      ap.adoption_started_at,ap.adoption_confirmed_at);
  update public.access_points set readoption_requested_at=requested,adoption_started_at=null,
    adoption_username_ciphertext=target_username_ciphertext,adoption_password_ciphertext=target_password_ciphertext,
    inform_confirmed_at=now(),portal_applied_at=null,portal_applied_url=null,provisioning_error=null,
    status='registered',setup_state='searching',updated_at=now() where id=ap.id;
  return true;
end;$$;
notify pgrst, 'reload schema';
