-- Keep agent voucher income on the same Tanzania period and clock as Overview revenue.
create index vouchers_agent_income_idx
  on public.vouchers(account_id, assigned_membership_id, used_at desc)
  where status = 'used' and assigned_membership_id is not null;

create or replace function public.owner_period_metrics(target_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner_account uuid;
  local_now timestamp;
  local_start timestamp;
  period_start timestamptz;
  mobile_income bigint;
  voucher_income bigint;
  agent_income bigint;
  agent_rows jsonb;
  users_count bigint;
  down_total bigint;
  up_total bigint;
  tracking_started timestamptz;
begin
  if target_period is null or target_period not in ('day', 'week', 'month') then
    raise exception 'Invalid overview period';
  end if;
  select m.account_id into owner_account from public.account_memberships m
    join public.accounts a on a.id = m.account_id
    where m.user_id = (select auth.uid()) and m.role = 'owner'
      and m.status = 'active' and a.status = 'active';
  if owner_account is null then raise exception 'Only an owner can read the dashboard'; end if;

  local_now := now() at time zone 'Africa/Dar_es_Salaam';
  local_start := date_trunc(case target_period when 'day' then 'day'
    when 'week' then 'week' else 'month' end, local_now);
  period_start := local_start at time zone 'Africa/Dar_es_Salaam';
  select coalesce(sum(p.amount_tzs), 0) into mobile_income from public.payments p
    where p.account_id = owner_account and p.status = 'succeeded' and p.provider_mode = 'live'
      and p.paid_at >= period_start and p.paid_at <= now();
  select coalesce(sum(v.price_tzs_snapshot), 0) into voucher_income from public.vouchers v
    where v.account_id = owner_account and v.status = 'used'
      and v.used_at >= period_start and v.used_at <= now();
  select coalesce(sum(agent_totals.income_tzs), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'membershipId', agent_totals.membership_id,
      'name', agent_totals.agent_name,
      'status', agent_totals.agent_status,
      'usedVouchers', agent_totals.used_vouchers,
      'incomeTzs', agent_totals.income_tzs
    ) order by agent_totals.income_tzs desc, agent_totals.agent_name, agent_totals.membership_id),
      '[]'::jsonb)
    into agent_income, agent_rows
    from (
      select m.id as membership_id,
        coalesce(nullif(btrim(p.full_name), ''), 'Voucher agent') as agent_name,
        m.status as agent_status,
        count(v.id) as used_vouchers, coalesce(sum(v.price_tzs_snapshot), 0) as income_tzs
      from public.account_memberships m
        join public.profiles p on p.id = m.user_id
        left join public.vouchers v on v.account_id = m.account_id
          and v.assigned_membership_id = m.id and v.status = 'used'
          and v.used_at >= period_start and v.used_at <= now()
      where m.account_id = owner_account and m.role = 'voucher_agent'
      group by m.id, p.full_name, m.status
    ) agent_totals;
  select count(distinct s.device_reference) into users_count from public.guest_device_sessions s
    where s.account_id = owner_account and s.device_reference is not null
      and s.controller_confirmed_at is not null and s.controller_confirmed_at <= now();
  select coalesce(sum(d.download_bytes), 0), coalesce(sum(d.upload_bytes), 0)
    into down_total, up_total from public.account_daily_data_usage d
    where d.account_id = owner_account and d.day >= local_start::date
      and d.day <= local_now::date;
  select min(d.first_observed_at) into tracking_started from public.account_daily_data_usage d
    where d.account_id = owner_account;
  return jsonb_build_object(
    'period', target_period,
    'periodStart', period_start,
    'revenueTzs', mobile_income + voucher_income,
    'mobileRevenueTzs', mobile_income,
    'voucherRevenueTzs', voucher_income,
    'agentVoucherIncomeTzs', agent_income,
    'agentVoucherIncome', agent_rows,
    'totalUsers', users_count,
    'downloadBytes', down_total,
    'uploadBytes', up_total,
    'dataTrackedSince', tracking_started
  );
end;$$;
revoke all on function public.owner_period_metrics(text) from public, anon;
grant execute on function public.owner_period_metrics(text) to authenticated;

-- An agent sees only the value of their own confirmed, assigned vouchers.
create function public.agent_voucher_income(target_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare agent_account uuid;
  agent_membership uuid;
  local_now timestamp;
  local_start timestamp;
  period_start timestamptz;
  income_total bigint;
  used_total bigint;
  daily_rows jsonb;
begin
  if target_period is null or target_period not in ('day', 'week', 'month') then
    raise exception 'Invalid income period';
  end if;
  select m.account_id, m.id into agent_account, agent_membership
    from public.account_memberships m join public.accounts a on a.id = m.account_id
    where m.user_id = (select auth.uid()) and m.role = 'voucher_agent'
      and m.status = 'active' and a.status = 'active';
  if agent_membership is null then raise exception 'Only an active voucher agent can read this income'; end if;

  local_now := now() at time zone 'Africa/Dar_es_Salaam';
  local_start := date_trunc(case target_period when 'day' then 'day'
    when 'week' then 'week' else 'month' end, local_now);
  period_start := local_start at time zone 'Africa/Dar_es_Salaam';
  select coalesce(sum(daily.income_tzs), 0), coalesce(sum(daily.used_vouchers), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'day', daily.day,
      'usedVouchers', daily.used_vouchers,
      'incomeTzs', daily.income_tzs
    ) order by daily.day desc), '[]'::jsonb)
    into income_total, used_total, daily_rows
    from (
      select days.day, count(v.id) as used_vouchers,
        coalesce(sum(v.price_tzs_snapshot), 0) as income_tzs
      from (
        select local_start::date + offset_day as day
          from generate_series(0, local_now::date - local_start::date) as offsets(offset_day)
      ) days
      left join public.vouchers v on v.account_id = agent_account
        and v.assigned_membership_id = agent_membership and v.status = 'used'
        and v.used_at >= period_start and v.used_at <= now()
        and (v.used_at at time zone 'Africa/Dar_es_Salaam')::date = days.day
      group by days.day
    ) daily;
  return jsonb_build_object(
    'period', target_period,
    'periodStart', period_start,
    'incomeTzs', income_total,
    'usedVouchers', used_total,
    'days', daily_rows
  );
end;$$;
revoke all on function public.agent_voucher_income(text) from public, anon, service_role;
grant execute on function public.agent_voucher_income(text) to authenticated;
notify pgrst, 'reload schema';
