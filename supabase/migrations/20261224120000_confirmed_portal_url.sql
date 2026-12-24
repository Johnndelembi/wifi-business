-- A changed public/LAN origin must not inherit confirmation for an older controller URL.
alter table public.access_points
  add column portal_applied_url text check (portal_applied_url is null or portal_applied_url ~ '^https?://');
grant select(portal_applied_url) on public.access_points to authenticated;
comment on column public.access_points.portal_applied_url is
  'Last guest portal URL confirmed by controller readback; null requires policy reconciliation.';
notify pgrst,'reload schema';
