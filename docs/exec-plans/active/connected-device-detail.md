# Connected device pages and detail drawer

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

The owner sees ten non-expired device sessions per page, can move among pages, and opens a session in a sliding detail panel. The panel shows the complete recorded session context, including IP address and radio band, plus a small chart of that device's confirmed WiFi access starts over the last week or month. The owner requested a source-code push.

## Progress

- [x] (2026-12-26) Inspected the current list, view, controller radio contract and owner access policy.
- [x] (2026-12-26) Built a plain HTML prototype and the account-scoped detail endpoint.
- [x] (2026-12-26) Implemented pagination, drawer and chart.
- [x] (2026-12-26) `npm run verify` passed: formatting, lint, unused-code check, types, 99 offline tests and production build. The local owner-only detail endpoint returned 403 without a session.
- [x] (2026-12-26) Removed expired access from both the first page and paginated API, removed its status filter, and added a deadline refresh. Read-only hosted REST accepted the filter syntax; `npm run verify` passed again.
- [ ] Review the authenticated local page at phone and desktop widths with the owner.
- [x] (2026-12-26) The owner requested a commit and push of the application code.

## Surprises & Discoveries

- `account_device_sessions` omits IP address and radio ID; `guest_device_sessions` stores both and already has owner read policy.
- Session records capture confirmed access starts and controller presence snapshots, not packet or traffic history. The chart must say what it counts.
- The shared `ActivityTable` also renders guest history, which should retain its existing 50-row paging.
- The detail route pages recent history in batches of 1,000; if a single device exceeds 20,000 starts in the 30-day window, its detail stays available and the chart reports unavailable instead of showing an incomplete count.
- A session can have a stored state other than `expired` after its deadline passes. Exclude both the expired state and any elapsed non-null access deadline from the list; keep history for the device chart.

## Decision Log

- Use 10-row server pagination with exact total and page buttons for device sessions only. Keep all query results account-scoped.
- The list omits expired sessions across every status filter. When a visible deadline passes, remove the row promptly and refresh the count and page; an empty last page moves to the previous valid page.
- Fetch IP, radio ID and 30 days of confirmed starts only when the owner opens a drawer. Show 0 as 2.4 GHz and 1 as 5 GHz, matching the Omada external portal contract.
- Group chart days in `Africa/Dar_es_Salaam`; week means seven calendar days and month means thirty calendar days, including today.
- Review the deployed dashboard and live behavior with the owner.

## Outcomes & Retrospective

The feature is implemented and builds successfully. Expired access is absent from the first page and subsequent pages, while its recorded history remains available for chart counts. Authenticated visual review and live acceptance are pending. The chart represents confirmed starts rather than packet-level traffic.

## Context And Orientation

The server page is `apps/web/app/(account)/dashboard/sessions/page.tsx`; the paged route is `apps/web/app/api/account/sessions/route.ts`. `apps/web/components/account/activity-table.tsx` renders the current list. `apps/web/lib/supabase/database.types.ts` describes stored session fields. Owner authentication comes from `getOwnerContext()`.

## Plan Of Work

Create the prototype under `prototypes/connected-device-detail/`. Add an owner-only detail route that reads one account session and its stored controller context, then counts recent confirmed starts for the same device. Update the list and drawer, add responsive and motion-reduced styles, and verify the account scoping and chart grouping.

## Concrete Steps

Run `npm run verify` from the repository root after implementation. Open `/dashboard/sessions` while signed in as an owner and review the drawer at phone and desktop widths. The unauthenticated `/api/account/sessions/<uuid>` route should return 403.

## Validation And Acceptance

- Ten rows at most per page; previous, next and page navigation preserve the status filter.
- Expired states and elapsed access deadlines do not appear in any Connected Devices page or count, while other status filters remain available.
- Opening a row shows stored IP/radio context, package, AP, state, times and cutoff action without leaking another account's session.
- Seven- and thirty-day charts count controller-confirmed access starts and include zero days. The panel closes with Escape and restores focus.
- Review the connected-device list and drawer on the deployed version.

## Idempotence And Recovery

The UI and read-only GET route can be retried safely. No migration or production mutation is planned. Refreshing controller observations remains the existing explicit action.

## Artifacts And Notes

Omada radio IDs are documented by TP-Link: 0 = 2.4 GHz, 1 = 5 GHz. The prototype is `prototypes/connected-device-detail/index.html` (ignored by Git). The local build includes the new detail route and `git diff --check` passed.

## Interfaces And Dependencies

The list GET route returns `{ rows, total, hasMore, refreshing }`. The detail GET route will return the account-owned session, stored context and access-start timestamps. Supabase RLS and explicit `account_id` conditions guard both reads.
