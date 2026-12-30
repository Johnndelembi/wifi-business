# Branded captive portal themes and editor

This ExecPlan is a living document maintained under `PLANS.md`.

## Purpose / Big Picture

An owner can choose four visibly different mobile-first guest layouts, upload a logo, set its
position or hide it, align copy, edit all action labels and button appearance, and preview the
result. The footer is owner-controlled. A saved draft stays private until the owner publishes a
complete snapshot. Voucher redemption and mobile-money access rules remain unchanged.

## Progress

- [x] (2026-12-25) Build the plain HTML comparison in `prototypes/portal-themes/` and settle the
  guest layout and editor controls.
- [x] (2026-12-25) Add an additive portal settings migration and owner-only save RPC; verify draft
  isolation and RLS in the disposable database.
- [x] (2026-12-25) Implement theme selection, branded copy fields, phone preview, and the
  published guest page with responsive styles.
- [x] (2026-12-25) Run repository verification: 91 offline tests and production build pass; the
  disposable database suite passes, including portal/owner/agent and concurrent voucher/AP cases.
  Apply the additive migration to hosted Supabase; the isolated production build renders a published
  guest page with its theme, voucher and package controls (HTTP 200) without starting a local worker.
- [ ] (2026-12-25) Review the revised owner editor and guest page at phone and desktop widths.
  A real AP sign-in with delayed device discovery remains live acceptance after deployment.
- [x] (2026-12-26) Rework the four themes as different page compositions after owner feedback that
  the first release looked like one design with four palettes. Add logo upload, logo/text placement,
  editable action labels and button styling, and remove the fixed HashiNet footer. The owner later
  authorized committing and pushing this revision.
- [x] (2026-12-26) Run all 91 offline tests, format/lint/unused/typecheck/build, and the disposable
  migration/RLS/concurrency suite. Apply the additive v3 migration to hosted Supabase, restart the
  local web server on port 3006, and confirm the existing published guest URL returns HTTP 200.
- [x] (2026-12-30 11:56Z) Add independent Voucher and Buy visibility controls to the owner editor,
  draft preview, published guest page and new redemption/payment requests. Verify all four
  combinations, draft isolation and owner-only writes in the disposable database. `npm run verify`
  passed with 118 offline tests; the full disposable database suite passed, including its new
  portal-choice contract and concurrency checks. Hosted migration, code publication and live phone
  acceptance remain separate steps.
- [x] (2026-12-30) Add a pre-migration compatibility path for the public portal, voucher POST and
  owner saves after automatic approval review rejected applying the new hosted schema. Existing
  published portals can continue serving and owners can continue editing older fields until the
  migration is separately authorized.
- [x] (2026-12-30) Commit and push the verified choice controls as `95a234e`. After explicit owner
  approval, confirm the choice migration is the only pending hosted migration, apply it with
  `npm run db:deploy`, and read back both columns, the authenticated-only function grant, migration
  history and published-row backfill. All readback checks passed. Live captive-browser acceptance
  remains pending.

## Surprises & Discoveries

- The current portal stores separate draft and published columns. Keep that boundary so an owner can
  experiment without changing a live AP sign-in page.
- The guest page is opened in captive-network browsers before internet access. Theme artwork must be
  bundled CSS and text; external fonts or image hosts would need extra Omada pre-auth access. An
  uploaded owner logo therefore needs a same-origin public route, while the storage bucket stays
  private.
- The existing `show_packages` setting already hides Buy and blocks checkout POST. Voucher visibility
  needs a matching draft/published field and a new redemption POST gate; existing session status
  polling must continue after a choice is hidden.

## Decision Log

- Decision: offer Hearth, New Year, Coastline and Night Market. Keep Hearth as the existing-account
  default. A theme sets recommended background/button colours, and the owner may override them.
  Date/Author: 2026-12-25 / Codex.
- Decision: allow a short text brand mark, eyebrow, announcement and footer note in addition to the
  existing name, heading, message, support phone and colours. No remote image dependency.
  Date/Author: 2026-12-25 / Codex.
