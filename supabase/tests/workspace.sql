insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','owner-one@example.invalid','{"name":"Fixture owner one"}'),
 ('10000000-0000-4000-8000-000000000002','owner-two@example.invalid','{"name":"Fixture owner two"}');
select set_config('test.account_id',(select account_id::text from public.account_memberships where user_id='10000000-0000-4000-8000-000000000001'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email) values
 ('10000000-0000-4000-8000-000000000003',current_setting('test.account_id')::uuid,'10000000-0000-4000-8000-000000000001','agent-one@example.invalid'),
 ('10000000-0000-4000-8000-000000000004',current_setting('test.account_id')::uuid,'10000000-0000-4000-8000-000000000001','agent-two@example.invalid');
-- GoTrue's initial INSERT does not yet contain Admin app metadata.
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000003','agent-one@example.invalid','{"name":"Fixture agent one"}'),
 ('10000000-0000-4000-8000-000000000004','agent-two@example.invalid','{"name":"Fixture agent two"}');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.voucher_packages(account_id,name,price_tzs,duration_minutes)
 values(current_setting('test.account_id')::uuid,'Fixture package',500,60);
select set_config('test.package_id',(select id::text from public.voucher_packages where account_id = current_setting('test.account_id')::uuid),false);
insert into public.access_points(account_id,serial_number,registered_mac,name,ssid_name,status,controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
 values(current_setting('test.account_id')::uuid,'FIXTURE-OUTDOOR-01','AA:00:00:00:00:01','Fixture outdoor','Fixture Guest','connected','fixture-site','AA:00:00:00:00:01',now(),now(),'adopted');
update public.portal_settings set published = true where account_id = current_setting('test.account_id')::uuid;
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.batch_id',public.issue_voucher_batch(current_setting('test.account_id')::uuid,
 '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',current_setting('test.package_id')::uuid,
 jsonb_build_array(jsonb_build_object('digest',repeat('a',64),'ciphertext',repeat('x',80)),jsonb_build_object('digest',repeat('b',64),'ciphertext',repeat('x',80))))::text,false);
-- The same request returns the original batch, rather than another pair of codes.
select public.issue_voucher_batch(current_setting('test.account_id')::uuid,
 '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',current_setting('test.package_id')::uuid,
 jsonb_build_array(jsonb_build_object('digest',repeat('d',64),'ciphertext',repeat('x',80)),jsonb_build_object('digest',repeat('e',64),'ciphertext',repeat('x',80))));
select public.issue_voucher_batch(current_setting('test.account_id')::uuid,
 '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',current_setting('test.package_id')::uuid,
 jsonb_build_array(jsonb_build_object('digest',repeat('c',64),'ciphertext',repeat('x',80))));
do $$ begin
 begin
  perform public.issue_voucher_batch(current_setting('test.account_id')::uuid,
   '10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003',
   current_setting('test.package_id')::uuid,
   jsonb_build_array(jsonb_build_object('digest',repeat('f',64),'ciphertext',repeat('x',80))));
  raise exception 'TEST: Agent issued a voucher batch';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
do $$ begin
 if (select count(*) from public.vouchers) <> 3 then raise exception 'Batch retries issued extra vouchers'; end if;
end; $$;
select set_config('test.session_id',public.redeem_voucher(current_setting('test.account_id')::uuid, repeat('a',64),
 decode(repeat('1',64),'hex'),'10:00:00:00:00:01','AA:00:00:00:00:01','192.0.2.1'::inet,'Fixture Guest',0::smallint,'fixture-site',1)::text,false);
