-- Portal themes and editable brand copy have separate draft and published snapshots.
-- Existing published portals keep their current design until the owner republishes.
alter table public.portal_settings
  add column theme_id text not null default 'hearth'
    check (theme_id in ('hearth', 'new_year', 'coast', 'night_market')),
  add column brand_mark text not null default 'WiFi'
    check (char_length(btrim(brand_mark)) between 1 and 8),
  add column eyebrow_text text not null default 'Connect with us'
    check (char_length(btrim(eyebrow_text)) <= 48),
  add column announcement_text text not null default ''
    check (char_length(btrim(announcement_text)) <= 120),
  add column footer_note text not null default ''
    check (char_length(btrim(footer_note)) <= 160),
  add column published_theme_id text
    check (published_theme_id is null or published_theme_id in ('hearth', 'new_year', 'coast', 'night_market')),
  add column published_brand_mark text
    check (published_brand_mark is null or char_length(btrim(published_brand_mark)) between 1 and 8),
  add column published_eyebrow_text text
    check (published_eyebrow_text is null or char_length(btrim(published_eyebrow_text)) <= 48),
  add column published_announcement_text text
    check (published_announcement_text is null or char_length(btrim(published_announcement_text)) <= 120),
  add column published_footer_note text
    check (published_footer_note is null or char_length(btrim(published_footer_note)) <= 160);

update public.portal_settings
set published_theme_id = theme_id,
    published_brand_mark = brand_mark,
    published_eyebrow_text = eyebrow_text,
    published_announcement_text = announcement_text,
    published_footer_note = footer_note
where published;

create function public.save_owner_portal_v2(
  target_account_id uuid, target_welcome_title text, target_welcome_message text,
  target_background_colour text, target_button_colour text, target_show_packages boolean,
  target_action text, target_business_name text, target_support_phone text,
  target_theme_id text, target_brand_mark text, target_eyebrow_text text,
  target_announcement_text text, target_footer_note text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_account_owner(target_account_id)) then
    raise exception 'Only an owner can edit this portal';
  end if;
  if target_action is null or target_action not in ('save', 'publish', 'unpublish')
    or target_business_name is null or char_length(btrim(target_business_name)) not between 2 and 160
    or target_welcome_title is null or char_length(btrim(target_welcome_title)) not between 1 and 70
    or target_welcome_message is null or char_length(target_welcome_message) > 280
    or target_background_colour is null or target_background_colour !~ '^#[0-9A-Fa-f]{6}$'
    or target_button_colour is null or target_button_colour !~ '^#[0-9A-Fa-f]{6}$'
    or target_show_packages is null
    or (target_support_phone is not null and target_support_phone !~ '^\+255[67][0-9]{8}$')
    or target_theme_id is null or target_theme_id not in ('hearth', 'new_year', 'coast', 'night_market')
    or target_brand_mark is null or char_length(btrim(target_brand_mark)) not between 1 and 8
    or target_eyebrow_text is null or char_length(btrim(target_eyebrow_text)) > 48
    or target_announcement_text is null or char_length(btrim(target_announcement_text)) > 120
    or target_footer_note is null or char_length(btrim(target_footer_note)) > 160 then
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
    published_footer_note = case when target_action = 'publish' then btrim(target_footer_note) else published_footer_note end
  where account_id = target_account_id;
  return found;
end;
$$;

revoke all on function public.save_owner_portal_v2(uuid,text,text,text,text,boolean,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.save_owner_portal_v2(uuid,text,text,text,text,boolean,text,text,text,text,text,text,text,text) to authenticated;
notify pgrst, 'reload schema';
