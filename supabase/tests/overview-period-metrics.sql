begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('85000000-0000-4000-8000-000000000001','metrics-owner@example.invalid','{"name":"Metrics owner fixture"}'),
 ('85000000-0000-4000-8000-000000000002','metrics-other@example.invalid','{"name":"Other metrics owner fixture"}');
select set_config('request.jwt.claim.role','service_role',false);
select set_config('request.jwt.claim.sub','85000000-0000-4000-8000-000000000001',false);
select set_config('test.metrics_account',
  (select account_id::text from public.account_memberships
    where user_id='85000000-0000-4000-8000-000000000001'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email) values
 ('85000000-0000-4000-8000-000000000003',current_setting('test.metrics_account')::uuid,
  '85000000-0000-4000-8000-000000000001','metrics-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data) values
 ('85000000-0000-4000-8000-000000000003','metrics-agent@example.invalid','{"name":"Metrics agent fixture"}');
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,
  status,controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
values ('85000000-0000-4000-8000-000000000004',current_setting('test.metrics_account')::uuid,
  'FIXTURE-METRICS-AP','AA:00:00:00:00:90','Metrics fixture AP','Metrics Guest','connected',
  'metrics-site','AA:00:00:00:00:90',now(),now(),'adopted');
insert into public.guest_device_sessions(id,account_id,token_hash,access_method,device_reference,
  access_point_reference,omada_client_ip,omada_ssid_name,omada_radio_id,omada_site_id,
  omada_timestamp_ms,state,controller_confirmed_at,access_expires_at)
values
 ('85000000-0000-4000-8000-000000000005',current_setting('test.metrics_account')::uuid,
  decode(repeat('a',64),'hex'),'voucher','10:00:00:00:00:90','AA:00:00:00:00:90',
  '192.0.2.90','Metrics Guest',0,'metrics-site',1,'online',now()-interval '1 minute',
  now()+interval '1 hour'),
 ('85000000-0000-4000-8000-000000000006',current_setting('test.metrics_account')::uuid,
  decode(repeat('b',64),'hex'),'voucher','10:00:00:00:00:90','AA:00:00:00:00:90',
  '192.0.2.90','Metrics Guest',0,'metrics-site',1,'online',now()-interval '30 seconds',
  now()+interval '1 hour'),
 ('85000000-0000-4000-8000-000000000007',current_setting('test.metrics_account')::uuid,
  decode(repeat('c',64),'hex'),'payment','10:00:00:00:00:91','AA:00:00:00:00:90',
  '192.0.2.91','Metrics Guest',0,'metrics-site',1,'checkout',null,null),
 ('85000000-0000-4000-8000-000000000011',current_setting('test.metrics_account')::uuid,
  decode(repeat('d',64),'hex'),'voucher','10:00:00:00:00:91','AA:00:00:00:00:90',
  '192.0.2.91','Metrics Guest',0,'metrics-site',1,'expired',
  (date_trunc('month',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam')-interval '1 day',
  (date_trunc('month',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam')-interval '1 day'+interval '1 hour');
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
values ('85000000-0000-4000-8000-000000000008',current_setting('test.metrics_account')::uuid,
  'Metrics package',1000,60);
insert into public.voucher_batches(id,account_id,request_id,package_id,created_by,quantity)
values ('85000000-0000-4000-8000-000000000009',current_setting('test.metrics_account')::uuid,
  '85000000-0000-4000-8000-000000000010','85000000-0000-4000-8000-000000000008',
  '85000000-0000-4000-8000-000000000001',1);
insert into public.vouchers(account_id,batch_id,created_by,code_digest,code_ciphertext,
  package_name_snapshot,duration_minutes_snapshot,price_tzs_snapshot,status,device_session_id,
  redeemed_at,used_at)
values (current_setting('test.metrics_account')::uuid,'85000000-0000-4000-8000-000000000009',
  '85000000-0000-4000-8000-000000000001',repeat('e',64),repeat('x',80),
  'Metrics package',60,1000,'used','85000000-0000-4000-8000-000000000005',now(),now());
insert into public.payments(account_id,package_name_snapshot,duration_minutes_snapshot,
  amount_tzs,customer_phone,reference,provider_mode,status,paid_at)
values
 (current_setting('test.metrics_account')::uuid,'Metrics package',60,500,'0700000001',
  'metrics-live-today','live','succeeded',now()),
 (current_setting('test.metrics_account')::uuid,'Metrics package',60,200,'0700000001',
  'metrics-live-yesterday','live','succeeded',
  (date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam')-interval '1 second'),
 (current_setting('test.metrics_account')::uuid,'Metrics package',60,900,'0700000001',
  'metrics-test','test','succeeded',now()),
 (current_setting('test.metrics_account')::uuid,'Metrics package',60,700,'0700000001',
  'metrics-failed','live','failed',now()),
 (current_setting('test.metrics_account')::uuid,'Metrics package',60,600,'0700000001',
  'metrics-future','live','succeeded',now()+interval '1 day');

do $$ declare metrics jsonb; day_start timestamptz; week_start timestamptz;
  month_start timestamptz; expected_week integer; expected_month integer;
begin
  day_start:=date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam';
  week_start:=date_trunc('week',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam';
  month_start:=date_trunc('month',now() at time zone 'Africa/Dar_es_Salaam')
    at time zone 'Africa/Dar_es_Salaam';
  metrics:=public.owner_period_metrics('day');
  if (metrics->>'periodStart')::timestamptz<>day_start or
    (metrics->>'revenueTzs')::integer<>1500 or
    (metrics->>'voucherRevenueTzs')::integer<>1000 or
    (metrics->>'mobileRevenueTzs')::integer<>500 or
    (metrics->>'totalUsers')::integer<>2 or metrics->>'dataTrackedSince' is not null then
    raise exception 'Daily totals include checkout, repeat device, test or future income';
  end if;
  expected_week:=1500+case when day_start>week_start then 200 else 0 end;
  expected_month:=1500+case when day_start>month_start then 200 else 0 end;
  metrics:=public.owner_period_metrics('week');
  if (metrics->>'periodStart')::timestamptz<>week_start or
    (metrics->>'revenueTzs')::integer<>expected_week or
    (metrics->>'totalUsers')::integer<>2 then
    raise exception 'Week boundary is not Tanzania Monday';
  end if;
  metrics:=public.owner_period_metrics('month');
  if (metrics->>'periodStart')::timestamptz<>month_start or
    (metrics->>'revenueTzs')::integer<>expected_month then
    raise exception 'Month boundary is not Tanzania month start';
  end if;
end;$$;

select set_config('test.metrics_sample',(now()-interval '1 second')::text,false);
do $$ declare sample_at timestamptz := current_setting('test.metrics_sample')::timestamptz;
  snapshot jsonb;
begin
  snapshot:=jsonb_build_array(
    jsonb_build_object('mac','10:00:00:00:00:90','ssid','Metrics Guest',
      'downloadBytes',1000,'uploadBytes',500),
    jsonb_build_object('mac','10:00:00:00:00:91','ssid','Metrics Guest',
      'downloadBytes',900,'uploadBytes',900));
  if public.record_guest_traffic('85000000-0000-4000-8000-000000000004',sample_at,snapshot)<>1
    then raise exception 'Only confirmed client traffic may establish a baseline';end if;
  if (select download_bytes+upload_bytes from public.account_daily_data_usage
    where account_id=current_setting('test.metrics_account')::uuid)<>0 then
    raise exception 'Initial counters were misreported as new traffic';end if;
  if public.record_guest_traffic('85000000-0000-4000-8000-000000000004',sample_at,snapshot)<>0
    then raise exception 'Duplicate observation was accepted';end if;
  snapshot:=jsonb_build_array(jsonb_build_object('mac','10:00:00:00:00:90',
    'ssid','Metrics Guest','downloadBytes',2500,'uploadBytes',700));
  if public.record_guest_traffic('85000000-0000-4000-8000-000000000004',
    sample_at+interval '1 millisecond',snapshot)<>1 then
    raise exception 'Later traffic snapshot missing';end if;
  snapshot:=jsonb_build_array(jsonb_build_object('mac','10:00:00:00:00:90',
    'ssid','Metrics Guest','downloadBytes',100,'uploadBytes',50));
  perform public.record_guest_traffic('85000000-0000-4000-8000-000000000004',
    sample_at+interval '2 milliseconds',snapshot);
  if (select download_bytes from public.account_daily_data_usage
    where account_id=current_setting('test.metrics_account')::uuid)<>1600 or
    (select upload_bytes from public.account_daily_data_usage
      where account_id=current_setting('test.metrics_account')::uuid)<>250 then
    raise exception 'Counter delta or reset was counted incorrectly';
  end if;
  perform public.record_guest_traffic('85000000-0000-4000-8000-000000000004',
    sample_at+interval '1 millisecond',snapshot);
  if (select download_bytes+upload_bytes from public.account_daily_data_usage
    where account_id=current_setting('test.metrics_account')::uuid)<>1850 then
    raise exception 'Late snapshot changed traffic totals';end if;
  if (public.owner_period_metrics('day')->>'downloadBytes')::integer<>1600 or
    (public.owner_period_metrics('day')->>'uploadBytes')::integer<>250 or
    public.owner_period_metrics('day')->>'dataTrackedSince' is null or
    (public.owner_period_metrics('month')->>'totalUsers')::integer<>2 then
    raise exception 'Period metrics omitted measured traffic';end if;
  begin
    perform public.record_guest_traffic('85000000-0000-4000-8000-000000000004',
      sample_at+interval '3 milliseconds',
      '[{"mac":"10:00:00:00:00:90","ssid":"Metrics Guest","downloadBytes":"100","uploadBytes":1}]');
    raise exception 'TEST: String traffic counter was accepted';
  exception when raise_exception then
    if SQLERRM like 'TEST:%' then raise;end if;
  end;
end;$$;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','85000000-0000-4000-8000-000000000001',false);
do $$ begin
  if (select count(*) from public.account_daily_data_usage)<>1 then
    raise exception 'Owner cannot read own traffic';end if;
  begin
    perform public.record_guest_traffic('85000000-0000-4000-8000-000000000004',now(),'[]');
    raise exception 'TEST: Owner forged controller traffic';
  exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','85000000-0000-4000-8000-000000000002',false);
do $$ begin
  if (select count(*) from public.account_daily_data_usage)<>0 or
    (public.owner_period_metrics('day')->>'revenueTzs')::integer<>0 then
    raise exception 'Another owner can see account metrics';end if;
end;$$;
select set_config('request.jwt.claim.sub','85000000-0000-4000-8000-000000000003',false);
do $$ begin
  if (select count(*) from public.account_daily_data_usage)<>0 then
    raise exception 'Agent can read owner traffic';end if;
  begin
    perform public.owner_period_metrics('day');
    raise exception 'TEST: Agent read owner metrics';
  exception when raise_exception then
    if SQLERRM like 'TEST:%' then raise;end if;
  end;
end;$$;
rollback;