- Decision: accept a validated small raster logo in private Storage. Serve the published logo
  through HashiNet's origin only, using immutable file paths so draft replacement cannot change a
  live page. Expose position, alignment, action copy, primary/secondary colours, shape and layout
  as typed owner settings. No arbitrary markup, scripts, SVG or third-party asset host.
  Date/Author: 2026-12-25 / Codex.
- Decision: reuse `show_packages` for the Buy switch and add `show_vouchers` for the Voucher switch.
  Both may be off; the guest then sees a clear unavailable message. Defaults keep existing portals'
  Voucher choice visible, and hidden choices cannot initiate new transactions. An existing session
  can still report status. Date/Author: 2026-12-30 / Codex.

## Outcomes & Retrospective

The first theme schema and automatic device lookup are deployed. Owner feedback rejected the
visual similarity of the four themes. The revised editor, separate layouts and logo snapshot are
implemented and verified locally. The additive v3 schema is deployed; the owner authorized the
application code push. The new Voucher choice control and existing Buy choice control now publish
independent visibility. Their migration and owner-only snapshot contract passed in a disposable
database. The choice migration is applied to hosted Supabase and read back successfully. The editor
and published page still need a real captive-browser review.

## Context And Orientation

`apps/web/app/(account)/dashboard/portal/` renders the owner editor; `apps/web/app/wifi/[portalId]/`
renders the public guest page. `apps/web/app/api/account/portal/route.ts` validates writes. The
`portal_settings` table and `save_owner_portal` RPC are in `supabase/migrations/`. Omada points to
the public `/wifi/<portal-id>` URL. The network controller and NuruPay workflows are independent.

## Plan Of Work

Redesign the prototype around four different visual compositions. Add a new additive settings
migration and private logo bucket, owner upload/delete and same-origin public read routes. Reuse
one theme/setting contract in the owner preview and guest page. Keep existing voucher and purchase
logic; only their displayed labels and styles change.

## Concrete Steps

From the repository root, run `npm run verify` and the disposable `npm run test:database` with its
loopback `TEST_DATABASE_URL`. Apply only the new hosted migration with `npm run db:deploy` after the
local gate passes, if needed for the owner's local test. Review `/dashboard/portal` and
`/wifi/<portal-id>` in a browser. Commit and push after the owner authorizes publication.

## Validation And Acceptance

- Owner can select all four themes and edit copy/colours; an agent cannot write settings.
- Save draft does not alter the public portal; publish copies a complete, validated snapshot.
- A guest sees clear voucher and package actions on a narrow captive browser, with accessible text
  and usable inputs. Payment proof and single-use voucher rules are unchanged.
- All four choices have distinct layout, spacing and type hierarchy, not just different colours.
- Logo preview and public display use the HashiNet origin. Hidden logo and blank optional footer
  leave no extra badge or HashiNet attribution. All action buttons show the edited words and colour.

## Idempotence And Recovery

Migration is additive. The previous save RPC remains callable during rollout. Existing rows default
to Hearth. A failed UI deploy can be rolled back without deleting theme columns or published data.

## Artifacts And Notes

The HTML prototype is intentionally ignored by Git; the durable design decision is recorded here
and in `DESIGN.md` after review.

## Interfaces And Dependencies

The first migration added draft/published `theme_id`, `brand_mark`, `eyebrow_text`,
`announcement_text`, and `footer_note`. The next adds matching draft/published logo path,
placement, alignment, button colours/shape/layout and action-label columns. Owner PATCH remains
account scoped; upload and public image routes enforce draft/published isolation. No guest
submission or controller endpoint changes were required for the theme work. Choice visibility now
adds `show_vouchers` and `published_show_vouchers`, reuses `show_packages` for Buy, and saves through
`save_owner_portal_v4`. The guest voucher POST and checkout POST enforce the published choice flags;
status GETs remain available. The app falls back to the old published select and v3 save RPC while
the new column/function is absent, with the Voucher switch disabled until installation. The hosted
schema now includes that migration; the fallback remains useful during staged deploys.
