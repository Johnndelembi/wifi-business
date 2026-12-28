begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('84000000-0000-4000-8000-000000000001','void-owner@example.invalid','{"name":"Void owner"}'),
 ('84000000-0000-4000-8000-000000000002','void-agent@example.invalid','{"name":"Void agent"}'),
 ('84000000-0000-4000-8000-000000000003','void-other@example.invalid','{"name":"Void other owner"}');
select set_config('test.void_account',(select account_id::text from public.account_memberships
  where user_id='84000000-0000-4000-8000-000000000001'),false);
update public.account_memberships set account_id=current_setting('test.void_account')::uuid,
  role='voucher_agent' where user_id='84000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.role','service_role',false);
insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
 values('84000000-0000-4000-8000-000000000004',current_setting('test.void_account')::uuid,
 'Void fixture package',1000,60);
insert into public.access_points(id,account_id,serial_number,registered_mac,name,ssid_name,status,
  controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
 values('84000000-0000-4000-8000-000000000005',current_setting('test.void_account')::uuid,
 'FIXTURE-VOID-01','AA:00:00:00:00:84','Fixture void AP','Fixture Guest','connected',
 'fixture-void-site','AA:00:00:00:00:84',now(),now(),'adopted');
update public.portal_settings set published=true where account_id=current_setting('test.void_account')::uuid;
select public.issue_voucher_batch(current_setting('test.void_account')::uuid,
 '84000000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000006',
 '84000000-0000-4000-8000-000000000004',jsonb_build_array(
 jsonb_build_object('digest',repeat('a',64),'ciphertext',repeat('x',80)),
 jsonb_build_object('digest',repeat('b',64),'ciphertext',repeat('x',80)),
 jsonb_build_object('digest',repeat('c',64),'ciphertext',repeat('x',80))));
select public.issue_voucher_batch(current_setting('test.void_account')::uuid,
 '84000000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000007',
 '84000000-0000-4000-8000-000000000004',jsonb_build_array(
 jsonb_build_object('digest',repeat('d',64),'ciphertext',repeat('x',80))));
select set_config('test.void_a_id',(select id::text from public.vouchers
  where account_id=current_setting('test.void_account')::uuid and code_digest=repeat('a',64)),false);
select set_config('test.void_b_id',(select id::text from public.vouchers
  where account_id=current_setting('test.void_account')::uuid and code_digest=repeat('b',64)),false);
select set_config('test.void_c_id',(select id::text from public.vouchers
  where account_id=current_setting('test.void_account')::uuid and code_digest=repeat('c',64)),false);
select set_config('test.void_d_id',(select id::text from public.vouchers
  where account_id=current_setting('test.void_account')::uuid and code_digest=repeat('d',64)),false);
-- A prior attempt may leave a timestamp even while the voucher is still unused.
update public.vouchers set redeemed_at=now() where id=current_setting('test.void_b_id')::uuid;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000001',false);
do $$ declare code_id uuid:=current_setting('test.void_a_id')::uuid; begin
 if public.transfer_unused_vouchers(
   (select id from public.account_memberships where user_id='84000000-0000-4000-8000-000000000002'),
   array[current_setting('test.void_d_id')::uuid])<>1 then
   raise exception 'Owner could not transfer voucher before deletion check';end if;
 if not public.void_unused_voucher(code_id) then raise exception 'Owner could not delete unused voucher';end if;
 if public.void_unused_voucher(code_id) then raise exception 'Deleted voucher was deleted twice';end if;
 if not exists(select 1 from public.vouchers where id=code_id and status='void'
   and voided_at is not null and voided_by='84000000-0000-4000-8000-000000000001')
   then raise exception 'Deleted voucher lost its audit or digest';end if;
end;$$;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000002',false);
do $$ declare transferred_id uuid:=current_setting('test.void_d_id')::uuid;
 other_id uuid:=current_setting('test.void_b_id')::uuid; begin
 if public.void_unused_voucher(other_id) then raise exception 'Agent deleted an owner voucher';end if;
 if public.void_unused_voucher(transferred_id) then
   raise exception 'Agent deleted a transferred owner voucher';end if;
end;$$;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000003',false);
do $$ begin
 if public.void_unused_voucher(current_setting('test.void_b_id')::uuid)
   then raise exception 'Another account deleted this voucher';end if;
end;$$;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000001',false);
do $$ begin
 if not public.void_unused_voucher(current_setting('test.void_b_id')::uuid)
   then raise exception 'Unused voucher with an earlier attempt could not be deleted';end if;
 if not exists(select 1 from public.vouchers where id=current_setting('test.void_b_id')::uuid
   and status='void' and redeemed_at is not null)
   then raise exception 'Earlier attempt timestamp was not retained';end if;
end;$$;
reset role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ begin
 begin
   perform public.redeem_voucher(current_setting('test.void_account')::uuid,repeat('a',64),
     decode(repeat('a',64),'hex'),'10:00:00:00:00:84','AA:00:00:00:00:84',
     '192.0.2.84'::inet,'Fixture Guest',0::smallint,'fixture-void-site',1::bigint);
   raise exception 'TEST: Deleted code was redeemed';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('test.void_pending',public.redeem_voucher(current_setting('test.void_account')::uuid,
 repeat('c',64),decode(repeat('c',64),'hex'),'10:00:00:00:00:85','AA:00:00:00:00:84',
 '192.0.2.85'::inet,'Fixture Guest',0::smallint,'fixture-void-site',1::bigint)::text,false);
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000001',false);
do $$ begin
 if public.void_unused_voucher(current_setting('test.void_c_id')::uuid)
   then raise exception 'Connecting voucher was deleted';end if;
end;$$;
reset role;
rollback;
