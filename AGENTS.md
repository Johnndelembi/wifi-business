# HashiNet

Time-bound, device-limited WiFi access sold through vouchers. A person owns one account, connects
access points and may add voucher agents. Public repository (FSL-1.1-ALv2); renamed from HashiFi on
11 November 2026 ([ADR-0016](docs/engineering-decisions/0016-the-product-is-hashinet.md)).

This repository is the product and engineering source of truth. Keep this file short: it is a map.

## Current state

HashiNet is a Next.js app using Supabase Auth and Postgres. Email/password owner sign-up, passkey
sign-in and owner-managed email/password agent accounts are implemented. Old API, venue-admin,
router, voucher-sales and captive-portal code has been removed. The approved owner workspace now
has account-scoped packages, voucher issuance/redemption, transactions, guest/session views, agents,
portal editing, controller onboarding and firmware jobs. Physical AP-to-guest acceptance and public
deployment remain pending; see the active plan and local AP acceptance runbook. Schema lives in
`supabase/migrations/`.

## Map

- [PRODUCT.md](PRODUCT.md): product requirements and build status.
- [ARCHITECTURE.md](ARCHITECTURE.md): current system authority and boundaries.
- [DESIGN.md](DESIGN.md): visual system.
- [PLANS.md](PLANS.md): ExecPlan rules.
- [docs/README.md](docs/README.md): decisions, plans, security and runbooks.
- [README.md](README.md): developer setup.

## Working rhythm

1. State the change before editing. For substantial work, read `PLANS.md` and update an active
   ExecPlan.
2. Implement a complete journey in the target Next.js/Supabase stack. Do not recreate the removed
   NestJS/Prisma or business/venue role model.
3. Run `npm run verify` before a commit. Update the relevant ADR and `CHANGELOG.md` for settled or
   completed work.

## Commands and toolchain

- Node.js with npm 11.12.1. `npm ci` installs dependencies; `npm run dev` starts the web app on
  port 3006 and resumes durable jobs; `npm run verify` formats, lints, checks unused code,
  typechecks, runs offline contracts and builds. `npm run test:database` tests migrations/RLS and
  concurrent redemption in a disposable loopback `hashinet_test` database. `npm run db:deploy`
  applies missing hosted migrations after checking the configured project.
- Supabase schema changes are new SQL migrations under `supabase/migrations/`. Never edit an
  applied migration or drop production data without explicit approval.
- Keep the Supabase secret key, NuruPay key and webhook secret server-only. Keep access-point
  credentials encrypted at rest. Retain `ENCRYPTION_KEY`; never log plaintext keys or voucher codes.
- Pin exact dependency versions and commit `package-lock.json`.

## Rules

- Supabase RLS and server routes enforce authorization. UI visibility is not access control.
- Account owners sign up with email/password; agents use email/password. Keep passkeys and do not
  require MFA. One user has one account membership: `owner` or `voucher_agent`.
- Only owners create vouchers and transfer unused owner-issued codes to active account agents.
  Agents access only My vouchers, with their assigned inventory and their own voucher income;
  legacy agent-issued codes remain theirs.
- Guests redeem six-digit, single-use vouchers for one device without a mobile number or another
  payment. Owner generation takes a package and quantity. Reserve redemption atomically; a used
  code never becomes reusable (ADR-0024). Online mobile-money purchases require a matched,
  signature-verified successful webhook; polling, redirects and manual paid flags cannot establish
  payment proof (ADR-0023). Report online only after controller confirmation in both paths.
- Current AP onboarding targets TP-Link Omada: register sticker Serial Number and optional MAC,
  then copy the controller-generated account Inform URL into the AP. Discovery is not ownership;
  authenticate direct adoption with the AP admin login, persist attempts, and confirm the exact
  account-site/MAC before configuring WiFi. Encrypted AP credentials are server-only and removed
  after confirmation. A missing controller-reported serial stays owner-provided. No reset, takeover
  or guessed factory credentials. See ADR-0027. MikroTik remains a later provider journey.
- Stored times are UTC; business-day calculations use `Africa/Dar_es_Salaam`.
- Do not put real people's data or secrets in the repository, `ref/` or logs.
- New screens start as plain HTML prototypes in `prototypes/`; implement approved journeys from
  those prototypes.
