# Calendar filters and copy actions for My vouchers

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

My vouchers marks unused rows with a translucent green tint and used rows with a translucent red tint. Staff can copy an unused code from its row. A date-type choice and calendar range filter vouchers by either issuance or use date, across all result pages.

## Progress

- [x] (2026-12-27) Inspected the existing inventory query, code search, shared table, themes and voucher lifecycle. The owner chose both issued and used dates with a date-type choice.
- [x] (2026-12-27) Implemented row colours, copy feedback, Created/Used date controls and visible used timestamps.
- [x] (2026-12-27) Validated date filters in both inventory APIs and applied them before pagination. Date boundary tests cover inclusive Tanzania days and malformed ranges.
- [x] (2026-12-27) `npm run verify` passed formatting, lint, unused-code checks, types, 111 offline tests and the production build. `git diff --check` passed, and the local server responded on port 3006 with the expected sign-in redirect for an anonymous voucher-page request. The owner then requested commit and push.

## Surprises & Discoveries

- Voucher codes are already decrypted only in the authenticated inventory path; the browser can copy an unused code directly from that row.
- The inventory list is server-paginated. Client-only date filtering would show incomplete pages and wrong Next/Previous results.

## Decision Log

- Date ranges use inclusive Tanzania calendar days. Both empty dates mean no date restriction. The type chooser defaults to Created; Used date ranges match vouchers with a `used_at` timestamp.
- Use the same filters for code search and normal browsing. Keep code search in a POST body, not a URL.
- Apply distinct row tints and matching status-pill tones in both themes; leave connecting and deleted rows neutral to the row tint.
- The owner requested publication after the local feature was verified.

## Outcomes & Retrospective

The local implementation passes the full app check. No schema migration is required. Inventory rows now distinguish unused and used states, copy unused codes with feedback, and filter by Created or Used calendar days through the existing scoped server query.

## Context And Orientation

`apps/web/app/(account)/dashboard/vouchers/voucher-workspace.tsx` renders the inventory and its pagination. `apps/web/app/api/account/vouchers/route.ts` and `search/route.ts` load it. `apps/web/lib/vouchers/inventory.ts` applies account and agent scope before pagination. `apps/web/components/ui/ui.tsx` owns the shared Table row rendering. `apps/web/app/hearth.css` contains theme tokens.

## Plan Of Work

Add a validated date range contract used by both voucher endpoints. Filter on `created_at` or `used_at` inside the scoped query before `.range`. Keep submitted filters stable while navigating pages or refreshing after deletion. Add a per-row Copy code button for unused vouchers and status-specific row classes.

## Concrete Steps

From the repository root run `npm run verify`, then review `git diff --check` and `git status --short`. No schema migration is needed.

## Validation And Acceptance

- Unused rows look green and offer Copy code and Delete. Used rows look red and offer neither action. Connecting/deleted rows retain their own status labels.
- A successful copy reports confirmation; a blocked clipboard reports an actionable error. The copied string is exactly six digits, including leading zeroes.
- Issued and Used calendar ranges return the expected rows, inclusive of the chosen end day in `Africa/Dar_es_Salaam`, with no client-side page gaps.
- Invalid dates, reversed ranges and unknown date types return 400. Code search does not put codes in URLs. Owner and agent inventory scope is unchanged.

## Idempotence And Recovery

These edits change filtering and display only. Applying or clearing a filter does not mutate vouchers. Failed loads keep the current list and applied pagination state so retry is safe.

## Artifacts And Notes

No schema change is needed for these voucher filters. The owner requested publication with the other verified dashboard changes.

## Interfaces And Dependencies

The voucher list and exact-code search APIs accept `dateType`, `from` and `to`. The inventory service receives parsed UTC boundaries. Existing encrypted storage, voucher authorization and single-use transitions remain authoritative.
