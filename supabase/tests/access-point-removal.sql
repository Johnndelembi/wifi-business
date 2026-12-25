-- Disposable fixtures only: removal never resets controller hardware or discards sale history.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('80000000-0000-4000-8000-000000000001','fixture-removal-owner@example.invalid','{"name":"Removal owner"}'),
 ('80000000-0000-4000-8000-000000000002','fixture-removal-other@example.invalid','{"name":"Other owner"}');
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.removal_account',(select account_id::text from public.account_memberships where user_id='80000000-0000-4000-8000-000000000001'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email)
 values('80000000-0000-4000-8000-000000000003',current_setting('test.removal_account')::uuid,
 '80000000-0000-4000-8000-000000000001','fixture-removal-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data)
 values('80000000-0000-4000-8000-000000000003','fixture-removal-agent@example.invalid','{"name":"Removal agent"}');
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
 values('80000000-0000-4000-8000-000000000004',current_setting('test.removal_account')::uuid,'Removal package',500,10);
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,controller_site_id,controller_mac,
 portal_applied_at,adoption_confirmed_at,setup_state,last_seen_at,adoption_username_ciphertext,adoption_password_ciphertext)
 values('80000000-0000-4000-8000-000000000005',current_setting('test.removal_account')::uuid,'REMOVALFIXTURE01','AA:00:00:00:00:08',
 'Removal AP','Removal Guest','connected','fixture-removal-site','AA:00:00:00:00:08',now(),now(),'adopted',now(),'fixture-username-ciphertext','fixture-password-ciphertext');
update public.portal_settings set published=true where account_id=current_setting('test.removal_account')::uuid;
select public.issue_voucher_batch(current_setting('test.removal_account')::uuid,'80000000-0000-4000-8000-000000000001',
 '80000000-0000-4000-8000-000000000006','80000000-0000-4000-8000-000000000004',
 jsonb_build_array(jsonb_build_object('digest',repeat('8',64),'ciphertext',repeat('x',80)),
   jsonb_build_object('digest',repeat('7',64),'ciphertext',repeat('y',80))));
select set_config('test.removal_session',public.redeem_voucher(current_setting('test.removal_account')::uuid,repeat('8',64),
 decode(repeat('8',64),'hex'),'10:00:00:00:00:08','AA:00:00:00:00:08','192.0.2.8','Removal Guest',0::smallint,'fixture-removal-site',1)::text,false);
do $$ declare grant_id uuid;begin
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.removal_session')::uuid;
 if not public.claim_device_access_attempt(grant_id) or not public.confirm_device_access(grant_id,'fixture-confirmation') then
   raise exception 'Removal fixture voucher was not confirmed';end if;
end;$$;
select set_config('test.removal_binding',public.save_device_binding('80000000-0000-4000-8000-000000000005',
 '80000000-0000-4000-8000-000000000004','10:00:00:00:00:09','192.0.2.9')::text,false);
select set_config('test.removal_pending',public.activate_device_binding(current_setting('test.removal_binding')::uuid,0::smallint)::text,false);
insert into public.guest_device_sessions(id,account_id,token_hash,access_point_reference,device_reference,omada_site_id,
 omada_ssid_name,omada_client_ip,omada_radio_id,omada_timestamp_ms)
 values('80000000-0000-4000-8000-000000000007',current_setting('test.removal_account')::uuid,decode(repeat('7',64),'hex'),
 'AA:00:00:00:00:08','10:00:00:00:00:10','fixture-removal-site','Removal Guest','192.0.2.10',0,1);
insert into public.payments(id,account_id,package_id,package_name_snapshot,duration_minutes_snapshot,amount_tzs,
 customer_phone,reference,provider_mode,device_session_id)
 values('80000000-0000-4000-8000-000000000008',current_setting('test.removal_account')::uuid,'80000000-0000-4000-8000-000000000004',
 'Removal package',10,500,'0700000100','fixture-removal-payment','test','80000000-0000-4000-8000-000000000007');

-- Agents and unrelated owners cannot remove this account's AP.
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000003',false);
do $$ begin
 begin perform public.remove_access_point('80000000-0000-4000-8000-000000000005');raise exception 'TEST: Agent removed AP';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',false);
do $$ begin
 begin perform public.remove_access_point('80000000-0000-4000-8000-000000000005');raise exception 'TEST: Other owner removed AP';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
reset role;
select set_config('request.jwt.claim.role','service_role',false);
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',false);

-- Running controller mutations, adoption attempts and guest operations must finish first.
insert into public.network_operations(id,account_id,access_point_id,created_by,kind,status,lease_until)
 values('80000000-0000-4000-8000-000000000009',current_setting('test.removal_account')::uuid,
 '80000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000001','sync','running',now()+interval '1 minute');
