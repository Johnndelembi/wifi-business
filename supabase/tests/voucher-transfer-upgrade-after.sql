do $$ declare legacy_id uuid;begin
 select v.id into legacy_id from public.vouchers v
   where v.created_by='87000000-0000-4000-8000-000000000002' and v.code_digest=repeat('f',64);
 if legacy_id is null or not exists(
   select 1 from public.vouchers v join public.account_memberships m
     on m.id=v.assigned_membership_id and m.account_id=v.account_id
   where v.id=legacy_id and m.user_id='87000000-0000-4000-8000-000000000002'
     and v.assigned_at=v.created_at and v.assigned_by is null
 ) then raise exception 'Migration lost an old agent-issued voucher';end if;
end;$$;
select set_config('test.transfer_upgrade_voucher',
  (select id::text from public.vouchers where created_by='87000000-0000-4000-8000-000000000002'
    and code_digest=repeat('f',64)),false);
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','87000000-0000-4000-8000-000000000001',false);
do $$ begin
 begin
  perform public.transfer_unused_vouchers(
   (select id from public.account_memberships
     where user_id='87000000-0000-4000-8000-000000000002'),
   array[current_setting('test.transfer_upgrade_voucher')::uuid]);
  raise exception 'TEST: Owner transferred a legacy agent-issued voucher';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise;end if;end;
end;$$;
select set_config('request.jwt.claim.sub','87000000-0000-4000-8000-000000000002',false);
do $$ declare legacy_id uuid;begin
 select v.id into legacy_id from public.vouchers v
   where v.id=current_setting('test.transfer_upgrade_voucher')::uuid;
 if legacy_id is null then raise exception 'Agent cannot see their old issued voucher';end if;
 if not public.void_unused_voucher(legacy_id) then
   raise exception 'Agent lost deletion of their own old unused voucher';end if;
end;$$;
reset role;
delete from public.accounts where id=(select account_id from public.account_memberships
  where user_id='87000000-0000-4000-8000-000000000001');
delete from auth.users where id in
 ('87000000-0000-4000-8000-000000000001','87000000-0000-4000-8000-000000000002');
