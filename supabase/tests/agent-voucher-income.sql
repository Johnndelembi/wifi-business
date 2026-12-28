begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('89000000-0000-4000-8000-000000000001','income-owner@example.invalid','{"name":"Income owner"}'),
 ('89000000-0000-4000-8000-000000000002','income-other@example.invalid','{"name":"Other income owner"}'),
 ('89000000-0000-4000-8000-000000000008','income-empty@example.invalid','{"name":"Empty income owner"}');
select set_config('test.income_account',
 (select account_id::text from public.account_memberships
  where user_id='89000000-0000-4000-8000-000000000001'),false);
select set_config('test.income_other_account',
 (select account_id::text from public.account_memberships
  where user_id='89000000-0000-4000-8000-000000000002'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email) values
 ('89000000-0000-4000-8000-000000000003',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000001','income-agent-a@example.invalid'),
 ('89000000-0000-4000-8000-000000000004',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000001','income-agent-b@example.invalid'),
 ('89000000-0000-4000-8000-000000000005',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000001','income-agent-c@example.invalid'),
 ('89000000-0000-4000-8000-000000000006',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000001','income-agent-zero@example.invalid'),
 ('89000000-0000-4000-8000-000000000007',current_setting('test.income_other_account')::uuid,
  '89000000-0000-4000-8000-000000000002','income-foreign-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data) values
 ('89000000-0000-4000-8000-000000000003','income-agent-a@example.invalid','{"name":"Agent A"}'),
 ('89000000-0000-4000-8000-000000000004','income-agent-b@example.invalid','{"name":"Agent B"}'),
 ('89000000-0000-4000-8000-000000000005','income-agent-c@example.invalid','{"name":"Agent C"}'),
 ('89000000-0000-4000-8000-000000000006','income-agent-zero@example.invalid','{"name":"Zero agent"}'),
 ('89000000-0000-4000-8000-000000000007','income-foreign-agent@example.invalid','{"name":"Foreign agent"}');
select set_config('test.income_agent_a',(select id::text from public.account_memberships
 where user_id='89000000-0000-4000-8000-000000000003'),false);
select set_config('test.income_agent_b',(select id::text from public.account_memberships
 where user_id='89000000-0000-4000-8000-000000000004'),false);
select set_config('test.income_agent_c',(select id::text from public.account_memberships
 where user_id='89000000-0000-4000-8000-000000000005'),false);
select set_config('test.income_agent_zero',(select id::text from public.account_memberships
 where user_id='89000000-0000-4000-8000-000000000006'),false);
select set_config('test.income_agent_foreign',(select id::text from public.account_memberships
 where user_id='89000000-0000-4000-8000-000000000007'),false);
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes) values
 ('89000000-0000-4000-8000-000000000010',current_setting('test.income_account')::uuid,
  'Income package',1000,60),
 ('89000000-0000-4000-8000-000000000011',current_setting('test.income_other_account')::uuid,
  'Foreign package',1000,60);
insert into public.voucher_batches(id,account_id,request_id,package_id,created_by,quantity) values
 ('89000000-0000-4000-8000-000000000012',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000013','89000000-0000-4000-8000-000000000010',
  '89000000-0000-4000-8000-000000000001',8),
 ('89000000-0000-4000-8000-000000000016',current_setting('test.income_account')::uuid,
  '89000000-0000-4000-8000-000000000017','89000000-0000-4000-8000-000000000010',
  '89000000-0000-4000-8000-000000000005',1),
 ('89000000-0000-4000-8000-000000000014',current_setting('test.income_other_account')::uuid,
  '89000000-0000-4000-8000-000000000015','89000000-0000-4000-8000-000000000011',
  '89000000-0000-4000-8000-000000000002',1);
insert into public.guest_device_sessions(id,account_id,token_hash,access_method,state,
 controller_confirmed_at)
select ('89000000-0000-4000-8001-'||lpad(n::text,12,'0'))::uuid,
 case when n=201 then current_setting('test.income_other_account')::uuid
   else current_setting('test.income_account')::uuid end,
 decode(lpad(to_hex(n),64,'0'),'hex'),'voucher','online',now()
from (select generate_series(1,9) as n union all select 201) numbers;

with fixture(n,status,price_tzs,agent_key,timing) as (values
 (1,'used',1000,'a','today'),
 (2,'used',2000,'b','today'),
 (3,'used',500,null,'today'),
 (4,'used',300,'a','yesterday'),
 (5,'used',700,'a','future'),
 (6,'used',600,'c','today'),
 (7,'unused',1500,'a',null),
 (8,'redeeming',1200,'a',null),
 (9,'unused',1800,'a',null),
 (201,'used',900,'foreign','today')
), bounds as (
 select date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam' as day_start
)
insert into public.vouchers(id,account_id,batch_id,created_by,code_digest,
 code_ciphertext,package_name_snapshot,duration_minutes_snapshot,price_tzs_snapshot,
 status,device_session_id,used_at,assigned_membership_id,assigned_at)
select ('89000000-0000-4000-9000-'||lpad(f.n::text,12,'0'))::uuid,
 case when f.n=201 then current_setting('test.income_other_account')::uuid
   else current_setting('test.income_account')::uuid end,
 case when f.n=201 then '89000000-0000-4000-8000-000000000014'::uuid
   when f.n=6 then '89000000-0000-4000-8000-000000000016'::uuid
   else '89000000-0000-4000-8000-000000000012'::uuid end,
 case when f.n=201 then '89000000-0000-4000-8000-000000000002'::uuid
   when f.agent_key='c' then '89000000-0000-4000-8000-000000000005'::uuid
   else '89000000-0000-4000-8000-000000000001'::uuid end,
 lpad(to_hex(f.n),64,'0'),repeat('x',80),'Income package',60,f.price_tzs,
 f.status,
 case when f.status<>'unused' then
   ('89000000-0000-4000-8001-'||lpad(f.n::text,12,'0'))::uuid else null end,
 case f.timing when 'today' then now()
   when 'yesterday' then bounds.day_start-interval '1 second'
   when 'future' then now()+interval '1 day' else null end,
 case f.agent_key when 'a' then current_setting('test.income_agent_a')::uuid
   when 'b' then current_setting('test.income_agent_b')::uuid
   when 'c' then current_setting('test.income_agent_c')::uuid
   when 'foreign' then current_setting('test.income_agent_foreign')::uuid
   else null end,
 case when f.agent_key is null then null else now() end
from fixture f cross join bounds;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000001',false);
do $$ begin
 if public.transfer_unused_vouchers(current_setting('test.income_agent_b')::uuid,
   array['89000000-0000-4000-9000-000000000009'::uuid])<>1 then
   raise exception 'Reassignment fixture failed';end if;
end;$$;
reset role;
update public.vouchers set status='used',
 device_session_id='89000000-0000-4000-8001-000000000009',used_at=now()
 where id='89000000-0000-4000-9000-000000000009';
update public.account_memberships set status='removed'
 where id=current_setting('test.income_agent_c')::uuid;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000001',false);
do $$ declare metrics jsonb; agent_a jsonb; agent_b jsonb; agent_c jsonb; agent_zero jsonb;
 day_start timestamptz; week_start timestamptz; month_start timestamptz;
 expected_week integer; expected_month integer;
begin
 day_start:=date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 week_start:=date_trunc('week',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 month_start:=date_trunc('month',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 metrics:=public.owner_period_metrics('day');
 if (metrics->>'periodStart')::timestamptz<>day_start or
   (metrics->>'voucherRevenueTzs')::integer<>5900 or
   (metrics->>'agentVoucherIncomeTzs')::integer<>5400 or
   jsonb_array_length(metrics->'agentVoucherIncome')<>4 then
   raise exception 'Daily agent income includes missing, pending or foreign vouchers: %',metrics;end if;
 select value into agent_a from jsonb_array_elements(metrics->'agentVoucherIncome') as rows(value)
  where value->>'membershipId'=current_setting('test.income_agent_a');
 select value into agent_b from jsonb_array_elements(metrics->'agentVoucherIncome') as rows(value)
  where value->>'membershipId'=current_setting('test.income_agent_b');
 select value into agent_c from jsonb_array_elements(metrics->'agentVoucherIncome') as rows(value)
  where value->>'membershipId'=current_setting('test.income_agent_c');
 select value into agent_zero from jsonb_array_elements(metrics->'agentVoucherIncome') as rows(value)
  where value->>'membershipId'=current_setting('test.income_agent_zero');
 if (agent_a->>'incomeTzs')::integer<>1000 or (agent_a->>'usedVouchers')::integer<>1 or
   (agent_b->>'incomeTzs')::integer<>3800 or (agent_b->>'usedVouchers')::integer<>2 or
   (agent_c->>'incomeTzs')::integer<>600 or agent_c->>'status'<>'removed' or
   (agent_zero->>'incomeTzs')::integer<>0 or (agent_zero->>'usedVouchers')::integer<>0 then
   raise exception 'Agent income assigned to the wrong current or former holder';end if;
 if metrics<>public.owner_period_metrics('day') then
   raise exception 'Repeated income read changed the result';end if;
 expected_week:=5400+case when day_start>week_start then 300 else 0 end;
 expected_month:=5400+case when day_start>month_start then 300 else 0 end;
 metrics:=public.owner_period_metrics('week');
 if (metrics->>'periodStart')::timestamptz<>week_start or
   (metrics->>'agentVoucherIncomeTzs')::integer<>expected_week then
   raise exception 'Week agent income did not use Tanzania Monday boundary';end if;
 metrics:=public.owner_period_metrics('month');
 if (metrics->>'periodStart')::timestamptz<>month_start or
   (metrics->>'agentVoucherIncomeTzs')::integer<>expected_month then
   raise exception 'Month agent income did not use Tanzania month boundary';end if;
end;$$;

select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000002',false);
do $$ declare metrics jsonb; begin
 metrics:=public.owner_period_metrics('day');
 if (metrics->>'agentVoucherIncomeTzs')::integer<>900 or
   jsonb_array_length(metrics->'agentVoucherIncome')<>1 or
   metrics->'agentVoucherIncome'->0->>'membershipId'<>current_setting('test.income_agent_foreign') then
   raise exception 'Owner read another account agent income';end if;
end;$$;
do $$ begin
 begin
  perform public.agent_voucher_income('day');
  raise exception 'TEST: Owner read agent-only income';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000008',false);
do $$ declare metrics jsonb; begin
 metrics:=public.owner_period_metrics('day');
 if (metrics->>'agentVoucherIncomeTzs')::integer<>0 or
   metrics->>'voucherRevenueTzs'<>'0' or
   metrics->'agentVoucherIncome'<>'[]'::jsonb then
   raise exception 'Owner without agents did not receive an empty breakdown';end if;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000003',false);
do $$ declare metrics jsonb; day_start timestamptz; week_start timestamptz;
 month_start timestamptz; expected_week integer; expected_month integer;
begin
 day_start:=date_trunc('day',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 week_start:=date_trunc('week',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 month_start:=date_trunc('month',now() at time zone 'Africa/Dar_es_Salaam')
   at time zone 'Africa/Dar_es_Salaam';
 metrics:=public.agent_voucher_income('day');
 if (metrics->>'periodStart')::timestamptz<>day_start or
   (metrics->>'incomeTzs')::integer<>1000 or (metrics->>'usedVouchers')::integer<>1 or
   jsonb_array_length(metrics->'days')<>1 or
   (metrics->'days'->0->>'incomeTzs')::integer<>1000 then
   raise exception 'Agent daily income included another holder or invalid status: %',metrics;end if;
 expected_week:=1000+case when day_start>week_start then 300 else 0 end;
 expected_month:=1000+case when day_start>month_start then 300 else 0 end;
 metrics:=public.agent_voucher_income('week');
 if (metrics->>'periodStart')::timestamptz<>week_start or
   (metrics->>'incomeTzs')::integer<>expected_week or
   jsonb_array_length(metrics->'days')<>((now() at time zone 'Africa/Dar_es_Salaam')::date
     - (week_start at time zone 'Africa/Dar_es_Salaam')::date + 1) then
   raise exception 'Agent weekly daily rows or Tanzania boundary are wrong';end if;
 metrics:=public.agent_voucher_income('month');
 if (metrics->>'periodStart')::timestamptz<>month_start or
   (metrics->>'incomeTzs')::integer<>expected_month or
   jsonb_array_length(metrics->'days')<>((now() at time zone 'Africa/Dar_es_Salaam')::date
     - (month_start at time zone 'Africa/Dar_es_Salaam')::date + 1) then
   raise exception 'Agent monthly daily rows or Tanzania boundary are wrong';end if;
 begin
  perform public.owner_period_metrics('day');
  raise exception 'TEST: Agent read owner income';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000004',false);
do $$ declare metrics jsonb; begin
 metrics:=public.agent_voucher_income('day');
 if (metrics->>'incomeTzs')::integer<>3800 or (metrics->>'usedVouchers')::integer<>2 then
   raise exception 'Reassigned voucher income did not reach final holder';end if;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000006',false);
do $$ declare metrics jsonb; begin
 metrics:=public.agent_voucher_income('day');
 if (metrics->>'incomeTzs')::integer<>0 or (metrics->>'usedVouchers')::integer<>0 or
   jsonb_array_length(metrics->'days')<>1 or
   (metrics->'days'->0->>'incomeTzs')::integer<>0 then
   raise exception 'Zero-income agent did not receive a zero daily row';end if;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000007',false);
do $$ declare metrics jsonb; begin
 metrics:=public.agent_voucher_income('day');
 if (metrics->>'incomeTzs')::integer<>900 or (metrics->>'usedVouchers')::integer<>1 then
   raise exception 'Foreign agent saw another account income';end if;
end;$$;
select set_config('request.jwt.claim.sub','89000000-0000-4000-8000-000000000005',false);
do $$ begin
 begin
  perform public.agent_voucher_income('day');
  raise exception 'TEST: Removed agent read historic income';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
do $$ begin
 if has_function_privilege('anon','public.owner_period_metrics(text)','EXECUTE') or
   has_function_privilege('anon','public.agent_voucher_income(text)','EXECUTE') or
   has_function_privilege('service_role','public.agent_voucher_income(text)','EXECUTE') then
   raise exception 'Unauthorized role can call an income metric';end if;
end;$$;
rollback;
