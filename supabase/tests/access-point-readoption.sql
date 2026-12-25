-- Disposable fixtures: reconnect preserves ownership/history and requires a fresh authenticated attempt.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('82000000-0000-4000-8000-000000000001','readoption-owner@example.invalid','{"name":"Reconnect owner"}'),
 ('82000000-0000-4000-8000-000000000002','readoption-other@example.invalid','{"name":"Other reconnect owner"}');
select set_config('request.jwt.claim.sub','82000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.readoption_account',(select account_id::text from public.account_memberships
 where user_id='82000000-0000-4000-8000-000000000001'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email)
 values('82000000-0000-4000-8000-000000000003',current_setting('test.readoption_account')::uuid,
 '82000000-0000-4000-8000-000000000001','readoption-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data)
 values('82000000-0000-4000-8000-000000000003','readoption-agent@example.invalid','{"name":"Reconnect agent"}');
insert into public.account_network_sites(account_id,controller_site_id,status)
 values(current_setting('test.readoption_account')::uuid,'fixture-readoption-site','ready');
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,
 controller_site_id,controller_mac,adoption_started_at,adoption_confirmed_at,setup_state,portal_applied_at)
 values('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,'READOPTIONFIXTURE01',
 'AA:00:00:00:00:82','Reconnect AP','Reconnect Guest','connected','fixture-readoption-site','AA:00:00:00:00:82',
 '2026-12-20T00:00:00Z','2026-12-20T00:01:00Z','adopted',now());
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
 values('82000000-0000-4000-8000-000000000005',current_setting('test.readoption_account')::uuid,'Reconnect package',500,10);
select set_config('test.readoption_binding',public.save_device_binding('82000000-0000-4000-8000-000000000004',
 '82000000-0000-4000-8000-000000000005','10:00:00:00:00:82','192.0.2.82')::text,false);
select set_config('test.readoption_session',public.activate_device_binding(current_setting('test.readoption_binding')::uuid,0::smallint)::text,false);

do $$ declare bad_user uuid; bad_mac text; bad_site text; token uuid;begin
 foreach bad_user in array array['82000000-0000-4000-8000-000000000002'::uuid,'82000000-0000-4000-8000-000000000003'::uuid] loop
  begin
   perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
    bad_user,'fixture-readoption-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',true);
   raise exception 'TEST: Other owner or agent prepared reconnect';
  exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 end loop;
 foreach bad_mac in array array['AA:00:00:00:00:83',null] loop
  begin
   perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
    '82000000-0000-4000-8000-000000000001','fixture-readoption-site',bad_mac,'fixture-user-ciphertext','fixture-password-ciphertext',true);
   raise exception 'TEST: Reconnect changed confirmed MAC';
  exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 end loop;
 begin
  perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','foreign-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',true);
  raise exception 'TEST: Reconnect moved controller site';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin
  perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82',null,null,true);
  raise exception 'TEST: Reconnect reused cleared AP credentials';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin
  perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',false);
  raise exception 'TEST: Reconnect skipped owner Inform confirmation';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 token:=public.claim_guest_controller_operation(current_setting('test.readoption_session')::uuid,'authorize');
 if token is null then raise exception 'Reconnect fixture guest lease refused';end if;
 if public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',true)
   then raise exception 'Reconnect overlapped live guest operation';end if;
 perform public.release_guest_controller_operation(current_setting('test.readoption_session')::uuid,token);
end;$$;

insert into public.network_operations(id,account_id,access_point_id,created_by,kind,status,lease_until)
 values('82000000-0000-4000-8000-000000000006',current_setting('test.readoption_account')::uuid,
 '82000000-0000-4000-8000-000000000004','82000000-0000-4000-8000-000000000001','sync','running',now()+interval '1 minute');
do $$ begin
 if public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
  '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',true)
  then raise exception 'Reconnect overlapped live network mutation';end if;
 if exists(select 1 from private.access_point_readoption_attempts) then raise exception 'Refused reconnect left a usable attempt';end if;
end;$$;
update public.network_operations set status='waiting',lease_until=null where id='82000000-0000-4000-8000-000000000006';
select public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
 '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','fixture-user-ciphertext','fixture-password-ciphertext',true);
select set_config('test.readoption_request',(select readoption_requested_at::text from public.access_points
 where id='82000000-0000-4000-8000-000000000004'),false);
