# Permanently invalidate unused vouchers

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

An owner or voucher agent can press Delete beside an unused voucher on My Vouchers. The code becomes unusable everywhere and disappears from the default inventory, while an audit row remains under a Deleted filter. Agents may delete only their own issued vouchers. The owner approved applying the schema to the hosted database and requested a source-code push.

## Progress

- [x] (2026-12-26) Inspected voucher inventory, redemption row locking and member scope.
- [x] (2026-12-26) Built the row prototype and added an atomic invalidation migration.
- [x] (2026-12-26) Added the DELETE endpoint and My Vouchers action/filter.
- [x] (2026-12-26) Disposable PostgreSQL suite passed role scope, voided-code rejection and a two-connection delete/redeem race.
- [x] (2026-12-26) `npm run verify` passed: format, lint, unused-code check, types, 99 offline tests and production build.
- [x] (2026-12-26) Re-ran disposable database tests after allowing an unused voucher to retain a prior attempt timestamp; all migrations, contracts and races passed.
- [x] (2026-12-26) At the owner's explicit request, applied the voucher-void migration to the configured hosted Supabase project.
- [ ] Finish authenticated visual review.
- [x] (2026-12-26) The owner requested a commit and push of the application code.

## Surprises & Discoveries

- Physical deletion would lose the code digest, permit the same six-digit code to be regenerated, and damage batch audit. A retained void row is necessary to make deletion permanent.
- Redemption already locks the voucher row with `FOR UPDATE`; a void function can use the same lock so exactly one operation wins.
- An unused voucher may retain a prior attempt timestamp. Deletion preserves that timestamp as audit history.

## Decision Log

- Display the action as Delete and store `status='void'`, `voided_at` and `voided_by`. A voided code is never redeemable or generated again because its digest remains unique.
- Owners may void any unused account voucher; agents may void only unused vouchers they issued. Neither role can void a connecting or used voucher.
- Hide voided rows from the default inventory, but show them with an explicit Deleted filter. A direct code search may find a voided row for audit.

## Outcomes & Retrospective

The database behavior and UI implementation pass verification. The hosted schema is installed. Authenticated visual review is pending.

## Context And Orientation

The page is `apps/web/app/(account)/dashboard/vouchers/`. Inventory mapping lives in `apps/web/lib/vouchers/inventory.ts`. Redemption is `public.redeem_voucher` in the Supabase migrations and is called by the public voucher route. `getMemberContext()` provides the caller's account and role.

## Plan Of Work

Prototype the row control. Add an additive migration and a database function that locks and voids only eligible rows. Expose a member-scoped DELETE route. Update inventory filter/row action and keep pagination coherent after deletion. Add database and offline tests and verify the app.

## Concrete Steps

Run `npm run verify` and `npm run test:database` using only the disposable loopback `hashinet_test` database. Review the My Vouchers page locally while signed in as an owner and agent.

## Validation And Acceptance

- Only unused vouchers show Delete; action asks for confirmation and refreshes the list.
- Voided codes cannot redeem; a concurrent redemption either wins first or observes the void and fails.
- An owner can void account vouchers; an agent can void only their own; no caller can void used or connecting codes.
- Default inventory excludes deleted rows; Deleted filter preserves audit visibility and permanent digest uniqueness.
- Hosted schema was applied with owner approval; deployed UI acceptance is pending.

## Idempotence And Recovery

Repeating a delete for an already voided code returns a harmless conflict. The migration is additive and keeps existing vouchers. Test scripts reset only the named disposable database.

## Artifacts And Notes

Prototype: `prototypes/delete-unused-voucher/index.html` (Git-ignored).

## Interfaces And Dependencies

The DELETE route accepts an opaque voucher UUID and does not transmit or log the six-digit code. The database function enforces membership, row state and account scope while holding the same row lock used by redemption.
