-- Existing Buy visibility is `show_packages`. Add the matching Voucher choice to
-- the private draft and published snapshot without changing existing live portals.
alter table public.portal_settings
  add column show_vouchers boolean not null default true,
  add column published_show_vouchers boolean;

update public.portal_settings
set published_show_vouchers = true
where published;

create function public.save_owner_portal_v4(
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
  target_choose_package_label text, target_choose_another_package_label text,
  target_show_vouchers boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare saved boolean;
begin
  -- v3 still performs the complete owner check, field validation and atomic
  -- draft/publish update. Calling it here keeps the established snapshot rules.
  saved := public.save_owner_portal_v3(
    target_account_id, target_welcome_title, target_welcome_message,
    target_background_colour, target_button_colour, target_show_packages,
    target_action, target_business_name, target_support_phone,
    target_theme_id, target_brand_mark, target_eyebrow_text,
    target_announcement_text, target_footer_note,
    target_logo_position, target_text_alignment, target_button_shape,
    target_button_layout, target_button_text_colour,
    target_secondary_button_colour, target_secondary_button_text_colour,
    target_voucher_tab_label, target_buy_tab_label,
    target_connect_button_label, target_pay_button_label,
    target_retry_payment_label, target_new_voucher_label,
    target_choose_package_label, target_choose_another_package_label
  );
  if saved is not true then return false; end if;
  if target_action = 'unpublish' then return true; end if;
  if target_show_vouchers is null then raise exception 'Invalid portal fields'; end if;

  update public.portal_settings set
    show_vouchers = target_show_vouchers,
    published_show_vouchers = case when target_action = 'publish'
      then target_show_vouchers else published_show_vouchers end
  where account_id = target_account_id;
  return found;
end;
$$;

revoke all on function public.save_owner_portal_v4 from public, anon, authenticated;
grant execute on function public.save_owner_portal_v4 to authenticated;
notify pgrst, 'reload schema';
