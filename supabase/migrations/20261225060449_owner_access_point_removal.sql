-- Removal retains controller identity and sales history so unfinished cutoffs can complete.
alter table public.access_points
  add column removed_at timestamptz,
  add column removed_by uuid references auth.users(id) on delete set null;
grant select(removed_at,removed_by) on public.access_points to authenticated;
create index access_points_active_account_idx on public.access_points(account_id) where removed_at is null;

-- All removal/grant/job admission uses account -> AP -> entitlement/job lock order.
create function private.lock_session_access_point(target_session_id uuid,target_require_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype; ap public.access_points%rowtype;
begin
  select * into session from public.guest_device_sessions where id=target_session_id;
  if session.id is null then return false;end if;
  perform pg_advisory_xact_lock(hashtextextended(session.account_id::text,1));
  select * into ap from public.access_points where account_id=session.account_id
    and controller_site_id=session.omada_site_id and controller_mac=session.access_point_reference
    and ssid_name=session.omada_ssid_name for update;
  return ap.id is not null and (not target_require_active or ap.removed_at is null);
end;$$;
revoke all on function private.lock_session_access_point(uuid,boolean) from public,anon,authenticated,service_role;

create function public.remove_access_point(target_access_point_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  select * into ap from public.access_points where id=target_access_point_id;
  if ap.id is null or not (select private.is_account_owner(ap.account_id)) then
    raise exception 'Only the account owner can remove this access point';end if;
  perform pg_advisory_xact_lock(hashtextextended(ap.account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id for update;
  if ap.removed_at is not null then return true;end if;
  if exists(select 1 from public.network_operations n where n.access_point_id=ap.id
      and n.kind<>'refresh_clients' and n.status='running' and n.lease_until>now())
    or (ap.adoption_started_at is not null and ap.adoption_confirmed_at is null
      and (ap.setup_state='adopting' or exists(select 1 from public.network_operations n
        where n.access_point_id=ap.id and n.kind='onboard' and n.status in ('queued','waiting')))) then
    raise exception 'An access-point operation is in progress. Wait for it to finish, then retry.';end if;
  if exists(select 1 from private.guest_controller_leases l join public.guest_device_sessions s on s.id=l.session_id
    where s.account_id=ap.account_id and s.omada_site_id=ap.controller_site_id
      and s.access_point_reference=ap.controller_mac and l.expires_at>now()) then
    raise exception 'An access-point operation is in progress. Wait for it to finish, then retry.';end if;
  update public.network_operations set status='failed',message='Access point removed by its owner.',
    lease_until=null,updated_at=now() where access_point_id=ap.id and kind<>'refresh_clients'
      and (status in ('queued','waiting') or (status='running' and coalesce(lease_until,now())<=now()));
  update public.device_access_authorizations a set revocation_requested_at=coalesce(a.revocation_requested_at,now()),
    revocation_reason=coalesce(a.revocation_reason,'owner'),revocation_error=null
    from public.guest_device_sessions s where s.id=a.device_session_id and s.account_id=ap.account_id
      and s.omada_site_id=ap.controller_site_id and s.access_point_reference=ap.controller_mac
      and a.controller_cutoff_confirmed_at is null;
  update public.access_points set removed_at=now(),removed_by=(select auth.uid()),
    adoption_username_ciphertext=null,adoption_password_ciphertext=null,updated_at=now() where id=ap.id;
  return true;
end;$$;
revoke all on function public.remove_access_point(uuid) from public,anon;
grant execute on function public.remove_access_point(uuid) to authenticated;

-- Preserve the established validation and ownership rules behind guarded RPC boundaries.
alter function public.register_inform_access_point(uuid,uuid,text,text,text,text) set schema private;
revoke all on function private.register_inform_access_point(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
create function public.register_inform_access_point(target_account_id uuid,target_user_id uuid,target_serial text,target_mac text,target_name text,target_ssid text)
returns uuid language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype; registered_id uuid;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  select * into ap from public.access_points where serial_number=target_serial for update;
  registered_id:=private.register_inform_access_point(target_account_id,target_user_id,target_serial,target_mac,target_name,target_ssid);
  if ap.removed_at is not null then
    update public.access_points set removed_at=null,removed_by=null,portal_applied_at=null,portal_applied_url=null
      where id=registered_id and account_id=target_account_id;
  end if;
  return registered_id;
end;$$;
revoke all on function public.register_inform_access_point(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.register_inform_access_point(uuid,uuid,text,text,text,text) to service_role;

alter function public.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) set schema private;
revoke all on function private.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated,service_role;
create function public.prepare_inform_adoption(target_access_point_id uuid,target_account_id uuid,target_user_id uuid,
  target_username_ciphertext text,target_password_ciphertext text,target_inform_confirmed boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  if not exists(select 1 from public.access_points where id=target_access_point_id and account_id=target_account_id and removed_at is null)
    then raise exception 'Register the access point first';end if;
  return private.prepare_inform_adoption(target_access_point_id,target_account_id,target_user_id,target_username_ciphertext,target_password_ciphertext,target_inform_confirmed);
end;$$;
revoke all on function public.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.prepare_inform_adoption(uuid,uuid,uuid,text,text,boolean) to service_role;

alter function public.enqueue_network_operation(uuid,text,jsonb) set schema private;
revoke all on function private.enqueue_network_operation(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.enqueue_network_operation(target_access_point_id uuid,target_kind text,target_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  select * into ap from public.access_points where id=target_access_point_id;
  if ap.id is null or not (select private.is_account_owner(ap.account_id)) then raise exception 'Only the owner can manage this AP';end if;
  perform pg_advisory_xact_lock(hashtextextended(ap.account_id::text,1));
  select * into ap from public.access_points where id=target_access_point_id for update;
  if ap.removed_at is not null and target_kind<>'refresh_clients' then raise exception 'This access point has been removed';end if;
  return private.enqueue_network_operation(target_access_point_id,target_kind,target_payload);
end;$$;
revoke all on function public.enqueue_network_operation(uuid,text,jsonb) from public,anon;
grant execute on function public.enqueue_network_operation(uuid,text,jsonb) to authenticated;

create or replace function public.claim_network_operation(target_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare op public.network_operations%rowtype; ap public.access_points%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Network workers require server credentials';end if;
  select * into op from public.network_operations where id=target_operation_id;
  if op.id is null then return null;end if;
  perform pg_advisory_xact_lock(hashtextextended(op.account_id::text,1));
  select * into ap from public.access_points where id=op.access_point_id and account_id=op.account_id for update;
  select * into op from public.network_operations where id=target_operation_id for update skip locked;
  if op.id is null or op.status in ('succeeded','failed') or op.next_attempt_at>now()
    or (op.status='running' and op.lease_until>now()) then return null;end if;
  if ap.id is null or (ap.removed_at is not null and op.kind<>'refresh_clients') then
    update public.network_operations set status='failed',message='Access point removed by its owner.',lease_until=null,updated_at=now()
      where id=op.id;return null;end if;
  if exists(select 1 from public.network_operations n where n.account_id=op.account_id and n.id<>op.id
    and n.status='running' and n.lease_until>now()) then return null;end if;
  if not exists(select 1 from public.accounts a join public.account_memberships m on m.account_id=a.id
    where a.id=op.account_id and a.status='active' and m.user_id=op.created_by and m.role='owner' and m.status='active') then
    update public.network_operations set status='failed',message='Account access is no longer active.' where id=op.id;return null;end if;
  update public.network_operations set status='running',lease_id=gen_random_uuid(),lease_until=now()+interval '5 minutes',
    attempts=attempts+1,updated_at=now() where id=op.id returning * into op;
  return to_jsonb(op);
end;$$;

alter function public.claim_guest_controller_operation(uuid,text) set schema private;
revoke all on function private.claim_guest_controller_operation(uuid,text) from public,anon,authenticated,service_role;
create function public.claim_guest_controller_operation(target_device_session_id uuid,target_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Server credentials required';end if;
  if target_kind not in ('authorize','revoke') then raise exception 'Invalid controller operation';end if;
  if not private.lock_session_access_point(target_device_session_id,target_kind='authorize') then return null;end if;
  return private.claim_guest_controller_operation(target_device_session_id,target_kind);
end;$$;
revoke all on function public.claim_guest_controller_operation(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_guest_controller_operation(uuid,text) to service_role;

alter function public.claim_device_access_attempt(uuid) set schema private;
revoke all on function private.claim_device_access_attempt(uuid) from public,anon,authenticated,service_role;
create function public.claim_device_access_attempt(target_authorization_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare session_id uuid;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Controller access attempts require server credentials';end if;
  select device_session_id into session_id from public.device_access_authorizations where id=target_authorization_id;
  if not private.lock_session_access_point(session_id,true) then return false;end if;
  return private.claim_device_access_attempt(target_authorization_id);
end;$$;
revoke all on function public.claim_device_access_attempt(uuid) from public,anon,authenticated;
grant execute on function public.claim_device_access_attempt(uuid) to service_role;

alter function public.confirm_device_access(uuid,text) set schema private;
revoke all on function private.confirm_device_access(uuid,text) from public,anon,authenticated,service_role;
create function public.confirm_device_access(target_authorization_id uuid,target_controller_reference text)
returns boolean language plpgsql security definer set search_path='' as $$
declare session_id uuid;
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Controller confirmation requires server credentials';end if;
  select device_session_id into session_id from public.device_access_authorizations where id=target_authorization_id;
  if not private.lock_session_access_point(session_id,true) then return false;end if;
  return private.confirm_device_access(target_authorization_id,target_controller_reference);
end;$$;
revoke all on function public.confirm_device_access(uuid,text) from public,anon,authenticated;
grant execute on function public.confirm_device_access(uuid,text) to service_role;

alter function public.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint) set schema private;
revoke all on function private.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint) from public,anon,authenticated,service_role;
create function public.redeem_voucher(target_account_id uuid,target_code_digest text,target_token_hash bytea,
  target_client_mac text,target_ap_mac text,target_client_ip inet,target_ssid_name text,target_radio_id smallint,target_site_id text,target_timestamp_ms bigint)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then raise exception 'Voucher redemption requires server credentials';end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text,1));
  if not exists(select 1 from public.access_points where account_id=target_account_id and controller_mac=target_ap_mac
    and controller_site_id=target_site_id and ssid_name=target_ssid_name and removed_at is null) then
    raise exception 'This WiFi access point is not ready';end if;
  return private.redeem_voucher(target_account_id,target_code_digest,target_token_hash,target_client_mac,target_ap_mac,
    target_client_ip,target_ssid_name,target_radio_id,target_site_id,target_timestamp_ms);
end;$$;
revoke all on function public.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint) from public,anon,authenticated;
grant execute on function public.redeem_voucher(uuid,text,bytea,text,text,inet,text,smallint,text,bigint) to service_role;

alter function public.save_device_binding(uuid,uuid,text,inet) set schema private;
revoke all on function private.save_device_binding(uuid,uuid,text,inet) from public,anon,authenticated,service_role;
create function public.save_device_binding(target_access_point_id uuid,target_package_id uuid,target_mac text,target_ip inet)
returns uuid language plpgsql security definer set search_path='' as $$
declare ap public.access_points%rowtype;
begin
  select * into ap from public.access_points where id=target_access_point_id;
  if ap.id is null or not (select private.is_account_owner(ap.account_id)) then raise exception 'Only the account owner can bind this device';end if;
  perform pg_advisory_xact_lock(hashtextextended(ap.account_id::text,1));
  if not exists(select 1 from public.access_points where id=ap.id and removed_at is null) then raise exception 'This access point has been removed';end if;
  return private.save_device_binding(target_access_point_id,target_package_id,target_mac,target_ip);
end;$$;
revoke all on function public.save_device_binding(uuid,uuid,text,inet) from public,anon;
grant execute on function public.save_device_binding(uuid,uuid,text,inet) to authenticated;

alter function public.activate_device_binding(uuid,smallint) set schema private;
revoke all on function private.activate_device_binding(uuid,smallint) from public,anon,authenticated,service_role;
create function public.activate_device_binding(target_binding_id uuid,target_radio_id smallint)
returns uuid language plpgsql security definer set search_path='' as $$
declare binding public.device_bindings%rowtype;
begin
  select * into binding from public.device_bindings where id=target_binding_id;
  if binding.id is null or not (select private.is_account_owner(binding.account_id)) then raise exception 'Only the account owner can authorize this binding';end if;
  perform pg_advisory_xact_lock(hashtextextended(binding.account_id::text,1));
  if not exists(select 1 from public.access_points where id=binding.access_point_id and account_id=binding.account_id and removed_at is null)
    then raise exception 'This access point has been removed';end if;
  return private.activate_device_binding(target_binding_id,target_radio_id);
end;$$;
revoke all on function public.activate_device_binding(uuid,smallint) from public,anon;
grant execute on function public.activate_device_binding(uuid,smallint) to authenticated;

-- New checkout records cannot be admitted after removal; admitted attempts may still settle.
create function private.guard_removed_access_point_checkout()
returns trigger language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype;
begin
  if tg_table_name='guest_device_sessions' then session:=new;
  else select * into session from public.guest_device_sessions where id=new.device_session_id and account_id=new.account_id;end if;
  if session.id is not null then
    perform pg_advisory_xact_lock(hashtextextended(session.account_id::text,1));
    if exists(select 1 from public.access_points where account_id=session.account_id and controller_site_id=session.omada_site_id
      and controller_mac=session.access_point_reference and removed_at is not null) then
      raise exception 'This access point has been removed';end if;
  end if;
  return new;
end;$$;
revoke all on function private.guard_removed_access_point_checkout() from public,anon,authenticated,service_role;
create trigger guard_removed_access_point_session before insert on public.guest_device_sessions
  for each row execute function private.guard_removed_access_point_checkout();
create trigger guard_removed_access_point_payment before insert on public.payments
  for each row execute function private.guard_removed_access_point_checkout();

-- A late verified webhook still records real payment; it cannot authorize a removed AP.
create function private.stop_removed_access_point_authorization()
returns trigger language plpgsql security definer set search_path='' as $$
declare session public.guest_device_sessions%rowtype;
begin
  select * into session from public.guest_device_sessions where id=new.device_session_id and account_id=new.account_id;
  if session.id is not null then
    perform pg_advisory_xact_lock(hashtextextended(session.account_id::text,1));
    if exists(select 1 from public.access_points where account_id=session.account_id and controller_site_id=session.omada_site_id
      and controller_mac=session.access_point_reference and removed_at is not null) then
      if new.payment_id is null then raise exception 'This access point has been removed';end if;
      new.revocation_requested_at:=now();new.revocation_reason:='owner';
    end if;
  end if;
  return new;
end;$$;
revoke all on function private.stop_removed_access_point_authorization() from public,anon,authenticated,service_role;
create trigger stop_removed_access_point_authorization before insert on public.device_access_authorizations
  for each row execute function private.stop_removed_access_point_authorization();

alter function public.owner_overview() set schema private;
revoke all on function private.owner_overview() from public,anon,authenticated,service_role;
create function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare overview jsonb; owner_account uuid;
begin
  overview:=private.owner_overview();
  select account_id into owner_account from public.account_memberships where user_id=(select auth.uid()) and role='owner' and status='active';
  return overview || jsonb_build_object(
    'accessPoints',(select count(*) from public.access_points where account_id=owner_account and removed_at is null),
    'connectedAccessPoints',(select count(*) from public.access_points where account_id=owner_account and removed_at is null and status='connected'));
end;$$;
revoke all on function public.owner_overview() from public,anon;
grant execute on function public.owner_overview() to authenticated;
notify pgrst,'reload schema';
