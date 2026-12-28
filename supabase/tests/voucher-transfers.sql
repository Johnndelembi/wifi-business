begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('88000000-0000-4000-8000-000000000001','transfer-owner@example.invalid',
  '{"name":"Transfer owner"}'),
 ('88000000-0000-4000-8000-000000000002','transfer-other@example.invalid',
  '{"name":"Other transfer owner"}');
select set_config('test.transfer_account',(select account_id::text from public.account_memberships
  where user_id='88000000-0000-4000-8000-000000000001'),false);
select set_config('test.transfer_other_account',(select account_id::text from public.account_memberships
  where user_id='88000000-0000-4000-8000-000000000002'),false);
insert into public.agent_identity_reservations(user_id,account_id,created_by,email) values
 ('88000000-0000-4000-8000-000000000003',current_setting('test.transfer_account')::uuid,
  '88000000-0000-4000-8000-000000000001','transfer-agent-one@example.invalid'),
 ('88000000-0000-4000-8000-000000000004',current_setting('test.transfer_account')::uuid,
  '88000000-0000-4000-8000-000000000001','transfer-agent-two@example.invalid'),
 ('88000000-0000-4000-8000-000000000005',current_setting('test.transfer_other_account')::uuid,
  '88000000-0000-4000-8000-000000000002','transfer-foreign-agent@example.invalid');
insert into auth.users(id,email,raw_user_meta_data) values
 ('88000000-0000-4000-8000-000000000003','transfer-agent-one@example.invalid',
  '{"name":"Transfer agent one"}'),
 ('88000000-0000-4000-8000-000000000004','transfer-agent-two@example.invalid',
  '{"name":"Transfer agent two"}'),
 ('88000000-0000-4000-8000-000000000005','transfer-foreign-agent@example.invalid',
  '{"name":"Foreign transfer agent"}');
select set_config('test.transfer_agent_one',(select id::text from public.account_memberships
  where user_id='88000000-0000-4000-8000-000000000003'),false);
select set_config('test.transfer_agent_two',(select id::text from public.account_memberships
  where user_id='88000000-0000-4000-8000-000000000004'),false);
select set_config('test.transfer_agent_foreign',(select id::text from public.account_memberships
  where user_id='88000000-0000-4000-8000-000000000005'),false);
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes) values
 ('88000000-0000-4000-8000-000000000006',current_setting('test.transfer_account')::uuid,
  'Transfer package',1500,60),
 ('88000000-0000-4000-8000-000000000007',current_setting('test.transfer_other_account')::uuid,
  'Other package',1500,60);
select set_config('request.jwt.claim.role','service_role',false);
select public.issue_voucher_batch(current_setting('test.transfer_account')::uuid,
 '88000000-0000-4000-8000-000000000001','88000000-0000-4000-8000-000000000008',
 '88000000-0000-4000-8000-000000000006',jsonb_build_array(
 jsonb_build_object('digest',repeat('a',64),'ciphertext',repeat('x',80)),
 jsonb_build_object('digest',repeat('b',64),'ciphertext',repeat('x',80)),
 jsonb_build_object('digest',repeat('c',64),'ciphertext',repeat('x',80))));
select public.issue_voucher_batch(current_setting('test.transfer_other_account')::uuid,
 '88000000-0000-4000-8000-000000000002','88000000-0000-4000-8000-000000000009',
 '88000000-0000-4000-8000-000000000007',jsonb_build_array(
 jsonb_build_object('digest',repeat('d',64),'ciphertext',repeat('x',80))));
do $$ begin
 begin
  perform public.issue_voucher_batch(current_setting('test.transfer_account')::uuid,
   '88000000-0000-4000-8000-000000000003','88000000-0000-4000-8000-000000000010',
   '88000000-0000-4000-8000-000000000006',jsonb_build_array(
   jsonb_build_object('digest',repeat('e',64),'ciphertext',repeat('x',80))));
  raise exception 'TEST: Service role issued a batch for an agent';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('test.transfer_a',(select id::text from public.vouchers
 where account_id=current_setting('test.transfer_account')::uuid and code_digest=repeat('a',64)),false);
select set_config('test.transfer_b',(select id::text from public.vouchers
 where account_id=current_setting('test.transfer_account')::uuid and code_digest=repeat('b',64)),false);
select set_config('test.transfer_c',(select id::text from public.vouchers
 where account_id=current_setting('test.transfer_account')::uuid and code_digest=repeat('c',64)),false);