do $$ declare token uuid;begin
 begin perform public.remove_access_point('80000000-0000-4000-8000-000000000005');raise exception 'TEST: Running mutation allowed removal';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 update public.network_operations set status='waiting',lease_until=null where id='80000000-0000-4000-8000-000000000009';
 update public.access_points set adoption_confirmed_at=null,adoption_started_at=now(),setup_state='adopting'
   where id='80000000-0000-4000-8000-000000000005';
 begin perform public.remove_access_point('80000000-0000-4000-8000-000000000005');raise exception 'TEST: Inflight adoption allowed removal';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 update public.access_points set adoption_confirmed_at=now(),setup_state='adopted' where id='80000000-0000-4000-8000-000000000005';
 token:=public.claim_guest_controller_operation(current_setting('test.removal_pending')::uuid,'authorize');
 if token is null then raise exception 'Removal fixture guest lease refused';end if;
 begin perform public.remove_access_point('80000000-0000-4000-8000-000000000005');raise exception 'TEST: Active guest lease allowed removal';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 perform public.release_guest_controller_operation(current_setting('test.removal_pending')::uuid,token);
 update public.access_points set ssid_name='Renamed Guest' where id='80000000-0000-4000-8000-000000000005';
 if public.claim_guest_controller_operation(current_setting('test.removal_pending')::uuid,'authorize') is not null
   then raise exception 'SSID rename allowed authorization against historical SSID';end if;
 update public.access_points set ssid_name='Removal Guest' where id='80000000-0000-4000-8000-000000000005';
end;$$;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select public.remove_access_point('80000000-0000-4000-8000-000000000005');
do $$ declare removed_time timestamptz;begin
 select removed_at into removed_time from public.access_points where id='80000000-0000-4000-8000-000000000005';
 if removed_time is null then raise exception 'Owner removal was not recorded';end if;
 if not public.remove_access_point('80000000-0000-4000-8000-000000000005') or removed_time is distinct from
   (select removed_at from public.access_points where id='80000000-0000-4000-8000-000000000005') then raise exception 'Removal retry changed its receipt';end if;
 if (public.owner_overview()->>'accessPoints')::integer<>0 or (public.owner_overview()->>'connectedAccessPoints')::integer<>0 then
   raise exception 'Removed AP remains in overview inventory';end if;
 if (public.owner_overview()->>'todayVoucherIncomeTzs')::integer<>500 then raise exception 'Removal changed voucher income';end if;
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.removal_session')::uuid and access_point_name='Removal AP')
   or not exists(select 1 from public.account_device_bindings where id=current_setting('test.removal_binding')::uuid) then
   raise exception 'Removal erased session or binding history';end if;
 begin perform public.enqueue_network_operation('80000000-0000-4000-8000-000000000005','sync','{}');raise exception 'TEST: Removed AP accepted sync';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin perform public.save_device_binding('80000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000004',
   '10:00:00:00:00:11','192.0.2.11');raise exception 'TEST: Removed AP accepted binding';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin perform public.activate_device_binding(current_setting('test.removal_binding')::uuid,0::smallint);raise exception 'TEST: Removed AP activated binding';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
