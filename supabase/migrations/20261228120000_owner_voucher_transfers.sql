-- Preserve the issuer while letting the account owner allocate unused codes to agents.
alter table public.vouchers
  add column assigned_membership_id uuid,
  add column assigned_at timestamptz,
  add column assigned_by uuid references public.profiles(id),
  add constraint vouchers_assigned_membership_fk
    foreign key (account_id, assigned_membership_id)
    references public.account_memberships(account_id, id);

-- Agents who issued codes before this change keep those codes in My vouchers.
update public.vouchers v set assigned_membership_id = m.id, assigned_at = v.created_at
  from public.account_memberships m
  where m.account_id = v.account_id and m.user_id = v.created_by
    and m.role = 'voucher_agent';

alter table public.vouchers add constraint vouchers_assignment_check check (
  (assigned_membership_id is null and assigned_at is null and assigned_by is null)
  or (assigned_membership_id is not null and assigned_at is not null)
);
create index vouchers_assigned_inventory_idx
  on public.vouchers(account_id, assigned_membership_id, created_at desc, id);
grant select(assigned_membership_id, assigned_at, assigned_by) on public.vouchers to authenticated;

drop policy "Members read own vouchers; owners read account vouchers" on public.vouchers;
create policy "Agents read assigned vouchers; owners read account vouchers"
  on public.vouchers for select to authenticated using (
    (select private.is_account_owner(account_id))
    or assigned_membership_id = (
      select m.id from public.account_memberships m
        join public.accounts a on a.id = m.account_id
        where m.account_id = vouchers.account_id and m.user_id = (select auth.uid())
          and m.role = 'voucher_agent' and m.status = 'active' and a.status = 'active'
    )
  );

create table public.voucher_transfer_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  voucher_id uuid not null,
  from_membership_id uuid,
  to_membership_id uuid not null,
  from_agent_name text,
  to_agent_name text not null,
  transferred_by uuid not null references public.profiles(id),
  transferred_at timestamptz not null default now(),
  foreign key (account_id, voucher_id) references public.vouchers(account_id, id),
  foreign key (account_id, from_membership_id)
    references public.account_memberships(account_id, id),
  foreign key (account_id, to_membership_id)
    references public.account_memberships(account_id, id)
);
create index voucher_transfer_events_voucher_idx
  on public.voucher_transfer_events(account_id, voucher_id, transferred_at desc, id);
alter table public.voucher_transfer_events enable row level security;
revoke all on public.voucher_transfer_events from public, anon, authenticated;
grant select on public.voucher_transfer_events to authenticated;
grant all on public.voucher_transfer_events to service_role;
create policy "Owners read voucher transfer history"
  on public.voucher_transfer_events for select to authenticated
  using ((select private.is_account_owner(account_id)));

-- Lock every selected code before changing any. A failed row invalidates the whole batch.
create function public.transfer_unused_vouchers(
  target_agent_membership_id uuid, target_voucher_ids uuid[]
) returns integer language plpgsql security definer set search_path = '' as $$
declare owner_account uuid;
  actor_id uuid := (select auth.uid());
  target_name text;
  previous_name text;
  voucher public.vouchers%rowtype;
  selected_count integer;
  checked_count integer := 0;
  changed_at timestamptz := now();