do $$ declare session_id uuid; grant_id uuid; deadline timestamptz;
begin
 select public.redeem_voucher(current_setting('test.account_id')::uuid, repeat('a',64),decode(repeat('1',64),'hex'),
  '10:00:00:00:00:01','AA:00:00:00:00:01','192.0.2.1'::inet,'Fixture Guest',0::smallint,'fixture-site',1) into session_id;
 if session_id::text <> current_setting('test.session_id') then raise exception 'Retry created another session'; end if;
 if (select status from public.vouchers where code_digest = repeat('a',64)) <> 'redeeming' then raise exception 'Voucher was consumed before controller confirmation'; end if;
 select id into grant_id from public.device_access_authorizations where device_session_id = session_id;
 if (select state from public.guest_device_sessions where id = session_id) <> 'access_pending' then raise exception 'Device online before controller'; end if;
 if not public.claim_device_access_attempt(grant_id) then raise exception 'Valid voucher claim refused'; end if;
 select access_expires_at into deadline from public.device_access_authorizations where id = grant_id;
 if public.claim_device_access_attempt(grant_id) then raise exception 'Immediate duplicate attempt was claimed'; end if;
 if not public.confirm_device_access(grant_id,'fixture-controller-confirmation') then raise exception 'Controller confirmation refused'; end if;
 if (select status from public.vouchers where code_digest = repeat('a',64)) <> 'used' then raise exception 'Confirmed voucher was not consumed'; end if;
 if (select access_expires_at from public.guest_device_sessions where id = session_id) <> deadline then raise exception 'Confirmation extended expiry'; end if;
 begin
  perform public.redeem_voucher(current_setting('test.account_id')::uuid, repeat('a',64),decode(repeat('f',64),'hex'),
   '10:00:00:00:00:09','AA:00:00:00:00:01','192.0.2.9'::inet,'Fixture Guest',0::smallint,'fixture-site',1);
  raise exception 'TEST: used voucher was accepted';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 update public.guest_device_sessions set access_expires_at = now() - interval '1 second' where id = session_id;
 if (select state from public.account_device_sessions where id = session_id) <> 'expired' then raise exception 'Expired session is reported online'; end if;
 if (select status from public.vouchers where code_digest = repeat('a',64)) <> 'used' then raise exception 'Expiry reset voucher consumption'; end if;
end; $$;
select set_config('test.c_id',(select id::text from public.vouchers
 where account_id=current_setting('test.account_id')::uuid and code_digest=repeat('c',64)),false);
select set_config('test.a_id',(select id::text from public.vouchers
 where account_id=current_setting('test.account_id')::uuid and code_digest=repeat('a',64)),false);
-- Account and member visibility, including agents in the same tenant.
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
do $$ begin
 if (select count(*) from public.vouchers) <> 3 then raise exception 'Owner cannot read account inventory'; end if;
 if (public.owner_overview()->>'usedVouchers')::integer <> 1 then raise exception 'Dashboard voucher count disagrees'; end if;
 if public.transfer_unused_vouchers(
   (select id from public.account_memberships where user_id='10000000-0000-4000-8000-000000000003'),
   array[current_setting('test.c_id')::uuid])<>1 then
   raise exception 'Owner could not assign an unused voucher to agent';end if;
 begin
  perform public.transfer_unused_vouchers(
   (select id from public.account_memberships where user_id='10000000-0000-4000-8000-000000000003'),
   array[current_setting('test.a_id')::uuid]);
  raise exception 'TEST: Used voucher was transferred';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
 if (select count(*) from public.vouchers) <> 1 then raise exception 'Agent cannot read only assigned inventory'; end if;
 begin perform public.owner_overview(); raise exception 'TEST: agent can read owner analytics';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 begin perform code_ciphertext from public.vouchers; raise exception 'TEST: ciphertext was exposed through authenticated table reads';
 exception when insufficient_privilege then null; end;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
do $$ begin if (select count(*) from public.vouchers) <> 0 then raise exception 'Second agent can read first agent vouchers'; end if; end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin if (select count(*) from public.vouchers) <> 0 then raise exception 'Other account can read vouchers'; end if; end; $$;
reset role;

-- Payment status is insufficient without the persisted successful webhook.
select set_config('request.jwt.claim.role','service_role',false);
insert into public.guest_device_sessions(id,account_id,token_hash,device_reference,access_point_reference,
 omada_client_ip,omada_ssid_name,omada_radio_id,omada_site_id,omada_timestamp_ms)
 values('30000000-0000-4000-8000-000000000001',current_setting('test.account_id')::uuid,decode(repeat('9',64),'hex'),
 '10:00:00:00:00:19','AA:00:00:00:00:01','192.0.2.19','Fixture Guest',0,'fixture-site',1);
insert into public.payments(id,account_id,package_id,package_name_snapshot,duration_minutes_snapshot,amount_tzs,
 customer_phone,reference,provider_mode,status,device_session_id)
 values('40000000-0000-4000-8000-000000000001',current_setting('test.account_id')::uuid,current_setting('test.package_id')::uuid,
 'Fixture payment package',60,500,'0700000101','hn-fixture-payment','test','succeeded','30000000-0000-4000-8000-000000000001');
insert into public.device_access_authorizations(id,account_id,payment_id,device_session_id,payment_webhook_event_id)
 values('50000000-0000-4000-8000-000000000001',current_setting('test.account_id')::uuid,
 '40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','evt_missing_fixture');