reset role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ declare grant_id uuid; token uuid;begin
 if not exists(select 1 from public.access_points where id='80000000-0000-4000-8000-000000000005' and status='connected'
   and removed_by='80000000-0000-4000-8000-000000000001' and controller_mac='AA:00:00:00:00:08'
   and adoption_username_ciphertext is null and adoption_password_ciphertext is null) then raise exception 'Removal damaged controller identity or retained temporary credentials';end if;
 if (select status from public.network_operations where id='80000000-0000-4000-8000-000000000009')<>'failed' then raise exception 'Removed AP retained queued mutation';end if;
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.removal_pending')::uuid;
 if not exists(select 1 from public.device_access_authorizations where id=grant_id and revocation_requested_at is not null and controller_cutoff_confirmed_at is null)
   then raise exception 'Removal did not queue honest cutoff intent';end if;
 if public.claim_device_access_attempt(grant_id) or public.confirm_device_access(grant_id,'fixture-late-confirmation')
   or public.claim_guest_controller_operation(current_setting('test.removal_pending')::uuid,'authorize') is not null then raise exception 'Removed AP accepted guest access';end if;
 begin perform public.redeem_voucher(current_setting('test.removal_account')::uuid,repeat('7',64),decode(repeat('6',64),'hex'),
   '10:00:00:00:00:11','AA:00:00:00:00:08','192.0.2.11','Removal Guest',0::smallint,'fixture-removal-site',1);
   raise exception 'TEST: Removed AP reserved voucher';exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 if (select status from public.vouchers where code_digest=repeat('7',64))<>'unused' then raise exception 'Rejected redemption consumed voucher';end if;
 begin insert into public.guest_device_sessions(account_id,token_hash,access_point_reference,device_reference,omada_site_id,
   omada_ssid_name,omada_client_ip,omada_radio_id,omada_timestamp_ms)
   values(current_setting('test.removal_account')::uuid,decode(repeat('6',64),'hex'),'AA:00:00:00:00:08','10:00:00:00:00:11',
   'fixture-removal-site','Removal Guest','192.0.2.11',0,1);raise exception 'TEST: Removed AP accepted new checkout';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin insert into public.payments(account_id,package_name_snapshot,duration_minutes_snapshot,amount_tzs,customer_phone,reference,provider_mode,device_session_id)
   values(current_setting('test.removal_account')::uuid,'Removal package',10,500,'0700000100','fixture-removal-rejected','test','80000000-0000-4000-8000-000000000007');
   raise exception 'TEST: Removed AP accepted new payment';exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 update public.access_points set ssid_name='Renamed Guest' where id='80000000-0000-4000-8000-000000000005';
 token:=public.claim_guest_controller_operation(current_setting('test.removal_session')::uuid,'revoke');
 if token is null or not public.confirm_guest_revocation(current_setting('test.removal_session')::uuid,token) then raise exception 'Removed AP cannot finish cutoff';end if;
 perform public.release_guest_controller_operation(current_setting('test.removal_session')::uuid,token);
 update public.access_points set ssid_name='Removal Guest' where id='80000000-0000-4000-8000-000000000005';
 if (select status from public.vouchers where code_digest=repeat('8',64))<>'used' then raise exception 'Cutoff reset used voucher';end if;
end;$$;

-- Verified late payment is retained, but no controller grant can follow it.
select public.apply_nurupay_webhook('evt_fixture_removed_ap','collection.succeeded','80000000-0000-4000-8000-000000000008',
 'col_fixture_removed_ap','fixture-removal-payment',500,0,'TZS','test',null);
do $$ declare grant_id uuid;begin
 if (select status from public.payments where id='80000000-0000-4000-8000-000000000008')<>'succeeded' then raise exception 'Removal discarded real successful payment';end if;
 select id into grant_id from public.device_access_authorizations where payment_id='80000000-0000-4000-8000-000000000008' and revocation_requested_at is not null;
 if grant_id is null or public.claim_device_access_attempt(grant_id) or public.confirm_device_access(grant_id,'fixture-payment-confirmation') then
   raise exception 'Late payment authorized removed AP';end if;
end;$$;

-- Stale worker admission fails; read-only client observations remain available for cutoff.
insert into public.network_operations(id,account_id,access_point_id,created_by,kind)
 values('80000000-0000-4000-8000-000000000010',current_setting('test.removal_account')::uuid,
 '80000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000001','sync'),
 ('80000000-0000-4000-8000-000000000011',current_setting('test.removal_account')::uuid,
 '80000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000001','refresh_clients');
do $$ declare other_account uuid; restored uuid;begin
 if public.claim_network_operation('80000000-0000-4000-8000-000000000010') is not null then raise exception 'Stale mutation was claimed after removal';end if;
 if public.claim_network_operation('80000000-0000-4000-8000-000000000011') is null then raise exception 'Cutoff observation was blocked';end if;
 update public.network_operations set status='succeeded',lease_until=null where id='80000000-0000-4000-8000-000000000011';
 select account_id into other_account from public.account_memberships where user_id='80000000-0000-4000-8000-000000000002';
 begin perform public.register_inform_access_point(other_account,'80000000-0000-4000-8000-000000000002','REMOVALFIXTURE01',null,'Stolen AP','Stolen Guest');
   raise exception 'TEST: Removal released serial ownership';exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin perform public.register_inform_access_point(other_account,'80000000-0000-4000-8000-000000000002','REMOVALFIXTURE02','AA:00:00:00:00:08','Stolen AP','Stolen Guest');
   raise exception 'TEST: Removal released MAC ownership';exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 restored:=public.register_inform_access_point(current_setting('test.removal_account')::uuid,'80000000-0000-4000-8000-000000000001',
   'REMOVALFIXTURE01','AA:00:00:00:00:08','Restored AP','Removal Guest');
 if restored<>'80000000-0000-4000-8000-000000000005' or not exists(select 1 from public.access_points where id=restored
   and removed_at is null and removed_by is null and portal_applied_at is null and controller_mac='AA:00:00:00:00:08') then
   raise exception 'Same owner did not restore exact AP with fresh portal confirmation required';end if;
 if not exists(select 1 from public.vouchers where code_digest=repeat('8',64) and status='used' and used_at is not null) then
   raise exception 'Restore changed voucher history';end if;
end;$$;
rollback;
