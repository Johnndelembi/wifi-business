begin;
insert into auth.users(id,email,raw_user_meta_data) values('70000000-0000-4000-8000-000000000001','fixture-binding-owner@example.invalid','{"name":"Fixture binding owner"}');
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.binding_account',(select account_id::text from public.account_memberships where user_id='70000000-0000-4000-8000-000000000001'),false);
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes) values('70000000-0000-4000-8000-000000000002',current_setting('test.binding_account')::uuid,'Fixture bound package',500,10);
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state,last_seen_at)
 values('70000000-0000-4000-8000-000000000003',current_setting('test.binding_account')::uuid,'FIXTURE-BINDING-01','AA:00:00:00:00:07','Fixture bound AP','Fixture Guest','connected','fixture-binding-site','AA:00:00:00:00:07',now(),now(),'adopted',now());
select set_config('test.binding_id',public.save_device_binding('70000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','10:00:00:00:00:07','192.0.2.7')::text,false);
do $$ begin
 if exists(select 1 from public.device_access_authorizations where account_id=current_setting('test.binding_account')::uuid) then raise exception 'Saving a binding granted access';end if;
 if public.save_device_binding('70000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','10:00:00:00:00:07','192.0.2.7')::text<>current_setting('test.binding_id') then raise exception 'Draft retry duplicated a binding';end if;
end;$$;
-- A fabricated binding reference has no entitlement without the owner's recorded approval.
insert into public.guest_device_sessions(id,account_id,token_hash,access_method)
 values('70000000-0000-4000-8000-000000000006',current_setting('test.binding_account')::uuid,decode(repeat('6',64),'hex'),'binding');
insert into public.device_access_authorizations(id,account_id,device_session_id,binding_id)
 values('70000000-0000-4000-8000-000000000007',current_setting('test.binding_account')::uuid,
 '70000000-0000-4000-8000-000000000006',current_setting('test.binding_id')::uuid);
do $$ begin
 if public.claim_device_access_attempt('70000000-0000-4000-8000-000000000007') then raise exception 'Unapproved binding created access';end if;
end;$$;
delete from public.device_access_authorizations where id='70000000-0000-4000-8000-000000000007';
delete from public.guest_device_sessions where id='70000000-0000-4000-8000-000000000006';
select set_config('test.bound_session',public.activate_device_binding(current_setting('test.binding_id')::uuid,0::smallint)::text,false);
do $$ declare grant_id uuid; token uuid; begin
 if public.activate_device_binding(current_setting('test.binding_id')::uuid,0::smallint)::text<>current_setting('test.bound_session') then raise exception 'Activation retry created another entitlement';end if;
 if (select state from public.guest_device_sessions where id=current_setting('test.bound_session')::uuid)<>'access_pending' then raise exception 'Binding online before controller';end if;
 token:=public.claim_guest_controller_operation(current_setting('test.bound_session')::uuid,'authorize');
 if token is null then raise exception 'Binding lease refused';end if;
 if public.claim_guest_controller_operation(current_setting('test.bound_session')::uuid,'authorize') is not null then raise exception 'Overlapping device lease accepted';end if;
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.bound_session')::uuid;
 if not public.claim_device_access_attempt(grant_id) then raise exception 'Explicit owner entitlement rejected';end if;
 perform public.confirm_device_access(grant_id,'fixture-controller-binding-confirmed');
 perform public.release_guest_controller_operation(current_setting('test.bound_session')::uuid,token);
 if (public.owner_overview()->>'todayIncomeTzs')::integer<>0 then raise exception 'Manual binding manufactured sale income';end if;
 if public.claim_guest_controller_operation(current_setting('test.bound_session')::uuid,'revoke') is not null then raise exception 'Valid access revoked without owner request';end if;
 update public.device_access_authorizations set access_expires_at=now()-interval '1 second' where id=grant_id;
 update public.guest_device_sessions set access_expires_at=now()-interval '1 second',created_at=now()-interval '1 minute' where id=current_setting('test.bound_session')::uuid;
 token:=public.claim_guest_controller_operation(current_setting('test.bound_session')::uuid,'revoke');
 if token is null then raise exception 'Expiry lease refused';end if;
 if public.confirm_guest_revocation(current_setting('test.bound_session')::uuid,gen_random_uuid()) then raise exception 'Wrong lease confirmed cutoff';end if;
 if (select controller_revoked_at from public.device_access_authorizations where id=grant_id) is not null then raise exception 'Cutoff reported before confirmation';end if;
 perform public.release_guest_controller_operation(current_setting('test.bound_session')::uuid,token);
