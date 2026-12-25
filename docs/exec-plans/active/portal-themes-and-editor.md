# Branded captive portal themes and editor

This ExecPlan is a living document maintained under `PLANS.md`.

## Purpose / Big Picture

An owner can choose one of four mobile-first guest themes, edit the business mark and key messages,
preview the result, save a private draft and publish a complete snapshot. A guest sees only the
published version. Voucher redemption and mobile-money access rules remain unchanged.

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
- [ ] (2026-12-25) Publish the application code and review the owner editor and guest page at phone
  and desktop widths. A real AP sign-in with delayed device discovery remains live acceptance.

## Surprises & Discoveries

- The current portal stores separate draft and published columns. Keep that boundary so an owner can
  experiment without changing a live AP sign-in page.
- The guest page is opened in captive-network browsers before internet access. Theme artwork must be
  bundled CSS and text; external fonts or image hosts would need extra Omada pre-auth access.

## Decision Log

- Decision: offer Hearth, New Year, Coastline and Night Market. Keep Hearth as the existing-account
  default. A theme sets recommended background/button colours, and the owner may override them.
  Date/Author: 2026-12-25 / Codex.
- Decision: allow a short text brand mark, eyebrow, announcement and footer note in addition to the
  existing name, heading, message, support phone and colours. No remote image dependency.
  Date/Author: 2026-12-25 / Codex.

## Outcomes & Retrospective

The new schema is deployed without changing the running page. The application UI and automatic
device lookup passed automated gates and await commit/push and the owner's live browser test.

## Context And Orientation

`apps/web/app/(account)/dashboard/portal/` renders the owner editor; `apps/web/app/wifi/[portalId]/`
renders the public guest page. `apps/web/app/api/account/portal/route.ts` validates writes. The
`portal_settings` table and `save_owner_portal` RPC are in `supabase/migrations/`. Omada points to
the public `/wifi/<portal-id>` URL. The network controller and NuruPay workflows are independent.

## Plan Of Work

Prototype the four visual directions, add the database contract, then use shared theme definitions
and CSS on both the editor preview and guest page. Keep existing voucher and purchase components.

## Concrete Steps

From the repository root, run `npm run verify` and the disposable `npm run test:database` with its
loopback `TEST_DATABASE_URL`. Apply only the new hosted migration with `npm run db:deploy` after the
local gate passes. Review `/dashboard/portal` and `/wifi/<portal-id>` in a browser.

## Validation And Acceptance

- Owner can select all four themes and edit copy/colours; an agent cannot write settings.
- Save draft does not alter the public portal; publish copies a complete, validated snapshot.
- A guest sees clear voucher and package actions on a narrow captive browser, with accessible text
  and usable inputs. Payment proof and single-use voucher rules are unchanged.

## Idempotence And Recovery

Migration is additive. The previous save RPC remains callable during rollout. Existing rows default
to Hearth. A failed UI deploy can be rolled back without deleting theme columns or published data.

## Artifacts And Notes

The HTML prototype is intentionally ignored by Git; the durable design decision is recorded here
and in `DESIGN.md` after review.

## Interfaces And Dependencies

New draft/published fields are `theme_id`, `brand_mark`, `eyebrow_text`, `announcement_text`, and
`footer_note`. The server-only guest query reads published fields. The owner route stays account
scoped; no guest submission or controller endpoint changes are required.