select set_config('test.transfer_d',(select id::text from public.vouchers
 where account_id=current_setting('test.transfer_other_account')::uuid and code_digest=repeat('d',64)),false);

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000001',false);
do $$ declare a uuid:=current_setting('test.transfer_a')::uuid;
 b uuid:=current_setting('test.transfer_b')::uuid;begin
 if public.transfer_unused_vouchers(current_setting('test.transfer_agent_one')::uuid,
   array[a,b])<>2 then raise exception 'Owner transfer did not complete';end if;
 if public.transfer_unused_vouchers(current_setting('test.transfer_agent_one')::uuid,
   array[a,b])<>2 then raise exception 'Repeated transfer was not idempotent';end if;
 if (select count(*) from public.voucher_transfer_events where voucher_id in(a,b))<>2 then
   raise exception 'Repeated transfer duplicated audit history';end if;
 if public.transfer_unused_vouchers(current_setting('test.transfer_agent_two')::uuid,
   array[a])<>1 then raise exception 'Owner reassignment failed';end if;
 if (select count(*) from public.voucher_transfer_events where voucher_id=a)<>2 or
   not exists(select 1 from public.voucher_transfer_events where voucher_id=a
     and from_membership_id=current_setting('test.transfer_agent_one')::uuid
     and to_membership_id=current_setting('test.transfer_agent_two')::uuid
     and from_agent_name='Transfer agent one' and to_agent_name='Transfer agent two') then
   raise exception 'Reassignment lost previous holder history';end if;
 if not exists(select 1 from public.vouchers where id=a and status='unused'
   and price_tzs_snapshot=1500
   and created_by='88000000-0000-4000-8000-000000000001'
   and assigned_membership_id=current_setting('test.transfer_agent_two')::uuid) then
   raise exception 'Transfer changed the voucher entitlement or issuer';end if;
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_one')::uuid,
   array[b,b]);raise exception 'TEST: Duplicate voucher IDs transferred';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_foreign')::uuid,
   array[b]);raise exception 'TEST: Foreign agent received voucher';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_one')::uuid,
   array[current_setting('test.transfer_c')::uuid,current_setting('test.transfer_d')::uuid]);
  raise exception 'TEST: Mixed foreign batch transferred';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 if exists(select 1 from public.vouchers where id=current_setting('test.transfer_c')::uuid
   and assigned_membership_id is not null) then
   raise exception 'Failed mixed batch partially assigned a voucher';end if;
end;$$;

select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000003',false);
do $$ begin
 if (select count(*) from public.vouchers)<>1 or
   not exists(select 1 from public.vouchers where id=current_setting('test.transfer_b')::uuid)
   then raise exception 'First agent sees unassigned or reassigned codes';end if;
 if (select count(*) from public.voucher_transfer_events)<>0 then
   raise exception 'Agent can read owner transfer history';end if;
 if public.void_unused_voucher(current_setting('test.transfer_b')::uuid) then
   raise exception 'Agent deleted an owner-issued transferred code';end if;
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_two')::uuid,
   array[current_setting('test.transfer_b')::uuid]);
  raise exception 'TEST: Agent transferred a voucher';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000004',false);
do $$ begin
 if (select count(*) from public.vouchers)<>1 or
   not exists(select 1 from public.vouchers where id=current_setting('test.transfer_a')::uuid)
   then raise exception 'Second agent cannot see reassigned code';end if;
end;$$;
select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000002',false);
do $$ begin
 if (select count(*) from public.vouchers)<>1 or
   (select count(*) from public.voucher_transfer_events)<>0 then
   raise exception 'Foreign owner can read transfer inventory or history';end if;
end;$$;

reset role;
select set_config('request.jwt.claim.role','service_role',false);
update public.account_memberships set status='removed'
 where id=current_setting('test.transfer_agent_one')::uuid;
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000001',false);
do $$ begin
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_one')::uuid,
   array[current_setting('test.transfer_c')::uuid]);
  raise exception 'TEST: Paused agent received voucher';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
 if not public.void_unused_voucher(current_setting('test.transfer_b')::uuid) then
   raise exception 'Owner could not delete an assigned unused code';end if;
 begin
  perform public.transfer_unused_vouchers(current_setting('test.transfer_agent_two')::uuid,
   array[current_setting('test.transfer_b')::uuid]);
  raise exception 'TEST: Deleted voucher transferred';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
reset role;
do $$ begin
 if (select code_digest from public.vouchers
   where id=current_setting('test.transfer_a')::uuid)<>repeat('a',64) then
   raise exception 'Transfer changed the original voucher code digest';end if;
end;$$;
rollback;
