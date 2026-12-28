-- This fixture exists before the assignment migration to prove old agent-issued codes survive.
insert into auth.users(id,email,raw_user_meta_data)
 values('87000000-0000-4000-8000-000000000001','transfer-upgrade-owner@example.invalid',
  '{"name":"Transfer upgrade owner"}');
insert into public.agent_identity_reservations(user_id,account_id,created_by,email)
 select '87000000-0000-4000-8000-000000000002',m.account_id,
  '87000000-0000-4000-8000-000000000001','transfer-upgrade-agent@example.invalid'
 from public.account_memberships m where m.user_id='87000000-0000-4000-8000-000000000001';
insert into auth.users(id,email,raw_user_meta_data)
 values('87000000-0000-4000-8000-000000000002','transfer-upgrade-agent@example.invalid',
  '{"name":"Transfer upgrade agent"}');
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
 select '87000000-0000-4000-8000-000000000003',m.account_id,'Legacy agent package',1000,60
 from public.account_memberships m where m.user_id='87000000-0000-4000-8000-000000000001';
insert into public.voucher_batches(id,account_id,request_id,package_id,created_by,quantity)
 select '87000000-0000-4000-8000-000000000004',m.account_id,
  '87000000-0000-4000-8000-000000000005','87000000-0000-4000-8000-000000000003',
  '87000000-0000-4000-8000-000000000002',1
 from public.account_memberships m where m.user_id='87000000-0000-4000-8000-000000000001';
insert into public.vouchers(account_id,batch_id,created_by,code_digest,code_ciphertext,
  package_name_snapshot,duration_minutes_snapshot,price_tzs_snapshot)
 select m.account_id,'87000000-0000-4000-8000-000000000004',
  '87000000-0000-4000-8000-000000000002',repeat('f',64),repeat('x',80),
  'Legacy agent package',60,1000
 from public.account_memberships m where m.user_id='87000000-0000-4000-8000-000000000001';
