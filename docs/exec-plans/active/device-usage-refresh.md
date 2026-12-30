# Restore connected-device usage refresh

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

The owner can open a connected device and read current Omada download and upload counters. The existing nested usage request instead reports “Invalid device session.” Route the refresh through a stable owner-scoped endpoint, retaining the old URL for existing clients and preserving the same controller and data-cap rules.

## Progress

- [x] (2026-12-28) Trace the detail UI, both session routes, the account device view and the hosted session ID format.
- [x] (2026-12-28) Add an explicit-ID usage endpoint and switch the detail UI to it.
- [x] (2026-12-28) Verify account-scoped lookup, invalid-ID handling, pending-session usage behavior and `npm run verify` (117 tests and production build).
- [ ] Confirm the current counters on a real owner session after the new route reaches the deployed app.

## Surprises & Discoveries

- The detail and nested usage routes apply the same UUID validation. The hosted database currently has 45 device sessions and all IDs are version 4 UUIDs. The reported 400 comes from validation before controller work.
- The exact browser request has not been observed. The static endpoint avoids dependence on the nested route parameter and retains the old endpoint for older clients.
- A focused test caught and corrected a copied UUID-pattern typo before final verification.

## Decision Log

- Keep the existing account-scoped database lookup, data-cap snapshot lookup and Omada client matching in one shared server function.
- New client code will send the session ID as an encoded query value to `/api/account/device-usage`; the route validates it before querying. The legacy nested URL uses the same shared function.
- No migration or controller configuration change is needed.

## Outcomes & Retrospective

The new static route and old nested route use one owner-scoped usage service. The detail panel calls the static route. Local tests and build pass; an authenticated, live controller reading still needs acceptance. A localhost HTTP smoke request could not be completed because automatic permission review timed out, so it does not count as a passed check.

## Context And Orientation

`apps/web/components/account/device-session-detail.tsx` fetches usage. `apps/web/app/api/account/sessions/[sessionId]/usage/route.ts` currently validates and reads the session, data cap and Omada client counters. `apps/web/app/api/account/sessions/[sessionId]/route.ts` separately serves the detail panel. `apps/web/lib/account/device-usage.ts` validates Omada counters and formats values.

## Plan Of Work

Extract the existing usage response into a shared server helper. Make both the old nested route and a new static route call it. Switch the detail panel to the static route. Keep errors safe and avoid logging device identifiers. Update `CHANGELOG.md`.

## Concrete Steps

Run `npm run verify` and `git diff --check`. Review static route behavior with a valid UUID, a malformed ID and an unauthenticated request if a local authenticated test setup is available.

## Validation And Acceptance

- A valid listed session no longer depends on a nested route parameter when Refresh usage is clicked.
- Missing or malformed IDs return 400; signed-out callers return 403; a valid ID outside the owner's account returns 404.
- Usage is shown only for a controller-confirmed current session and exact active Omada client, with the data-cap snapshot unchanged.
- The legacy route remains available for old browser bundles.

## Idempotence And Recovery

Both endpoints are read-only GET requests. Repeating Refresh usage only re-reads the current controller and database state.

## Artifacts And Notes

The hosted UUID check printed only UUID version counts, no device identifiers.

## Interfaces And Dependencies

No schema change. The new route accepts `sessionId` in the query string and returns the same JSON shape as the legacy usage route.