do $$ declare grant_id uuid;begin
 if not exists(select 1 from public.access_points where id='82000000-0000-4000-8000-000000000004'
   and controller_mac='AA:00:00:00:00:82' and controller_site_id='fixture-readoption-site'
   and adoption_confirmed_at='2026-12-20T00:01:00Z' and adoption_started_at is null and portal_applied_at is null)
   then raise exception 'Reconnect changed historical identity or reused confirmation';end if;
 if not exists(select 1 from private.access_point_readoption_attempts where access_point_id='82000000-0000-4000-8000-000000000004'
   and requested_by='82000000-0000-4000-8000-000000000001' and started_at is null and confirmed_at is null
   and previous_adoption_started_at='2026-12-20T00:00:00Z' and previous_adoption_confirmed_at='2026-12-20T00:01:00Z')
   then raise exception 'Reconnect omitted fresh owner provenance';end if;
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.readoption_session')::uuid;
 if public.claim_guest_controller_operation(current_setting('test.readoption_session')::uuid,'authorize') is not null
   or public.claim_device_access_attempt(grant_id) or public.confirm_device_access(grant_id,'fixture-stale-reconnect') then
   raise exception 'Unconfirmed reconnect admitted guest access';end if;
 if (select status from public.network_operations where id='82000000-0000-4000-8000-000000000006')<>'failed'
   then raise exception 'Reconnect retained old queued mutation';end if;
end;$$;
select set_config('test.readoption_job',public.enqueue_network_operation('82000000-0000-4000-8000-000000000004','onboard','{}')::text,false);
select set_config('test.readoption_lease',public.claim_network_operation(current_setting('test.readoption_job')::uuid)->>'lease_id',false);
do $$ begin
 if public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,
   current_setting('test.readoption_lease')::uuid,'confirmed') then raise exception 'Old receipt confirmed before fresh command';end if;
 if public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,gen_random_uuid(),'started')
   then raise exception 'Wrong worker lease started reconnect';end if;
 if not public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,
   current_setting('test.readoption_lease')::uuid,'started') then raise exception 'Fresh reconnect command could not be persisted';end if;
 if public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,
   current_setting('test.readoption_lease')::uuid,'started') then raise exception 'Reconnect duplicated command persistence';end if;
 if public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','changed-user','changed-password',true)
   then raise exception 'In-flight reconnect replaced credentials';end if;
end;$$;
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
do $$ begin
 begin perform public.remove_access_point('82000000-0000-4000-8000-000000000004');raise exception 'TEST: In-flight reconnect was removed';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin perform public.prepare_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   '82000000-0000-4000-8000-000000000001','fixture-readoption-site','AA:00:00:00:00:82','forged-user','forged-password',true);
   raise exception 'TEST: Browser replaced reconnect credentials';exception when insufficient_privilege then null;end;
 begin perform * from private.access_point_readoption_attempts;raise exception 'TEST: Browser read private reconnect provenance';
 exception when insufficient_privilege then null;end;
 begin perform adoption_password_ciphertext from public.access_points;raise exception 'TEST: Browser read encrypted reconnect credentials';
 exception when insufficient_privilege then null;end;
end;$$;
reset role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ begin
 if not public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,
   current_setting('test.readoption_lease')::uuid,'confirmed') then raise exception 'Fresh reconnect confirmation refused';end if;
 if not exists(select 1 from private.access_point_readoption_attempts where access_point_id='82000000-0000-4000-8000-000000000004'
   and started_at is not null and confirmed_at is not null) then raise exception 'Reconnect confirmation was not journaled';end if;
 if not exists(select 1 from public.access_points where id='82000000-0000-4000-8000-000000000004' and readoption_requested_at is null
   and adoption_confirmed_at='2026-12-20T00:01:00Z' and controller_mac='AA:00:00:00:00:82'
   and adoption_username_ciphertext is null and adoption_password_ciphertext is null)
   then raise exception 'Reconnect discarded history or retained credentials';end if;
 if public.advance_access_point_readoption('82000000-0000-4000-8000-000000000004',current_setting('test.readoption_account')::uuid,
   current_setting('test.readoption_request')::timestamptz,current_setting('test.readoption_job')::uuid,
   current_setting('test.readoption_lease')::uuid,'confirmed') then raise exception 'Consumed reconnect receipt was reused';end if;
end;$$;
rollback;
