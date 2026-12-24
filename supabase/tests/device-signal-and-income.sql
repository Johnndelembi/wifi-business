begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('80000000-0000-4000-8000-000000000001','fixture-signal-owner@example.invalid','{"name":"Fixture signal owner"}');
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.signal_account',(select account_id::text from public.account_memberships where user_id='80000000-0000-4000-8000-000000000001'),false);
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
 values('80000000-0000-4000-8000-000000000002',current_setting('test.signal_account')::uuid,'Fixture signal package',1000,60);
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
 values('80000000-0000-4000-8000-000000000003',current_setting('test.signal_account')::uuid,'FIXTURE-SIGNAL-01','AA:00:00:00:00:08','Fixture signal AP','Fixture Guest','connected','fixture-signal-site','AA:00:00:00:00:08',now(),now(),'adopted');
update public.portal_settings set published=true where account_id=current_setting('test.signal_account')::uuid;
select public.issue_voucher_batch(current_setting('test.signal_account')::uuid,
 '80000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000002',
 jsonb_build_array(jsonb_build_object('digest',repeat('7',64),'ciphertext',repeat('x',80)),
 jsonb_build_object('digest',repeat('8',64),'ciphertext',repeat('x',80)),jsonb_build_object('digest',repeat('9',64),'ciphertext',repeat('x',80))));
do $$ begin
 if (public.owner_overview()->>'todayIncomeTzs')::bigint<>0 then raise exception 'Unused vouchers counted as income'; end if;
end;$$;
select set_config('test.signal_session',public.redeem_voucher(current_setting('test.signal_account')::uuid,repeat('7',64),decode(repeat('7',64),'hex'),
 '10:00:00:00:00:08','AA:00:00:00:00:08','192.0.2.8'::inet,'Fixture Guest',0::smallint,'fixture-signal-site',1)::text,false);
do $$ declare grant_id uuid; begin
 if (public.owner_overview()->>'todayIncomeTzs')::bigint<>0 then raise exception 'Pending activation counted as income'; end if;
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.signal_session')::uuid;
 perform public.claim_device_access_attempt(grant_id);
 perform public.confirm_device_access(grant_id,'fixture-signal-controller');
 perform public.confirm_device_access(grant_id,'fixture-signal-controller');
 if (public.owner_overview()->>'todayVoucherIncomeTzs')::bigint<>1000 then raise exception 'Voucher activation missing or double-counted'; end if;
end;$$;
-- Package edits cannot rewrite the value of an already-issued voucher.
update public.voucher_packages set price_tzs=1500 where id='80000000-0000-4000-8000-000000000002';
insert into public.payments(account_id,package_id,package_name_snapshot,duration_minutes_snapshot,amount_tzs,customer_phone,reference,provider_mode,status,paid_at) values
 (current_setting('test.signal_account')::uuid,'80000000-0000-4000-8000-000000000002','Fixture live',60,500,'0700000101','fixture-signal-live','live','succeeded',now()),
 (current_setting('test.signal_account')::uuid,'80000000-0000-4000-8000-000000000002','Fixture test',60,900,'0700000101','fixture-signal-test','test','succeeded',now()),
 (current_setting('test.signal_account')::uuid,'80000000-0000-4000-8000-000000000002','Fixture failed',60,800,'0700000101','fixture-signal-failed','live','failed',now()),
 (current_setting('test.signal_account')::uuid,'80000000-0000-4000-8000-000000000002','Fixture pending',60,700,'0700000101','fixture-signal-pending','live','pending',now()),
 (current_setting('test.signal_account')::uuid,'80000000-0000-4000-8000-000000000002','Fixture future',60,600,'0700000101','fixture-signal-future','live','succeeded',now()+interval '1 day');
do $$ declare summary jsonb; begin
 summary:=public.owner_overview();
 if (summary->>'todayIncomeTzs')::bigint<>1500 or (summary->>'todayMobileMoneyIncomeTzs')::bigint<>500
   or (summary->>'todayVoucherIncomeTzs')::bigint<>1000 or (summary->>'testIncomeTzs')::bigint<>900
   then raise exception 'Income does not separate vouchers/live/test/pending/failed payments';end if;
end;$$;
-- A complete controller snapshot records RSSI, but never creates access authorization.
select public.record_controller_clients('80000000-0000-4000-8000-000000000003',now(),
 '[{"mac":"10:00:00:00:00:08","ssid":"Fixture Guest","rssiDbm":-76}]');
