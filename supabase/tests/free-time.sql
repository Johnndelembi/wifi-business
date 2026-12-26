begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('82000000-0000-4000-8000-000000000001','fixture-free-owner@example.invalid','{"name":"Fixture free owner"}'),
 ('82000000-0000-4000-8000-000000000002','fixture-other-owner@example.invalid','{"name":"Fixture other owner"}');
select set_config('request.jwt.claim.sub','82000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.free_account',(select account_id::text from public.account_memberships
  where user_id='82000000-0000-4000-8000-000000000001'),false);
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,
  controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
 values('82000000-0000-4000-8000-000000000003',current_setting('test.free_account')::uuid,
  'FIXTURE-FREE-01','AA:00:00:00:00:70','Fixture free AP','Fixture Guest','connected',
  'fixture-free-site','AA:00:00:00:00:70',now(),now(),'adopted');
update public.portal_settings set published=true where account_id=current_setting('test.free_account')::uuid;
insert into public.free_time_settings(account_id,enabled,duration_minutes,audience,repeat_days)
 values(current_setting('test.free_account')::uuid,true,30,'new_only',7);
do $$ begin
 if not exists(select 1 from public.free_time_settings
   where account_id=current_setting('test.free_account')::uuid
     and offer_eyebrow='Complimentary WiFi'
     and offer_title='{duration} of free access'
     and claim_button_label='Claim free time' and dismiss_button_label='Not now')
   then raise exception 'Default free-time offer copy missing';end if;
end;$$;

do $$ declare account uuid:=current_setting('test.free_account')::uuid; session_id uuid; grant_id uuid;
begin
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest')<>30 then raise exception 'New device offer missing';end if;
 session_id:=public.claim_free_time(account,decode(repeat('a',64),'hex'),'10:00:00:00:00:70',
   'AA:00:00:00:00:70','192.0.2.70'::inet,'Fixture Guest',0::smallint,'fixture-free-site',1::bigint);
 if public.claim_free_time(account,decode(repeat('a',64),'hex'),'10:00:00:00:00:70',
   'AA:00:00:00:00:70','192.0.2.70'::inet,'Fixture Guest',0::smallint,'fixture-free-site',1::bigint)<>session_id
   then raise exception 'Free claim retry was not idempotent';end if;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest') is not null
   then raise exception 'Pending claim allowed another grant';end if;
 select id into grant_id from public.device_access_authorizations where device_session_id=session_id;
 if not public.claim_device_access_attempt(grant_id) then raise exception 'Free access attempt denied';end if;
 if not public.confirm_device_access(grant_id,'fixture-free-controller') then raise exception 'Free access not confirmed';end if;
 if not exists(select 1 from public.account_device_sessions where id=session_id
   and package_name='Free time' and duration_minutes=30 and access_method='free_time' and state='online')
   then raise exception 'Free claim missing from owner sessions';end if;
 if exists(select 1 from public.device_access_authorizations where id=grant_id
   and (payment_id is not null or voucher_id is not null or binding_id is not null or payment_webhook_event_id is not null))
   then raise exception 'Free claim borrowed another entitlement';end if;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest') is not null
   then raise exception 'New-only device offered twice';end if;
 update public.device_access_authorizations set access_expires_at=now()-interval '1 second' where id=grant_id;
 update public.guest_device_sessions set access_expires_at=now()-interval '1 second' where id=session_id;
 update public.free_time_settings set audience='every_24_hours' where account_id=account;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest') is not null
   then raise exception '24-hour cooldown ignored';end if;
 update public.free_time_claims set claimed_at=now()-interval '25 hours' where device_session_id=session_id;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest')<>30 then raise exception '24-hour cooldown did not clear';end if;
 update public.free_time_settings set audience='returning_after_days',repeat_days=3 where account_id=account;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:71',
   'AA:00:00:00:00:70','Fixture Guest') is not null
   then raise exception 'New device received returning offer';end if;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest') is not null
   then raise exception 'Selected-day cooldown ignored';end if;
 update public.free_time_claims set claimed_at=now()-interval '4 days' where device_session_id=session_id;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest')<>30 then raise exception 'Returning device offer missing';end if;
 update public.free_time_settings set enabled=false where account_id=account;
 if public.available_free_time(account,'fixture-free-site','10:00:00:00:00:70',
   'AA:00:00:00:00:70','Fixture Guest') is not null then raise exception 'Disabled offer remains visible';end if;