end;$$;
-- Expiry cutoff never resets a used voucher or rewrites its original use timestamp.
do $$ declare session_id uuid; grant_id uuid; token uuid; original_used_at timestamptz; begin
 select v.device_session_id,v.used_at,a.id into session_id,original_used_at,grant_id from public.vouchers v
 join public.device_access_authorizations a on a.voucher_id=v.id where v.code_digest=repeat('a',64) and v.status='used' limit 1;
 update public.device_access_authorizations set access_expires_at=now()-interval '1 second' where id=grant_id;
 update public.access_points ap set last_seen_at=now() from public.guest_device_sessions ds where ds.id=session_id
 and ap.account_id=ds.account_id and ap.controller_mac=ds.access_point_reference;
 token:=public.claim_guest_controller_operation(session_id,'revoke');
 if token is null or not public.confirm_guest_revocation(session_id,token) then raise exception 'Expired voucher cutoff failed';end if;
 perform public.release_guest_controller_operation(session_id,token);
 if not exists(select 1 from public.vouchers where device_session_id=session_id and status='used' and used_at=original_used_at)
 then raise exception 'Cutoff reset voucher consumption or history';end if;
end;$$;

-- A new legitimate grant protects the same device from a delayed old expiry job.
select set_config('test.new_binding',public.save_device_binding('70000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','10:00:00:00:00:07','192.0.2.7')::text,false);
select set_config('test.new_bound_session',public.activate_device_binding(current_setting('test.new_binding')::uuid,0::smallint)::text,false);
do $$ declare grant_id uuid; token uuid; begin
 token:=public.claim_guest_controller_operation(current_setting('test.new_bound_session')::uuid,'authorize');
 select id into grant_id from public.device_access_authorizations where device_session_id=current_setting('test.new_bound_session')::uuid;
 perform public.claim_device_access_attempt(grant_id);perform public.confirm_device_access(grant_id,'fixture-new-binding');
 perform public.release_guest_controller_operation(current_setting('test.new_bound_session')::uuid,token);
 if public.claim_guest_controller_operation(current_setting('test.bound_session')::uuid,'revoke') is not null then raise exception 'Old expiry can disconnect newer valid access';end if;
 begin perform public.request_guest_revocation(current_setting('test.bound_session')::uuid);raise exception 'TEST: Old row can revoke newer access';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 perform public.request_guest_revocation(current_setting('test.new_bound_session')::uuid);
 if public.claim_device_access_attempt(grant_id) then raise exception 'Owner-stopped access can be reauthorized';end if;
 token:=public.claim_guest_controller_operation(current_setting('test.new_bound_session')::uuid,'revoke');
 if token is null then raise exception 'Owner cutoff lease failed';end if;
 update public.access_points set status='offline' where id='70000000-0000-4000-8000-000000000003';
 if public.confirm_guest_revocation(current_setting('test.new_bound_session')::uuid,token) then raise exception 'Offline AP confirmed traffic cutoff';end if;
 update public.access_points set status='connected',last_seen_at=now() where id='70000000-0000-4000-8000-000000000003';
 if not public.confirm_guest_revocation(current_setting('test.new_bound_session')::uuid,token) then raise exception 'Owner cutoff failed';end if;
 perform public.release_guest_controller_operation(current_setting('test.new_bound_session')::uuid,token);
 if not exists(select 1 from public.account_device_sessions where id=current_setting('test.new_bound_session')::uuid and state='unauthenticated' and controller_revoked_at is not null)
  then raise exception 'Confirmed unauthentication is not displayed';end if;
 -- A later authorized client snapshot must reopen cutoff work, retaining the old receipt.
 perform public.record_controller_clients('70000000-0000-4000-8000-000000000003',now(),
 '[{"mac":"10:00:00:00:00:07","ssid":"Fixture Guest","rssiDbm":-50,"authStatus":2}]');
 if not exists(select 1 from public.device_access_authorizations where device_session_id=current_setting('test.new_bound_session')::uuid
   and controller_revoked_at is not null and controller_cutoff_confirmed_at is null and revocation_error is not null)
   then raise exception 'Lingering access did not reopen a previously confirmed cutoff';end if;
end;$$;
insert into public.agent_identity_reservations(user_id,account_id,created_by,email)
 values('70000000-0000-4000-8000-000000000005',current_setting('test.binding_account')::uuid,
 '70000000-0000-4000-8000-000000000001','fixture-binding-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data)
 values('70000000-0000-4000-8000-000000000005','fixture-binding-agent@example.invalid','{"name":"Fixture binding agent"}');
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000005',false);
do $$ begin
 if exists(select 1 from public.account_device_bindings where account_id=current_setting('test.binding_account')::uuid) then raise exception 'Agent can read bindings';end if;
 begin perform public.activate_device_binding(current_setting('test.binding_id')::uuid,0::smallint);raise exception 'TEST: Agent can authorize bindings';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin perform public.request_guest_revocation(current_setting('test.new_bound_session')::uuid);raise exception 'TEST: Agent can stop owner devices';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
reset role;
rollback;
