-- Owner-editable copy for the compact guest offer. Existing offers keep the approved defaults.
alter table public.free_time_settings
  add column offer_eyebrow text not null default 'Complimentary WiFi'
    check(char_length(btrim(offer_eyebrow)) between 1 and 50),
  add column offer_title text not null default '{duration} of free access'
    check(char_length(btrim(offer_title)) between 1 and 100),
  add column offer_description text not null default
    'Claim this offer for the device connected to this WiFi. You can also continue with a voucher or package.'
    check(char_length(btrim(offer_description)) between 1 and 240),
  add column claim_button_label text not null default 'Claim free time'
    check(char_length(btrim(claim_button_label)) between 1 and 50),
  add column dismiss_button_label text not null default 'Not now'
    check(char_length(btrim(dismiss_button_label)) between 1 and 50);