end;$$;

-- An unconfirmed reservation does not spend eligibility forever.
update public.free_time_settings set enabled=true,audience='new_only'
 where account_id=current_setting('test.free_account')::uuid;
select set_config('test.free_pending',public.claim_free_time(current_setting('test.free_account')::uuid,
 decode(repeat('b',64),'hex'),'10:00:00:00:00:72','AA:00:00:00:00:70',
 '192.0.2.72'::inet,'Fixture Guest',0::smallint,'fixture-free-site',1::bigint)::text,false);
update public.free_time_claims set claimed_at=now()-interval '11 minutes'
 where device_session_id=current_setting('test.free_pending')::uuid;
update public.device_access_authorizations set created_at=now()-interval '11 minutes'
 where device_session_id=current_setting('test.free_pending')::uuid;
do $$ begin
 if public.available_free_time(current_setting('test.free_account')::uuid,'fixture-free-site',
   '10:00:00:00:00:72','AA:00:00:00:00:70','Fixture Guest')<>30
   then raise exception 'Unconfirmed expired reservation consumed eligibility';end if;
 if public.claim_device_access_attempt((select id from public.device_access_authorizations
   where device_session_id=current_setting('test.free_pending')::uuid))
   then raise exception 'Stale free reservation was authorized';end if;
 if not exists(select 1 from public.device_access_authorizations
   where device_session_id=current_setting('test.free_pending')::uuid and status='failed')
   then raise exception 'Stale free reservation was not closed';end if;
end;$$;

-- Both the owner role and the account predicate are required for settings and history.
set role authenticated;
update public.free_time_settings set duration_minutes=45,
  offer_eyebrow='Welcome gift',offer_title='Enjoy {duration}',
  offer_description='Tap to claim this device offer.',claim_button_label='Connect free',
  dismiss_button_label='Maybe later'
 where account_id=current_setting('test.free_account')::uuid;
do $$ begin
 if not exists(select 1 from public.free_time_settings
   where account_id=current_setting('test.free_account')::uuid and duration_minutes=45
     and offer_eyebrow='Welcome gift' and offer_title='Enjoy {duration}'
     and claim_button_label='Connect free' and dismiss_button_label='Maybe later')
   then raise exception 'Owner cannot edit their own offer';end if;
 begin
   update public.free_time_settings set claim_button_label=repeat('x',51)
     where account_id=current_setting('test.free_account')::uuid;
   raise exception 'TEST: Oversized claim label was accepted';
 exception when check_violation then null;end;
end;$$;
select set_config('request.jwt.claim.sub','82000000-0000-4000-8000-000000000002',false);
insert into public.free_time_settings(account_id,enabled,duration_minutes,audience,repeat_days)
 select account_id,false,20,'new_only',7 from public.account_memberships
 where user_id='82000000-0000-4000-8000-000000000002';
do $$ begin
 if exists(select 1 from public.free_time_settings where account_id=current_setting('test.free_account')::uuid)
   or exists(select 1 from public.free_time_claims where account_id=current_setting('test.free_account')::uuid)
   then raise exception 'Another account can see free time data';end if;
 begin
   perform public.available_free_time(current_setting('test.free_account')::uuid,'fixture-free-site',
     '10:00:00:00:00:70','AA:00:00:00:00:70','Fixture Guest');
   raise exception 'TEST: Authenticated user called service-only eligibility';
 exception when insufficient_privilege then null;end;
end;$$;
reset role;
rollback;
