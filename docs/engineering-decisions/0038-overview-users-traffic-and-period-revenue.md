# All-time guest count and measured period totals

Status: accepted on 27 December 2026 following the owner's overview request and correction. Extends ADR-0030; hosted migration applied at the owner's request, with live acceptance pending.

## Decision

Overview shows three headline measures: Total users, Data usage and Revenue. Total users is the all-time count of distinct WiFi device MACs that have ever received controller-confirmed access on the account. Checkout and unconfirmed reservations do not count; a confirmed session stays in the count after expiry. A changed private MAC appears as another device, as in the free-time eligibility rule. The owner explicitly chose this all-time definition, so the period selector never changes Total users.

Today, This week and This month select the Tanzania business period for Revenue and Data usage. Week starts on Monday and month starts on the first day in `Africa/Dar_es_Salaam`. Revenue includes successful live mobile-money payments at their verified `paid_at` and used vouchers at their immutable snapshotted price and `used_at`. Free time, owner bindings, test payments, failed payments and pending payments contribute nothing. The existing `owner_overview()` remains the source for the other cards; a new owner-only period function returns these measures without changing older contracts.

The same selector controls an owner-only agent voucher income breakdown. Attribute a used voucher's snapshotted price to its assigned agent membership; unused transfers count zero. Because reassignment stops when redemption begins, the final holder remains the holder when use is confirmed. Backfilled historic agent-issued codes count for their original agent. Owner-held codes remain in account voucher income but outside the agent subtotal. Former agents remain visible with their historic values. An active agent sees only their own total and one daily row per elapsed Tanzania calendar day in Today, Week or Month above My vouchers. These amounts are redeemed voucher value, not recorded cash receipts. The additive agent metric migration was applied to hosted Supabase on 28 December 2026 at the owner's request; authenticated live review remains pending.

Omada's active client list supplies download and upload byte counters for the account's adopted AP and guest SSID. The existing controller observation worker forwards only validated counters. A service-only database function matches an active controller-confirmed guest session and stores a per-device cursor plus daily account byte deltas. The first reading is a baseline of zero rather than a retroactive estimate. Older or duplicate samples cannot add traffic again; a lower counter indicates a reset and contributes only the new value. The sum is controller-observed guest data from the first valid sample onward. Disconnects or controller gaps can leave unobserved traffic; the UI shows the tracking start and never presents earlier traffic as zero measured usage.

The cursor is private, the daily totals have owner-only RLS, and the recording function admits only service-role calls. Period metrics are owner-only and account scoped. No controller credentials, client names or raw addresses are returned in the Overview response.

## Consequences and validation

The new schema is additive and does not alter previous migrations, entitlements or payment proofs. The migration was installed before publishing code that calls the new recording function. Tanzania date boundaries, all-time distinct counting, valid income sources, first-sample baseline, duplicate and late readings, counter reset, account isolation and agent rejection passed in the disposable database. Confirm live Overview values after a real controller sample arrives.
