-- The richer portal composer is owner-scoped and takes a complete publication snapshot.
do $$ begin
  if not exists (
    select 1 from storage.buckets
    where id = 'portal-logos' and not public and file_size_limit = 512000
      and allowed_mime_types @> array['image/png','image/jpeg','image/webp']::text[]
  ) then raise exception 'Portal logo bucket must be private and image-restricted'; end if;
end; $$;

select set_config('test.account_id',
  (select account_id::text from public.account_memberships
   where user_id='10000000-0000-4000-8000-000000000001'), false);

do $$
declare account uuid := current_setting('test.account_id')::uuid;
begin
  if not exists (select 1 from public.portal_settings where account_id = account
    and logo_position='left' and text_alignment='left'
    and button_shape='soft' and button_layout='row'
    and voucher_tab_label='Use a voucher' and buy_tab_label='Buy a package'
    and connect_button_label='Connect to WiFi' and pay_button_label='Pay') then
    raise exception 'Existing accounts did not receive current-copy defaults';
  end if;
  update public.portal_settings set
    logo_storage_path = account::text || '/11111111-1111-4111-8111-111111111111.png'
  where account_id = account;
  begin
    update public.portal_settings set logo_storage_path =
      '00000000-0000-4000-8000-000000000000/22222222-2222-4222-8222-222222222222.png'
    where account_id = account;
    raise exception 'TEST: another account logo path was accepted';
  exception when check_violation then null; end;
end; $$;

set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);

do $$
declare account uuid := current_setting('test.account_id')::uuid;
begin
  if not public.save_owner_portal_v3(
    account,'Welcome to 2027','A festive connection','#101934','#F5D275',true,
    'publish','Fixture celebration',null,'new_year','2027','Celebrate with us',
    'Happy new year','Enjoy your stay',
    'center','right','pill','stack','#123456','#654321','#ffffff',
    'Redeem a code','Shop access','Join the WiFi','Pay securely',
    'Try again','Enter another code','Select access','Select a new plan'
  ) then raise exception 'Owner could not publish the complete design'; end if;
  if not exists (select 1 from public.portal_settings where account_id=account
    and published and published_theme_id='new_year'
    and published_logo_storage_path=account::text || '/11111111-1111-4111-8111-111111111111.png'
    and published_logo_position='center' and published_text_alignment='right'
    and published_button_shape='pill' and published_button_layout='stack'
    and published_button_text_colour='#123456'
    and published_secondary_button_colour='#654321'
    and published_secondary_button_text_colour='#ffffff'
    and published_voucher_tab_label='Redeem a code'
    and published_buy_tab_label='Shop access'
    and published_connect_button_label='Join the WiFi'
    and published_pay_button_label='Pay securely'
    and published_retry_payment_label='Try again'
    and published_new_voucher_label='Enter another code'
    and published_choose_package_label='Select access'
    and published_choose_another_package_label='Select a new plan') then
    raise exception 'Publish omitted some new controls or labels';
  end if;
end; $$;

reset role;
update public.portal_settings set
  logo_storage_path = current_setting('test.account_id') ||
    '/22222222-2222-4222-8222-222222222222.webp'
where account_id = current_setting('test.account_id')::uuid;
set role authenticated;