do $$ begin
 if public.claim_device_access_attempt('50000000-0000-4000-8000-000000000001') then raise exception 'A manual paid flag granted controller entitlement'; end if;
end; $$;
insert into public.nurupay_webhook_events(event_id,event_type,provider_collection_id,reference,amount_tzs,provider_fee_tzs,currency,provider_mode)
 values('evt_missing_fixture','collection.succeeded','col_fixture','hn-fixture-payment',500,0,'TZS','test');
do $$ declare deadline timestamptz; begin
 if not public.claim_device_access_attempt('50000000-0000-4000-8000-000000000001') then raise exception 'Matched successful proof was refused'; end if;
 select access_expires_at into deadline from public.device_access_authorizations where id='50000000-0000-4000-8000-000000000001';
 update public.device_access_authorizations set controller_attempted_at=now()-interval '31 seconds' where id='50000000-0000-4000-8000-000000000001';
 if not public.claim_device_access_attempt('50000000-0000-4000-8000-000000000001') then raise exception 'Controller retry was not allowed'; end if;
 if (select access_expires_at from public.device_access_authorizations where id='50000000-0000-4000-8000-000000000001')<>deadline then raise exception 'Controller retry extended purchased time'; end if;
end; $$;
-- Queue ownership and leases prevent overlapping work for the same account.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('test.job_id',public.enqueue_network_operation((select id from public.access_points where serial_number='FIXTURE-OUTDOOR-01'),'sync','{}')::text,false);
do $$ begin
 if public.enqueue_network_operation((select id from public.access_points where serial_number='FIXTURE-OUTDOOR-01'),'sync','{}')::text<>current_setting('test.job_id') then raise exception 'Queue retry created another job'; end if;
 begin perform hotspot_password_ciphertext from public.account_network_sites;raise exception 'TEST: owner can read operator secrets';exception when insufficient_privilege then null;end;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
 if (select count(*) from public.network_operations)<>0 then raise exception 'Agent can read network jobs'; end if;
end; $$;
reset role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ begin
 if public.claim_network_operation(current_setting('test.job_id')::uuid) is null then raise exception 'Valid network job was not claimed'; end if;
 if public.claim_network_operation(current_setting('test.job_id')::uuid) is not null then raise exception 'Running network job was claimed twice'; end if;
end; $$;
-- Owner transaction filters and portal publication remain account-scoped and draft-safe.
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
 if (select count(*) from public.search_account_transactions('hn-fixture-payment','succeeded',null,null,0))<>1 then raise exception 'Owner transaction search failed'; end if;
 if (select count(*) from public.search_account_transactions('unmatched','',null,null,0))<>0 then raise exception 'Transaction search ignored filters'; end if;
 perform public.save_owner_portal(current_setting('test.account_id')::uuid,'Published fixture','Welcome','#ffffff','#123456',true,'publish','Published fixture business',null);
 perform public.save_owner_portal(current_setting('test.account_id')::uuid,'Private draft fixture','Private text','#ffffff','#123456',true,'save','Private draft business',null);
 if (select published_welcome_title from public.portal_settings where account_id=current_setting('test.account_id')::uuid)<>'Published fixture' then raise exception 'Draft portal overwrote published text'; end if;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
 if (select count(*) from public.search_account_transactions('','',null,null,0))<>0 then raise exception 'Other owner can read fixture transactions'; end if;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
 begin perform public.search_account_transactions('','',null,null,0); raise exception 'TEST: Agent can search transactions';exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if;end;
end; $$;
reset role;
-- The server reservation prevents an email-based agent from becoming an account owner.
do $$ begin
 if exists(select 1 from public.account_memberships where user_id='10000000-0000-4000-8000-000000000003' and role='owner') then raise exception 'Email agent became an owner'; end if;
end; $$;
-- Public signup metadata cannot suppress owner bootstrap or pick a privileged membership.
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000009','fixture-public@example.invalid','{"name":"Fixture Public","hashinet_role":"voucher_agent"}');
do $$ begin
 if not exists(select 1 from public.account_memberships where user_id='10000000-0000-4000-8000-000000000009' and role='owner') then raise exception 'Public metadata selected account roles'; end if;
end; $$;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
 begin perform user_id from public.agent_identity_reservations;raise exception 'TEST: Agent can read provisioning reservations';exception when insufficient_privilege then null;end;
end; $$;
reset role;