begin
  if coalesce((select auth.role()), '') <> 'authenticated' then
    raise exception 'Voucher transfer requires an account owner';
  end if;
  select m.account_id into owner_account from public.account_memberships m
    join public.accounts a on a.id = m.account_id
    where m.user_id = actor_id and m.role = 'owner'
      and m.status = 'active' and a.status = 'active';
  if owner_account is null then raise exception 'Only an active account owner can transfer vouchers'; end if;
  select p.full_name into target_name from public.account_memberships m
    join public.profiles p on p.id = m.user_id
    where m.id = target_agent_membership_id and m.account_id = owner_account
      and m.role = 'voucher_agent' and m.status = 'active';
  if target_name is null then raise exception 'Choose an active agent in this account'; end if;
  selected_count := coalesce(array_length(target_voucher_ids, 1), 0);
  if selected_count not between 1 and 50
    or array_position(target_voucher_ids, null) is not null
    or (select count(distinct id) from unnest(target_voucher_ids) as ids(id)) <> selected_count
  then raise exception 'Choose 1 to 50 distinct vouchers'; end if;

  for voucher in select * from public.vouchers
    where account_id = owner_account and id = any(target_voucher_ids)
    order by id for update
  loop
    if voucher.created_by <> actor_id or voucher.status <> 'unused' then
      raise exception 'Only unused vouchers issued by this owner can be transferred';
    end if;
    checked_count := checked_count + 1;
    if voucher.assigned_membership_id is distinct from target_agent_membership_id then
      previous_name := null;
      if voucher.assigned_membership_id is not null then
        select p.full_name into previous_name from public.account_memberships m
          join public.profiles p on p.id = m.user_id
          where m.id = voucher.assigned_membership_id and m.account_id = owner_account;
      end if;
      update public.vouchers set assigned_membership_id = target_agent_membership_id,
        assigned_at = changed_at, assigned_by = actor_id
        where id = voucher.id and account_id = owner_account;
      insert into public.voucher_transfer_events
        (account_id, voucher_id, from_membership_id, to_membership_id,
          from_agent_name, to_agent_name, transferred_by, transferred_at)
        values (owner_account, voucher.id, voucher.assigned_membership_id,
          target_agent_membership_id, previous_name, target_name, actor_id, changed_at);
    end if;
  end loop;
  if checked_count <> selected_count then
    raise exception 'One or more vouchers are not in this account';
  end if;
  return checked_count;
end;$$;
revoke all on function public.transfer_unused_vouchers(uuid, uuid[])
  from public, anon, service_role;
grant execute on function public.transfer_unused_vouchers(uuid, uuid[]) to authenticated;

-- Issuance itself also becomes owner-only. Keep the existing idempotent batch contract.
create or replace function public.issue_voucher_batch(
  target_account_id uuid, target_user_id uuid, target_request_id uuid,
  target_package_id uuid, target_entries jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  package public.voucher_packages%rowtype;
  batch public.voucher_batches%rowtype;
  quantity integer;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Voucher issuance requires server credentials';
  end if;
  if not exists (select 1 from public.account_memberships m join public.accounts a on a.id = m.account_id
    where m.account_id = target_account_id and m.user_id = target_user_id and m.status = 'active'
      and m.role = 'owner' and a.status = 'active') then
    raise exception 'Voucher issuer is not an active account owner';
  end if;
  if jsonb_typeof(target_entries) <> 'array' then raise exception 'Invalid voucher batch'; end if;
  quantity := jsonb_array_length(target_entries);
  if quantity not between 1 and 50 then raise exception 'Choose 1 to 50 vouchers'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_account_id::text || target_request_id::text, 0));
  select * into batch from public.voucher_batches
    where account_id = target_account_id and request_id = target_request_id;
  if batch.id is not null then
    if batch.package_id <> target_package_id or batch.quantity <> quantity or batch.created_by <> target_user_id then
      raise exception 'Voucher request ID was already used for a different batch';
    end if;
    return batch.id;
  end if;
  if (select count(*) from public.voucher_batches where created_by = target_user_id
      and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Wait before generating another voucher batch';
  end if;
  select * into package from public.voucher_packages
    where id = target_package_id and account_id = target_account_id and status = 'active' for share;
  if package.id is null then raise exception 'Choose an active account package'; end if;
  insert into public.voucher_batches(account_id, request_id, package_id, created_by, quantity)
    values (target_account_id, target_request_id, target_package_id, target_user_id, quantity)
    returning * into batch;
  insert into public.vouchers(account_id, batch_id, created_by, code_digest, code_ciphertext,
    package_name_snapshot, duration_minutes_snapshot, price_tzs_snapshot,
    speed_limit_mbps_snapshot, data_limit_mb_snapshot)
  select target_account_id, batch.id, target_user_id, e->>'digest', e->>'ciphertext',
    package.name, package.duration_minutes, package.price_tzs, package.speed_limit_mbps, package.data_limit_mb
  from jsonb_array_elements(target_entries) e;
  return batch.id;
end;
$$;
revoke all on function public.issue_voucher_batch(uuid,uuid,uuid,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.issue_voucher_batch(uuid,uuid,uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