do $$
declare account uuid := current_setting('test.account_id')::uuid;
begin
  perform public.save_owner_portal_v3(
    account,'A coast draft','New draft copy','#C9E7E3','#ED785E',false,
    'save','Fixture coast',null,'coast','SEA','Seaside',
    'Draft announcement','Draft footer',
    'hidden','center','square','row',null,'#123abc',null,
    'Voucher draft','Package draft','Connect draft','Pay draft',
    'Retry draft','New code draft','Choose draft','Choose another draft'
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and theme_id='coast' and logo_position='hidden' and button_shape='square'
    and logo_storage_path=account::text || '/22222222-2222-4222-8222-222222222222.webp'
    and voucher_tab_label='Voucher draft'
    and published_theme_id='new_year' and published_logo_position='center'
    and published_logo_storage_path=account::text || '/11111111-1111-4111-8111-111111111111.png'
    and published_voucher_tab_label='Redeem a code'
    and published_button_text_colour='#123456') then
    raise exception 'Draft edits leaked into the published guest page';
  end if;
  perform public.save_owner_portal_v3(
    account,'A coast draft','New draft copy','#C9E7E3','#ED785E',false,
    'publish','Fixture coast',null,'coast','SEA','Seaside',
    'Draft announcement','Draft footer',
    'hidden','center','square','row',null,'#123abc',null,
    'Voucher draft','Package draft','Connect draft','Pay draft',
    'Retry draft','New code draft','Choose draft','Choose another draft'
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and published and published_theme_id='coast' and published_logo_position='hidden'
    and published_button_shape='square' and published_button_text_colour is null
    and published_secondary_button_colour='#123abc'
    and published_logo_storage_path=account::text || '/22222222-2222-4222-8222-222222222222.webp'
    and published_voucher_tab_label='Voucher draft') then
    raise exception 'Republish did not replace the whole guest snapshot';
  end if;
  perform public.save_owner_portal_v3(
    account,'Stale editor title','Old copy','#101934','#F5D275',true,
    'unpublish','Fixture coast',null,'hearth','OLD','Old eyebrow',
    'Draft announcement','Draft footer',
    'left','left','soft','stack',null,'#123abc',null,
    'Stale voucher','Package draft','Connect draft','Pay draft',
    'Retry draft','New code draft','Choose draft','Choose another draft'
  );
  if not exists (select 1 from public.portal_settings where account_id=account
    and not published and welcome_title='A coast draft' and theme_id='coast'
    and voucher_tab_label='Voucher draft' and published_logo_position='hidden'
    and published_voucher_tab_label='Voucher draft') then
    raise exception 'Unpublishing changed the saved draft or guest snapshot';
  end if;
  -- Leave the fixture portal live for the subsequent voucher redemption race.
  perform public.save_owner_portal_v3(
    account,'A coast draft','New draft copy','#C9E7E3','#ED785E',false,
    'publish','Fixture coast',null,'coast','SEA','Seaside',
    'Draft announcement','Draft footer',
    'hidden','center','square','row',null,'#123abc',null,
    'Voucher draft','Package draft','Connect draft','Pay draft',
    'Retry draft','New code draft','Choose draft','Choose another draft'
  );
  begin
    perform public.save_owner_portal_v3(
      account,'Bad label','Invalid','#101934','#F5D275',true,
      'save','Fixture valid',null,'coast','SEA','Guest WiFi','','',
      'left','left','soft','row',null,null,null,
      '', 'Buy a package','Connect','Pay','Retry','New code','Choose','Choose again'
    );
    raise exception 'TEST: blank button label was accepted';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
  begin
    update public.portal_settings set logo_storage_path = null where account_id=account;
    raise exception 'TEST: owner bypassed the portal logo route';
  exception when insufficient_privilege then null; end;
end; $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
  begin
    perform public.save_owner_portal_v3(
      current_setting('test.account_id')::uuid,'Agent edit','Invalid','#101934','#F5D275',true,
      'publish','Fixture valid',null,'coast','SEA','Guest WiFi','','',
      'left','left','soft','row',null,null,null,
      'Voucher','Packages','Connect','Pay','Retry','New code','Choose','Choose again'
    );
    raise exception 'TEST: voucher agent edited portal';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
end; $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
  begin
    perform public.save_owner_portal_v3(
      current_setting('test.account_id')::uuid,'Foreign edit','Invalid','#101934','#F5D275',true,
      'publish','Fixture valid',null,'coast','SEA','Guest WiFi','','',
      'left','left','soft','row',null,null,null,
      'Voucher','Packages','Connect','Pay','Retry','New code','Choose','Choose again'
    );
    raise exception 'TEST: another owner edited portal';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
end; $$;

reset role;
