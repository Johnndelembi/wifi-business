# Period totals for the owner overview

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

The owner chooses Today, This week or This month on Overview and sees revenue and guest data usage for that Tanzania business period. Total users stays an all-time count of WiFi devices that have ever had controller-confirmed access. Revenue reuses the existing proven payment and voucher rules. A user is one distinct controller-confirmed WiFi device MAC. Data usage comes from byte-counter changes observed by the controller worker, with a visible tracking start and no invented historical traffic.

## Progress

- [x] (2026-12-27) Inspected the owner overview, voucher/payment income rules, confirmed device sessions and controller client counters. The current database has no traffic history; only live client counters are available.
- [x] (2026-12-27) Added an additive, owner-scoped daily traffic ledger and a service-only observation function in a new migration.
- [x] (2026-12-27) Added one owner-only period metric function and daily/weekly/monthly controls in the Today’s income area. Total users stays all-time after the owner's correction.
- [x] (2026-12-27) Disposable database tests passed all migrations, account isolation, income rules, Tanzania boundaries, duplicate/late observations, invalid counters and resets. `npm run verify` passed formatting, lint, unused-code check, types, 109 offline tests and production build. The anonymous local period route returned 403.
- [x] (2026-12-27) After the owner requested migration, testing and publication, the full disposable database suite passed again. `npm run verify` passed 111 offline tests and a production build. Hosted history showed only `20261227120000_owner_period_metrics.sql` pending; `npm run db:deploy` applied it. Hosted readback confirmed the version, tables, RLS and function grants. The local anonymous period route returned 403.
- [ ] Review the authenticated Overview and live controller traffic after code publication.

## Surprises & Discoveries

- The existing `owner_overview()` includes today’s revenue and a seven-day series, but no monthly period or stored traffic totals. A live Omada counter is scoped to a connected client, so summing current counters cannot produce trustworthy past-day totals.
- Omada provides `trafficDown` and `trafficUp` in client-list responses. The existing AP observation worker already reads clients at most once per minute per AP; that path can safely carry validated counters to a server-only database function.
- Initial traffic snapshots must establish a baseline. Treating a controller’s pre-existing cumulative value as today’s usage would invent historical traffic; the first observed value contributes zero and later deltas contribute to the day they were observed.

## Decision Log

- Today begins at local midnight, This week begins Monday, and This month begins on the first; all use `Africa/Dar_es_Salaam`. The selected period applies to revenue and measured data usage.
- At the owner's correction, Total users counts distinct device MACs with controller-confirmed access at any time, including expired sessions. The period selector changes revenue and data usage only. Repeat visits from one MAC count once. A private MAC change appears as a new device, consistent with the existing guest identity rule.
- Revenue counts successful live mobile-money payments at `paid_at` and used vouchers at `used_at`, using their immutable amounts. Free access and owner bindings are excluded; test, pending and failed payments are excluded.
- Data usage counts observed download and upload byte deltas for an account’s confirmed guest devices on the account’s adopted AP/SSID. It begins only after the first valid sample; earlier traffic is not backfilled. Missing counters never become zero measurements.
- The new tracking schema is additive. Do not change applied migrations or start a controller mutation to test it. The owner requested migration, testing, commit and push after local implementation.

## Outcomes & Retrospective

The implementation and disposable database contracts pass. Total users counts all confirmed WiFi devices across account history; revenue and observed data usage respond to the chosen period. The hosted schema is installed and its privileges have been read back. Authenticated visual and live traffic review remain pending. Traffic before the first observation is not reconstructed.

## Context And Orientation

The Overview server page is `apps/web/app/(account)/dashboard/page.tsx`. `apps/web/app/api/account/overview/route.ts` returns the existing owner summary. `apps/web/lib/network/operations.ts` calls Omada’s client list and `client-observations.ts` filters it to the exact AP and SSID. Schema belongs in a new `supabase/migrations/` file; disposable database contracts are listed by `scripts/test-database.mjs`.

## Plan Of Work

Store only validated per-device counter cursors and account/day totals, not raw controller client payloads. Update the traffic ledger after the existing presence snapshot using an idempotent service-only function. Add a period RPC with owner authorization and account-scoped sums. Render the three metrics with one accessible period selector. Show data usage as unavailable before tracking starts, and identify when tracking started so partial week/month history is clear.

## Concrete Steps

From the repository root run `npm run verify` and `npm run test:database` against the disposable loopback `hashinet_test` database. Inspect Overview at desktop and phone widths, verify the owner-only period API rejects anonymous requests, and ensure the current connected-device changes still build.

## Validation And Acceptance

- Changing Today/This week/This month updates revenue and measured data; Total users remains the all-time unique confirmed device count.
- Revenue preserves existing payment and voucher proof, uses Tanzania date boundaries, and excludes free, manual, test and pending amounts.
- Repeat device sessions do not increase unique-user counts; an unconfirmed checkout does not count. A confirmed expired device remains in Total users.
- A duplicate or late controller snapshot cannot double-count data. Counter resets and a disconnect/reconnect do not create negative usage. A missing counter does not create fake zero traffic.
- Each account sees only its own totals; agents and anonymous callers cannot read period metrics or insert traffic readings.
- No historical data usage is fabricated. The display identifies the start of measurement and presents a clear unavailable state before any valid reading.

## Idempotence And Recovery

The controller worker can retry a failed network job. The usage function compares new snapshots with the last accepted cursor in one transaction and ignores old timestamps, so retries cannot add traffic twice. A failed ledger write leaves the operation retryable. The migration does not delete or rewrite old sessions, vouchers or payments.

## Artifacts And Notes

The existing Overview page provides the visual starting point. The selected period controls the former Today’s income card and the two new user/usage cards.

## Interfaces And Dependencies

The owner-only period function returns numeric revenue/user/byte totals and the tracking start. The worker alone calls the service-only traffic function. Supabase RLS and explicit account checks enforce read scope; the Omada API secret stays server-side. Existing `owner_overview()` remains available for the other cards and legacy tests.
