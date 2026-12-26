-- Rich portal controls are drafted separately from the guest-facing published snapshot.
-- The logo bucket stays private; only HashiNet's authorized image routes serve its objects.
alter table public.portal_settings
  add column logo_storage_path text,
  add column logo_position text not null default 'left'
    check (logo_position in ('left', 'center', 'right', 'hidden')),
  add column text_alignment text not null default 'left'
    check (text_alignment in ('left', 'center', 'right')),
  add column button_shape text not null default 'soft'
    check (button_shape in ('square', 'soft', 'pill')),
  add column button_layout text not null default 'row'
    check (button_layout in ('row', 'stack')),
  add column button_text_colour text
    check (button_text_colour is null or button_text_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column secondary_button_colour text
    check (secondary_button_colour is null or secondary_button_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column secondary_button_text_colour text
    check (secondary_button_text_colour is null or secondary_button_text_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column voucher_tab_label text not null default 'Use a voucher'
    check (char_length(btrim(voucher_tab_label)) between 1 and 48),
  add column buy_tab_label text not null default 'Buy a package'
    check (char_length(btrim(buy_tab_label)) between 1 and 48),
  add column connect_button_label text not null default 'Connect to WiFi'
    check (char_length(btrim(connect_button_label)) between 1 and 48),
  add column pay_button_label text not null default 'Pay'
    check (char_length(btrim(pay_button_label)) between 1 and 48),
  add column retry_payment_label text not null default 'Try another payment'
    check (char_length(btrim(retry_payment_label)) between 1 and 48),
  add column new_voucher_label text not null default 'Enter a new voucher'
    check (char_length(btrim(new_voucher_label)) between 1 and 48),
  add column choose_package_label text not null default 'Choose a package'
    check (char_length(btrim(choose_package_label)) between 1 and 48),
  add column choose_another_package_label text not null default 'Choose another package'
    check (char_length(btrim(choose_another_package_label)) between 1 and 48),
  add column published_logo_storage_path text,
  add column published_logo_position text
    check (published_logo_position is null or published_logo_position in ('left', 'center', 'right', 'hidden')),
  add column published_text_alignment text
    check (published_text_alignment is null or published_text_alignment in ('left', 'center', 'right')),
  add column published_button_shape text
    check (published_button_shape is null or published_button_shape in ('square', 'soft', 'pill')),
  add column published_button_layout text
    check (published_button_layout is null or published_button_layout in ('row', 'stack')),
  add column published_button_text_colour text
    check (published_button_text_colour is null or published_button_text_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column published_secondary_button_colour text
    check (published_secondary_button_colour is null or published_secondary_button_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column published_secondary_button_text_colour text
    check (published_secondary_button_text_colour is null or published_secondary_button_text_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column published_voucher_tab_label text
    check (published_voucher_tab_label is null or char_length(btrim(published_voucher_tab_label)) between 1 and 48),
  add column published_buy_tab_label text
    check (published_buy_tab_label is null or char_length(btrim(published_buy_tab_label)) between 1 and 48),
  add column published_connect_button_label text
    check (published_connect_button_label is null or char_length(btrim(published_connect_button_label)) between 1 and 48),
  add column published_pay_button_label text
    check (published_pay_button_label is null or char_length(btrim(published_pay_button_label)) between 1 and 48),
  add column published_retry_payment_label text
    check (published_retry_payment_label is null or char_length(btrim(published_retry_payment_label)) between 1 and 48),
  add column published_new_voucher_label text
    check (published_new_voucher_label is null or char_length(btrim(published_new_voucher_label)) between 1 and 48),
  add column published_choose_package_label text
    check (published_choose_package_label is null or char_length(btrim(published_choose_package_label)) between 1 and 48),
  add column published_choose_another_package_label text
    check (published_choose_another_package_label is null or char_length(btrim(published_choose_another_package_label)) between 1 and 48),
  add constraint portal_logo_path_account_check check (
    (logo_storage_path is null or logo_storage_path ~
      ('^' || account_id::text || '/[0-9a-f-]{36}[.](png|jpg|webp)$'))
    and (published_logo_storage_path is null or published_logo_storage_path ~
      ('^' || account_id::text || '/[0-9a-f-]{36}[.](png|jpg|webp)$'))
  );

-- Existing live portals retain their current appearance and copy after rollout.
update public.portal_settings set
  published_logo_position = logo_position,
  published_text_alignment = text_alignment,
  published_button_shape = button_shape,
  published_button_layout = button_layout,
  published_voucher_tab_label = voucher_tab_label,
  published_buy_tab_label = buy_tab_label,
  published_connect_button_label = connect_button_label,
  published_pay_button_label = pay_button_label,
  published_retry_payment_label = retry_payment_label,
  published_new_voucher_label = new_voucher_label,
  published_choose_package_label = choose_package_label,
  published_choose_another_package_label = choose_another_package_label
where published;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal-logos', 'portal-logos', false, 512000,
  array['image/png', 'image/jpeg', 'image/webp']::text[])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function public.save_owner_portal_v3(
  target_account_id uuid, target_welcome_title text, target_welcome_message text,
  target_background_colour text, target_button_colour text, target_show_packages boolean,
  target_action text, target_business_name text, target_support_phone text,
  target_theme_id text, target_brand_mark text, target_eyebrow_text text,
  target_announcement_text text, target_footer_note text,
  target_logo_position text, target_text_alignment text, target_button_shape text,
  target_button_layout text, target_button_text_colour text,
  target_secondary_button_colour text, target_secondary_button_text_colour text,
  target_voucher_tab_label text, target_buy_tab_label text,
  target_connect_button_label text, target_pay_button_label text,
  target_retry_payment_label text, target_new_voucher_label text,
  target_choose_package_label text, target_choose_another_package_label text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_account_owner(target_account_id)) then
    raise exception 'Only an owner can edit this portal';
  end if;
  -- Hiding a page must not rewrite a newer saved draft with stale editor props.
  if target_action = 'unpublish' then
    update public.portal_settings set published = false where account_id = target_account_id;
    return found;
  end if;
  if target_action is null or target_action not in ('save', 'publish', 'unpublish')
    or target_business_name is null or char_length(btrim(target_business_name)) not between 2 and 160
    or target_welcome_title is null or char_length(btrim(target_welcome_title)) not between 1 and 70
    or target_welcome_message is null or char_length(target_welcome_message) > 280
    or target_background_colour is null or target_background_colour !~ '^#[0-9A-Fa-f]{6}$'
    or target_button_colour is null or target_button_colour !~ '^#[0-9A-Fa-f]{6}$'
    or target_show_packages is null
    or (target_support_phone is not null and target_support_phone !~ '^[+]255[67][0-9]{8}$')
    or target_theme_id is null or target_theme_id not in ('hearth', 'new_year', 'coast', 'night_market')
    or target_brand_mark is null or char_length(btrim(target_brand_mark)) not between 1 and 8
    or target_eyebrow_text is null or char_length(btrim(target_eyebrow_text)) > 48
    or target_announcement_text is null or char_length(btrim(target_announcement_text)) > 120
    or target_footer_note is null or char_length(btrim(target_footer_note)) > 160
    or target_logo_position is null or target_logo_position not in ('left', 'center', 'right', 'hidden')
    or target_text_alignment is null or target_text_alignment not in ('left', 'center', 'right')
    or target_button_shape is null or target_button_shape not in ('square', 'soft', 'pill')
    or target_button_layout is null or target_button_layout not in ('row', 'stack')
    or (target_button_text_colour is not null and target_button_text_colour !~ '^#[0-9A-Fa-f]{6}$')
    or (target_secondary_button_colour is not null and target_secondary_button_colour !~ '^#[0-9A-Fa-f]{6}$')
    or (target_secondary_button_text_colour is not null and target_secondary_button_text_colour !~ '^#[0-9A-Fa-f]{6}$')
    or target_voucher_tab_label is null or char_length(btrim(target_voucher_tab_label)) not between 1 and 48
    or target_buy_tab_label is null or char_length(btrim(target_buy_tab_label)) not between 1 and 48
    or target_connect_button_label is null or char_length(btrim(target_connect_button_label)) not between 1 and 48
    or target_pay_button_label is null or char_length(btrim(target_pay_button_label)) not between 1 and 48
    or target_retry_payment_label is null or char_length(btrim(target_retry_payment_label)) not between 1 and 48
    or target_new_voucher_label is null or char_length(btrim(target_new_voucher_label)) not between 1 and 48
    or target_choose_package_label is null or char_length(btrim(target_choose_package_label)) not between 1 and 48
    or target_choose_another_package_label is null or char_length(btrim(target_choose_another_package_label)) not between 1 and 48 then
    raise exception 'Invalid portal fields';
  end if;

  update public.portal_settings set
    business_name = btrim(target_business_name), support_phone = target_support_phone,
    welcome_title = btrim(target_welcome_title), welcome_message = target_welcome_message,
    background_colour = target_background_colour, button_colour = target_button_colour,
    show_packages = target_show_packages,
    theme_id = target_theme_id, brand_mark = btrim(target_brand_mark),
    eyebrow_text = btrim(target_eyebrow_text), announcement_text = btrim(target_announcement_text),
    footer_note = btrim(target_footer_note),
    logo_position = target_logo_position, text_alignment = target_text_alignment,
    button_shape = target_button_shape, button_layout = target_button_layout,
    button_text_colour = target_button_text_colour,
    secondary_button_colour = target_secondary_button_colour,
    secondary_button_text_colour = target_secondary_button_text_colour,
    voucher_tab_label = btrim(target_voucher_tab_label),
    buy_tab_label = btrim(target_buy_tab_label),
    connect_button_label = btrim(target_connect_button_label),
    pay_button_label = btrim(target_pay_button_label),
    retry_payment_label = btrim(target_retry_payment_label),
    new_voucher_label = btrim(target_new_voucher_label),
    choose_package_label = btrim(target_choose_package_label),
    choose_another_package_label = btrim(target_choose_another_package_label),
    published = case when target_action = 'publish' then true when target_action = 'unpublish' then false else published end,
    published_at = case when target_action = 'publish' then now() else published_at end,
    published_business_name = case when target_action = 'publish' then btrim(target_business_name) else published_business_name end,
    published_support_phone = case when target_action = 'publish' then target_support_phone else published_support_phone end,
    published_welcome_title = case when target_action = 'publish' then btrim(target_welcome_title) else published_welcome_title end,
    published_welcome_message = case when target_action = 'publish' then target_welcome_message else published_welcome_message end,
    published_background_colour = case when target_action = 'publish' then target_background_colour else published_background_colour end,
    published_button_colour = case when target_action = 'publish' then target_button_colour else published_button_colour end,
    published_show_packages = case when target_action = 'publish' then target_show_packages else published_show_packages end,
    published_theme_id = case when target_action = 'publish' then target_theme_id else published_theme_id end,
    published_brand_mark = case when target_action = 'publish' then btrim(target_brand_mark) else published_brand_mark end,
    published_eyebrow_text = case when target_action = 'publish' then btrim(target_eyebrow_text) else published_eyebrow_text end,
    published_announcement_text = case when target_action = 'publish' then btrim(target_announcement_text) else published_announcement_text end,
    published_footer_note = case when target_action = 'publish' then btrim(target_footer_note) else published_footer_note end,
    published_logo_storage_path = case when target_action = 'publish' then logo_storage_path else published_logo_storage_path end,
    published_logo_position = case when target_action = 'publish' then target_logo_position else published_logo_position end,
    published_text_alignment = case when target_action = 'publish' then target_text_alignment else published_text_alignment end,
    published_button_shape = case when target_action = 'publish' then target_button_shape else published_button_shape end,
    published_button_layout = case when target_action = 'publish' then target_button_layout else published_button_layout end,
    published_button_text_colour = case when target_action = 'publish' then target_button_text_colour else published_button_text_colour end,
    published_secondary_button_colour = case when target_action = 'publish' then target_secondary_button_colour else published_secondary_button_colour end,
    published_secondary_button_text_colour = case when target_action = 'publish' then target_secondary_button_text_colour else published_secondary_button_text_colour end,
    published_voucher_tab_label = case when target_action = 'publish' then btrim(target_voucher_tab_label) else published_voucher_tab_label end,
    published_buy_tab_label = case when target_action = 'publish' then btrim(target_buy_tab_label) else published_buy_tab_label end,
    published_connect_button_label = case when target_action = 'publish' then btrim(target_connect_button_label) else published_connect_button_label end,
    published_pay_button_label = case when target_action = 'publish' then btrim(target_pay_button_label) else published_pay_button_label end,
    published_retry_payment_label = case when target_action = 'publish' then btrim(target_retry_payment_label) else published_retry_payment_label end,
    published_new_voucher_label = case when target_action = 'publish' then btrim(target_new_voucher_label) else published_new_voucher_label end,
    published_choose_package_label = case when target_action = 'publish' then btrim(target_choose_package_label) else published_choose_package_label end,
    published_choose_another_package_label = case when target_action = 'publish' then btrim(target_choose_another_package_label) else published_choose_another_package_label end
  where account_id = target_account_id;
  return found;
end;
$$;

revoke all on function public.save_owner_portal_v3 from public, anon, authenticated;
grant execute on function public.save_owner_portal_v3 to authenticated;
notify pgrst, 'reload schema';
