# Owner-controlled free WiFi time

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

An owner can enable a complimentary WiFi offer, choose its duration and eligibility policy, and disable it immediately. A controller-identified eligible guest sees a dismissible captive-portal pop-up and may claim the time without a voucher or payment. The guest is reported online only after Omada confirms authorization. The owner approved applying the schema to the hosted database and requested a source-code push.

## Progress

- [x] (2026-12-26) Mapped current voucher, payment, guest session and controller authorization flows; confirmed owner policy choices.
- [x] (2026-12-26) Built owner setting and guest pop-up prototype.
- [x] (2026-12-26) Added atomic eligibility/claim storage, controller authorization source and account-scoped owner settings.
- [x] (2026-12-26) Added portal offer, claim and status endpoints and the guest/owner UI.
- [x] (2026-12-26) Disposable PostgreSQL suite passed migration, RLS, cooldown, confirmation and parallel-claim tests; `npm run verify` passed with 99 offline tests.
- [x] (2026-12-26) At the owner's explicit request, applied the free-time migration to the configured hosted Supabase project. The REST API recognizes the new table.
- [x] (2026-12-26) The owner refreshed the local captive-portal dashboard and confirmed that Save free time succeeded. The hosted API also returned 200 for the new read-only eligibility RPC.
- [x] (2026-12-26) Added the missing phone-preview offer with the saved duration, Claim free time and Not now actions. A preview claim demonstrates the connecting step without creating access. `npm run verify` passed again with 99 offline tests and a production build.
- [x] (2026-12-26) Changed the blocking modal into a compact in-page offer above the welcome and access choices. Added owner-editable eyebrow, duration title, message, claim and dismiss labels with a live phone preview.
- [x] (2026-12-26) Disposable PostgreSQL passed the additive offer-copy migration and owner RLS/length checks; `npm run verify` passed with 102 offline tests and a build. Applied only this pending migration to the previously approved hosted project; the REST API recognizes its columns.
- [ ] Review the authenticated guest pop-up and controller claim journey on the deployed version.
- [x] (2026-12-26) The owner requested a commit and push of the application code.

## Surprises & Discoveries

- Guests have no login identity. The owner chose the controller-confirmed WiFi device MAC as the customer identity; a private MAC change can make one phone appear new again.
- Existing authorizations require exactly one payment, voucher or owner binding. A free claim needs a separate explicit source; it must never count as payment or consume a voucher.
- Successful controller confirmation is stored separately from reservation. A pending claim must block duplicates, but a controller failure must not spend the customer's free eligibility forever.

## Decision Log

- A new customer has no previous controller-confirmed session for the account and device. A returning customer has at least one. Neither definition relies on a phone number.
- `new_only`: one successful free claim for a new device. `every_24_hours`: any device can claim again 24 hours after its last successful claim. `returning_after_days`: only a returning device may claim, then wait the selected number of days after its last successful claim.
- A pending claim temporarily blocks duplicate grants and is idempotent for its browser token. The cooldown is anchored to the accepted claim timestamp once controller authorization succeeds. A failed/unconfirmed claim can expire and does not consume the cooldown.
- The offer is shown only after controller device identification and only when eligible. Dismissal affects the current portal view; claiming is voluntary. Disabling prevents new claims without revoking grants already accepted.
- Settings are saved immediately in a separate owner-only panel on the captive-portal workspace; there is no misleading draft/publish distinction for an active offer.
- The owner phone preview opens the offer when saved free time is enabled. Its buttons demonstrate the appearance and connecting step only; the real guest button makes a controller-verified claim.
- The owner corrected the placement: the offer belongs near the top of the portal content and must leave voucher and package choices usable. Offer copy includes a `{duration}` placeholder so changing the free-time length does not leave a stale title.
- The offer content now uses one shared renderer for the owner phone preview and the real guest page. A preview claim only demonstrates the connecting state; a real claim still requires the signed device ticket and controller confirmation.

## Outcomes & Retrospective

The implementation and database contracts pass. The hosted schema is installed at the owner's request, and the owner confirmed the original settings save on the local app. The phone preview now reflects the editable top offer as the owner types. The new copy save and real AP claim remain pending owner acceptance.

## Context And Orientation

The guest portal is `apps/web/app/wifi/[portalId]/guest-checkout.tsx` and its server page. Owner captive-portal settings live at `apps/web/app/(account)/dashboard/portal/`. The voucher route demonstrates connection tickets and opaque guest status tokens. `apps/web/lib/network/authorize-guest.ts` is the controller grant path. Migrations in `supabase/migrations/` own all eligibility and entitlement rules. A device means the MAC confirmed by Omada for an account/site/SSID.

## Plan Of Work

Create plain HTML owner and guest prototypes. Add settings and claim tables with owner RLS, then an atomic service-only claim function that checks policy and current entitlements under a device lock. Extend the authorization source and controller confirmation functions for free claims, retaining payment webhook proof for paid grants. Add owner settings route/UI and public eligibility/claim/status routes; render an accessible pop-up after device identification. Test concurrency, disabled policies, all three audiences, cooldown boundaries, controller failure and confirmation, account isolation and duplicate retries.

## Concrete Steps

From the repository root run `npm run verify` and `npm run test:database` against the disposable loopback `hashinet_test` database. Review owner settings and the guest pop-up locally on phone and desktop.

## Validation And Acceptance

- Owner can choose duration, one of three audiences, selected-day interval and enabled state. Disable stops new offers immediately.
- Owner can edit the offer's heading, duration title, message and both button labels; the phone preview updates while typing and `{duration}` expands from the selected free-time length. Save persists bounded plain text for the guest page.
- New-only appears only when the device has no confirmed history; 24-hour reappears after a rolling 24 hours from the last successful claim; returning-only requires confirmed history and selected-day spacing.
- A guest can dismiss, ignore or claim the small offer at the top without losing voucher and package choices. Repeated taps or parallel requests cannot create extra free access. Status says pending until controller confirmation, then online.
- Free claims never set paid flags, create payment/voucher records or bypass account/AP/device matching. Existing pending/active entitlements do not receive a conflicting grant.
- Hosted schema was applied with owner approval; deployed guest acceptance is pending.

## Idempotence And Recovery

Settings updates are replaceable. Claim requests use a browser-held random token for idempotency. Failed controller attempts are retried by the existing durable authorization worker while the reservation is live. An expired unconfirmed reservation can be replaced; a confirmed claim remains in the cooldown history. The additive migration does not delete existing records.

## Artifacts And Notes

Prototype: `prototypes/free-time-offer/index.html` (Git-ignored). User decisions: WiFi device identity, cooldown from the last successful claim, and returning-only requires a prior confirmed session.

## Interfaces And Dependencies

Owner settings route is account-owner only. Public endpoints require a signed connection ticket or a high-entropy status token. Database service functions enforce all grant and cooldown decisions; UI visibility is not authorization. The controller client must verify the exact registered AP/site/SSID and confirm access before reporting online.
