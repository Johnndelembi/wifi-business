# Supabase identity and database; Omada AP onboarding

Staff sign-in amendment: [ADR-0026](0026-email-sign-in-for-owners-and-agents.md) replaces the
phone-login details below. Both owners and agents now use email/password. The account/role
boundaries remain in force.

Status: accepted, 18 December 2026. Network onboarding assumptions corrected by
[ADR-0021](0021-omada-controller-adoption.md) on 21 December 2026.

Payment-proof alternatives are narrowed by [ADR-0023](0023-webhook-access-gates-wifi.md):
only verified successful provider webhooks establish online mobile-money payment proof.
[ADR-0024](0024-single-use-voucher-codes.md) adds separate single-use voucher redemption without
a payment webhook. Both authorization paths require controller confirmation before online.

## Context

HashiNet uses Next.js with Supabase Auth/Postgres. The current AP target is TP-Link Omada EAP110.
AP onboarding is updated by ADR-0027: owners register serial/optional MAC and copy the actual
account-site Inform URL into the AP. Authenticate direct adoption before binding equipment to
an account; do not invent per-device `omadacId` credentials. ADR-0021 retains the central-controller boundary. MikroTik is a later provider journey.

HashiNet's account-owner and voucher-agent roles, voucher lifecycle, and AP-confirmed activation
are current product requirements. ADR-0019 defines the account hierarchy. WACRM is an architectural
reference, not a source of HashiNet product behavior or screens.

## Decision

- Supabase Auth owns sign-in identity and sessions. Supabase Postgres with SQL migrations and RLS
  becomes the data and account-authorization foundation. Each person has one account membership
  with the role `owner` or `voucher_agent`.
- Next.js server routes/actions own privileged workflows and business decisions. Browser access is
  limited to operations explicitly permitted by RLS. A service-role key is server-only and used
  only for operations that need it.
- Account owners sign up with email/password. Voucher agents are created by an owner with a
  phone/password login. Keep passkey sign-in and do not require MFA/TOTP or recovery codes. Use
  Supabase's passkey API only with its experimental status recorded and the relying-party
  ID/origins fixed to the production host before enrollment.
- All accounts use one HashiNet NuruPay merchant key for online collections. Keep the key on the
  server and consider a payment paid only after NuruPay reports `succeeded` through a verified
  webhook or status read.
- Omada adoption and management require a real Omada controller. HashiNet manages account/site/AP
  mappings and supplies a valid controller-issued inform URL. `omadacId` identifies the controller;
  do not generate arbitrary values as a substitute for device authentication. Follow ADR-0021.
- The legacy NestJS/Prisma API, Better Auth routes, tunnel and router simulator were removed on
  21 December 2026. Existing production data was not dropped; removing runtime code is not
  permission to discard data.

The migration sequence and validation gates are in
[the Supabase and Omada ExecPlan](../exec-plans/active/supabase-and-omada.md).

## Consequences

- The web `.env.example` lists the Supabase URL, publishable key, server-only secret key where
  required, canonical app URL and NuruPay credentials. The owner supplies actual values. Migration
  credentials are kept in deployment/CLI secrets, not client code.
- Supabase RLS policies, SQL constraints and tests become part of the authorization boundary.
- TP-Link's current controller guide says ports 29810–29817 are essential for discovery and adoption
  across separate networks. The deployment must expose the required ports and validate the flow
  against supported AP/controller versions. Unsupported operations must fail clearly.
- Supabase passkeys are experimental. Re-evaluate this choice if the API changes or cannot meet the
  production relying-party and account-lifecycle requirements.
- Do not rewrite applied migrations or discard production data without explicit approval.

## Re-evaluate if

Supabase Auth or RLS cannot enforce account and agent scopes; passkey support becomes unsuitable for
production; supported Omada hardware cannot use the documented inform flow; or the device-control
service cannot safely implement discovery, adoption and voucher/session state.
