-- Owners can independently publish or draft Voucher and Buy visibility.
select set_config('test.account_id',
  (select account_id::text from public.account_memberships
   where user_id='10000000-0000-4000-8000-000000000001'), false);

do $$ begin
  if not exists (select 1 from public.portal_settings
    where account_id=current_setting('test.account_id')::uuid
      and show_vouchers) then
    raise exception 'Existing portals lost the default Voucher choice';
  end if;
end; $$;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);

do $$
declare account uuid := current_setting('test.account_id')::uuid;
begin
  if not public.save_owner_portal_v4(
    account,'Welcome','Connect here','#101934','#F5D275',true,
    'publish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
    'left','left','soft','row',null,null,null,
    'Use a voucher','Buy a package','Connect','Pay',
    'Try again','New code','Choose package','Choose another',false
  ) then raise exception 'Owner could not publish Buy only'; end if;
  if not exists (select 1 from public.portal_settings where account_id=account
    and not show_vouchers and show_packages
    and published_show_vouchers=false and published_show_packages=true) then
    raise exception 'Buy-only snapshot was not saved';
  end if;

  perform public.save_owner_portal_v4(
    account,'Welcome','Connect here','#101934','#F5D275',false,
    'save','Fixture portal',null,'hearth','WiFi','Connect with us','','',
    'left','left','soft','row',null,null,null,
    'Use a voucher','Buy a package','Connect','Pay',
    'Try again','New code','Choose package','Choose another',true
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and show_vouchers and not show_packages
    and published_show_vouchers=false and published_show_packages=true) then
    raise exception 'Draft visibility leaked to the guest page';
  end if;

  perform public.save_owner_portal_v4(
    account,'Welcome','Connect here','#101934','#F5D275',false,
    'publish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
    'left','left','soft','row',null,null,null,
    'Use a voucher','Buy a package','Connect','Pay',
    'Try again','New code','Choose package','Choose another',true
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and published_show_vouchers=true and published_show_packages=false) then
    raise exception 'Voucher-only snapshot was not saved';
  end if;

  perform public.save_owner_portal_v4(
    account,'Welcome','Connect here','#101934','#F5D275',false,
    'publish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
    'left','left','soft','row',null,null,null,
    'Use a voucher','Buy a package','Connect','Pay',
    'Try again','New code','Choose package','Choose another',false
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and published_show_vouchers=false and published_show_packages=false) then
    raise exception 'Both choices could not be hidden';
  end if;

  perform public.save_owner_portal_v4(
    account,'Stale title','Stale copy','#101934','#F5D275',true,
    'unpublish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
    'left','left','soft','row',null,null,null,
    'Use a voucher','Buy a package','Connect','Pay',
    'Try again','New code','Choose package','Choose another',true
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and not published and not show_vouchers and not show_packages
    and published_show_vouchers=false and published_show_packages=false) then
    raise exception 'Unpublish rewrote choice visibility';
  end if;
end; $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
  begin
    perform public.save_owner_portal_v4(
      current_setting('test.account_id')::uuid,'Welcome','Connect here','#101934','#F5D275',true,
      'publish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
      'left','left','soft','row',null,null,null,
      'Use a voucher','Buy a package','Connect','Pay',
      'Try again','New code','Choose package','Choose another',true
    );
    raise exception 'TEST: agent edited choice visibility';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
end; $$;

-- Restore the live fixture for later voucher redemption contracts.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
select public.save_owner_portal_v4(
  current_setting('test.account_id')::uuid,'Welcome','Connect here','#101934','#F5D275',true,
  'publish','Fixture portal',null,'hearth','WiFi','Connect with us','','',
  'left','left','soft','row',null,null,null,
  'Use a voucher','Buy a package','Connect','Pay',
  'Try again','New code','Choose package','Choose another',true
);
reset role;