do $$ declare last_seen timestamptz; begin
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.signal_session')::uuid
   and connection_state='online' and signal_dbm=-76 and last_seen_at=now() and controller_confirmed_at is not null)
   then raise exception 'Fresh client signal or activation time missing';end if;
 if (public.owner_overview()->>'connectedDevices')::integer<>1 then raise exception 'Connected overview missed a fresh client';end if;
 -- An older delayed snapshot must not erase a newer observation.
 perform public.record_controller_clients('80000000-0000-4000-8000-000000000003',now()-interval '1 second','[]');
 if (select connection_state from public.account_device_sessions where id=current_setting('test.signal_session')::uuid)<>'online'
   then raise exception 'An older snapshot overwrote current connectivity';end if;
 select last_seen_at into last_seen from public.account_device_sessions where id=current_setting('test.signal_session')::uuid;
 perform public.record_controller_clients('80000000-0000-4000-8000-000000000003',now()+interval '1 second','[]');
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.signal_session')::uuid
   and state='online' and connection_state='offline' and signal_dbm is null and last_seen_at=last_seen)
   then raise exception 'Offline observation lost entitlement, signal freshness or last seen';end if;
 if (public.owner_overview()->>'connectedDevices')::integer<>0 then raise exception 'Offline client remains connected in overview';end if;
 perform public.record_controller_clients('80000000-0000-4000-8000-000000000003',now()+interval '2 seconds',
   '[{"mac":"10:00:00:00:00:08","ssid":"Fixture Guest","rssiDbm":-61}]');
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.signal_session')::uuid
   and connection_state='online' and signal_dbm=-61) then raise exception 'Reconnected client was not refreshed';end if;
 update public.guest_device_sessions set controller_seen_at=now()-interval '3 minutes'
   where id=current_setting('test.signal_session')::uuid;
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.signal_session')::uuid
   and connection_state='unknown' and signal_dbm is null) then raise exception 'Stale presence claims a current signal or connection';end if;
 update public.guest_device_sessions set controller_online=false where id=current_setting('test.signal_session')::uuid;
 if (select connection_state from public.account_device_sessions where id=current_setting('test.signal_session')::uuid)<>'unknown'
   then raise exception 'A stale offline observation claims current connectivity';end if;
end;$$;
-- Tanzania business dates determine today's and the week's combined income.
select set_config('test.signal_session_two',public.redeem_voucher(current_setting('test.signal_account')::uuid,repeat('8',64),decode(repeat('8',64),'hex'),
 '10:00:00:00:00:09','AA:00:00:00:00:08','192.0.2.9'::inet,'Fixture Guest',0::smallint,'fixture-signal-site',1)::text,false);
do $$ declare grant_id uuid; start_at timestamptz; summary jsonb; today date; begin
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.signal_session_two')::uuid;
 perform public.claim_device_access_attempt(grant_id);
 perform public.confirm_device_access(grant_id,'fixture-signal-controller-two');
 start_at:=date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam') at time zone 'Africa/Dar_es_Salaam';
 today:=(now() at time zone 'Africa/Dar_es_Salaam')::date;
 update public.vouchers set used_at=start_at+interval '1 second' where code_digest=repeat('7',64) and account_id=current_setting('test.signal_account')::uuid;
 update public.vouchers set used_at=start_at-interval '1 second' where code_digest=repeat('8',64) and account_id=current_setting('test.signal_account')::uuid;
 update public.payments set paid_at=start_at+interval '1 second' where reference='fixture-signal-live';
 summary:=public.owner_overview();
 if (summary->>'todayIncomeTzs')::bigint<>1500 then raise exception 'Voucher income used UTC dates instead of Tanzania dates';end if;
 if not exists(select 1 from jsonb_array_elements(summary->'week') d where (d->>'day')::date=today and (d->>'amount_tzs')::bigint=1500)
   or not exists(select 1 from jsonb_array_elements(summary->'week') d where (d->>'day')::date=today-1 and (d->>'amount_tzs')::bigint=1000)
   then raise exception 'Weekly income omitted vouchers or counted the wrong business day';end if;
 update public.guest_device_sessions set access_expires_at=now()-interval '1 second' where id=current_setting('test.signal_session')::uuid;
 if (public.owner_overview()->>'todayIncomeTzs')::bigint<>1500 then raise exception 'Expiry removed earned voucher income';end if;
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.signal_session')::uuid and state='expired' and signal_dbm is null)
   then raise exception 'Expired access retains a current signal';end if;
end;$$;
set role authenticated;
do $$ begin
 begin
   perform public.record_controller_clients('80000000-0000-4000-8000-000000000003',now(),'[]');
   raise exception 'TEST: Owner can forge controller observations';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
 if exists(select 1 from public.account_device_sessions where account_id=current_setting('test.signal_account')::uuid)
   then raise exception 'Agent can read another account signal data';end if;
 begin perform public.owner_overview();raise exception 'TEST: Agent can read owner income';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
reset role;
rollback;
