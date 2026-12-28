# Agent voucher income on Overview

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

The account owner sees how much voucher income each agent generated for Today, This week or This month on Overview. The existing period selector controls this breakdown alongside total revenue and data usage. Each active agent also sees their own voucher income above My vouchers, with the same period choices and a day-by-day table through the current day. An assigned voucher contributes its immutable package price only after controller-confirmed use; merely creating or transferring it does not count. Historic agent-issued vouchers already assigned to their original agents remain included.

## Progress

- [x] (2026-12-28) Inspected the existing owner period metric, voucher assignment and confirmed-use rules. The owner requested the same Today/Week/Month choices.
- [x] (2026-12-28) Added an additive migration that extends the owner-only period metric with an agent breakdown.
- [x] (2026-12-28) Added an agent-only period metric with daily rows and its private API.
- [x] (2026-12-28) Added the Overview breakdown and the agent's own income above My vouchers without another page.
- [x] (2026-12-28) Disposable database contracts pass, including owner/agent and cross-account isolation, reassignment, zero days, former agents and Tanzania boundaries.
- [x] (2026-12-28) `npm run verify` passed formatting, lint, unused-code check, TypeScript, 114 offline tests and production build. The full disposable database suite passed with the final owner and agent fixtures, and `git diff --check` passed.
- [x] (2026-12-28) At the owner's request, applied the sole pending migration to hosted Supabase, then read back its version, index, functions and execution grants. Fetched remote main before preparing the source push.
- [ ] Review authenticated owner and agent views against live records after code publication.

## Surprises & Discoveries

- The current overview recognizes voucher face value at `used_at`, not at issuance or transfer. There is no separate recorded cash collection by an agent.
- An unused voucher can be reassigned, but a used voucher cannot, so its assigned membership is stable after income recognition.
- The current period metric already calculates Tanzania day, Monday week and month boundaries. Extend it in a new migration to keep one period response and clock snapshot.

## Decision Log

- Attribute each used voucher to its assigned agent membership. Include historic agent-issued vouchers backfilled to that membership. Unassigned owner vouchers remain in account voucher income but outside the agent subtotal.
- Include active and former agents with zero values so the owner can see every agent and retained historic income. Use current profile names and membership IDs to distinguish agents.
- Add the breakdown to the existing `owner_period_metrics` JSON result through a new migration. Keep the route owner-only and parse the added fields before display. Until that migration is installed, retain the existing period cards and show the agent breakdown as unavailable.
- Give active agents a separate owner-inaccessible function that scopes to their exact membership and returns current-period income plus one daily row for every elapsed Tanzania business day in the period, including zero days. An agent's dashboard stays My vouchers.
- The owner authorized the hosted migration, commit and push after local verification on 28 December 2026. Install the migration before pushing code that reads its new income fields.

## Outcomes & Retrospective

The local implementation, app checks and disposable database contracts pass. The hosted migration was applied and its permissions verified. Authenticated visual acceptance remains pending.

## Context And Orientation

`apps/web/app/(account)/dashboard/page.tsx` renders Overview. `overview-period-metrics.tsx` owns the Today/Week/Month selector and fetches `apps/web/app/api/account/overview/period/route.ts`. `apps/web/lib/account/overview-period-metrics.ts` validates the JSON response. `apps/web/app/(account)/dashboard/vouchers/page.tsx` renders the agent's My vouchers page. The applied owner period function is in `supabase/migrations/20261227120000_owner_period_metrics.sql`, and voucher assignment is in `supabase/migrations/20261228120000_owner_voucher_transfers.sql`. Database contracts run through `scripts/test-database.mjs` against disposable `hashinet_test`.

## Plan Of Work

Create a new migration replacing the owner period function, retaining its existing fields and owner/account checks while adding an array of agent totals and an agent subtotal. Add a separate function for the signed-in agent's own period total and daily rows. Group used vouchers by assigned membership for the selected Tanzania period. Extend the TypeScript parsers, render a responsive Overview breakdown controlled by the existing selector and an income panel above agent My vouchers, then update the source-of-truth documents. Verify positive, zero, former-agent, unassigned, cross-account and non-owner cases.

## Concrete Steps

Run `npm run verify`, `npm run test:database` with only a loopback `hashinet_test` database, and `git diff --check`. Check the local owner Overview at desktop and phone widths if an authenticated preview is available. Inspect staged files before any later publication.

## Validation And Acceptance

- Today/Week/Month updates account revenue, data usage and every agent's voucher income together. Total users stays all-time.
- An assigned voucher used in the period contributes its snapshotted price once to that agent. Unused, connecting, deleted, future-used and other-account vouchers do not contribute.
- Reassignment before use credits the final holder; an earlier holder receives no income. Unassigned owner vouchers remain only in the account total.
- Historical agent-issued vouchers are attributed to their backfilled membership. Former agents keep historic values in the breakdown.
- The agent subtotal never exceeds account voucher income. Anonymous and agent sessions cannot read the owner metric.
- An active agent sees only their own redeemed-voucher value and daily rows above My vouchers; owners, removed agents, anonymous callers and other agents cannot read it through the agent function or route.

## Idempotence And Recovery

The metric is read-only. Repeated reads do not mutate vouchers or income. The migration only replaces the existing function and does not alter stored voucher records; if the new schema is not installed yet, the existing cards still load and the breakdown reports unavailable.

## Artifacts And Notes

No new screen is introduced. The breakdown appears below the existing Overview summary cards and uses their period selector.

## Interfaces And Dependencies

The `owner_period_metrics('day'|'week'|'month')` JSON keeps all existing fields and adds `agentVoucherIncomeTzs` and `agentVoucherIncome` rows containing membership ID, agent name/status, used voucher count and income TZS. The new `agent_voucher_income('day'|'week'|'month')` returns only the authenticated active agent's own period total and daily rows. Both routes are private and uncached; SQL membership checks enforce isolation.
