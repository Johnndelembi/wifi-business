-- A deleted code keeps its digest so it can never be regenerated or redeemed.
alter table public.vouchers
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles(id);
alter table public.vouchers drop constraint vouchers_status_check;
alter table public.vouchers add constraint vouchers_status_check
  check(status in ('unused','redeeming','used','void'));
alter table public.vouchers drop constraint vouchers_check;
alter table public.vouchers add constraint vouchers_check check(
  (status='unused' and device_session_id is null and used_at is null
    and voided_at is null and voided_by is null)
  or (status='redeeming' and device_session_id is not null and used_at is null
    and voided_at is null and voided_by is null)
  or (status='used' and device_session_id is not null and used_at is not null
    and voided_at is null and voided_by is null)
  or (status='void' and device_session_id is null and used_at is null
    and voided_at is not null and voided_by is not null));
grant select(voided_at,voided_by) on public.vouchers to authenticated;

create function public.void_unused_voucher(target_voucher_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare voucher public.vouchers%rowtype;
begin
  if coalesce((select auth.role()),'')<>'authenticated' then
    raise exception 'Voucher deletion requires an account member';end if;
  select * into voucher from public.vouchers where id=target_voucher_id for update;
  if voucher.id is null then return false;end if;
  if not exists(select 1 from public.account_memberships m join public.accounts a on a.id=m.account_id
    where m.account_id=voucher.account_id and m.user_id=(select auth.uid()) and m.status='active'
      and a.status='active' and (m.role='owner' or (m.role='voucher_agent' and voucher.created_by=m.user_id)))
    then return false;end if;
  if voucher.status<>'unused' then return false;end if;
  update public.vouchers set status='void',voided_at=now(),voided_by=(select auth.uid())
    where id=voucher.id and account_id=voucher.account_id;
  return true;
end;$$;
revoke all on function public.void_unused_voucher(uuid) from public,anon,service_role;
grant execute on function public.void_unused_voucher(uuid) to authenticated;
