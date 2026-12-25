-- Portal copy and theme are owner-only and draft changes never leak to guests.
select set_config('test.account_id',
  (select account_id::text from public.account_memberships
   where user_id='10000000-0000-4000-8000-000000000001'),false);
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);

do $$
declare account uuid := current_setting('test.account_id')::uuid;
begin
  if not public.save_owner_portal_v2(account,'A new year online','Welcome to the celebration',
    '#101934','#F5D275',true,'publish','Fixture celebration',null,
    'new_year','2027','Connect with us','Welcome to 2027','Enjoy your stay') then
    raise exception 'Owner could not publish the new design';
  end if;
  if not exists(select 1 from public.portal_settings where account_id=account
    and theme_id='new_year' and published_theme_id='new_year'
    and published_brand_mark='2027' and published_eyebrow_text='Connect with us'
    and published_announcement_text='Welcome to 2027'
    and published_footer_note='Enjoy your stay') then
    raise exception 'Publishing did not take an exact branding snapshot';
  end if;

  perform public.save_owner_portal_v2(account,'A coast draft','The sea is calling',
    '#C9E7E3','#ED785E',false,'save','Fixture coast',null,
    'coast','SEA','Guest WiFi','A private draft','New private footer');
  if not exists(select 1 from public.portal_settings where account_id=account
    and theme_id='coast' and brand_mark='SEA' and eyebrow_text='Guest WiFi'
    and announcement_text='A private draft' and footer_note='New private footer'
    and published_theme_id='new_year' and published_brand_mark='2027'
    and published_welcome_title='A new year online'
    and published_announcement_text='Welcome to 2027'
    and published_footer_note='Enjoy your stay') then
    raise exception 'Draft edits reached the published guest design';
  end if;

  perform public.save_owner_portal_v2(account,'A quiet night','Welcome after dark',
    '#1D1222','#D5EF66',true,'unpublish','Fixture night',null,
    'night_market','NIGHT','Guest WiFi','After dark','See you soon');
  if not exists(select 1 from public.portal_settings where account_id=account
    and not published and theme_id='night_market' and published_theme_id='new_year') then
    raise exception 'Unpublishing lost the last published design';
  end if;

  perform public.save_owner_portal_v2(account,'A quiet night','Welcome after dark',
    '#1D1222','#D5EF66',true,'publish','Fixture night',null,
    'night_market','NIGHT','Guest WiFi','After dark','See you soon');
  if not exists(select 1 from public.portal_settings where account_id=account
    and published and published_theme_id='night_market'
    and published_brand_mark='NIGHT' and published_announcement_text='After dark') then
    raise exception 'Republishing did not replace the complete guest snapshot';
  end if;
end;
$$;

do $$ begin
  begin
    perform public.save_owner_portal_v2(current_setting('test.account_id')::uuid,
      'Invalid','Invalid','#101934','#F5D275',true,'save','Fixture valid',null,
      'unlisted_theme','MARK','Tagline','', '');
    raise exception 'TEST: invalid theme was accepted';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
  begin
    update public.portal_settings set theme_id='coast'
    where account_id=current_setting('test.account_id')::uuid;
    raise exception 'TEST: owner bypassed portal publication RPC';
  exception when insufficient_privilege then null; end;
end; $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin
  begin
    perform public.save_owner_portal_v2(current_setting('test.account_id')::uuid,
      'Agent edit','Invalid','#101934','#F5D275',true,'publish','Fixture valid',null,
      'coast','SEA','Guest WiFi','', '');
    raise exception 'TEST: voucher agent edited portal';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
end; $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
  begin
    perform public.save_owner_portal_v2(current_setting('test.account_id')::uuid,
      'Foreign edit','Invalid','#101934','#F5D275',true,'publish','Fixture valid',null,
      'coast','SEA','Guest WiFi','', '');
    raise exception 'TEST: another owner edited portal';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if;
  end;
end; $$;

reset role;
