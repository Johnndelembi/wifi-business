# Security

## Identity and account access

Supabase Auth owns sign-in identities and sessions. Account owners sign up with email and password;
voucher agents use owner-created phone and password credentials. Passkeys remain available and MFA is
not required. The sign-up trigger creates an owner's `profiles`, `accounts` and
`account_memberships` rows. The account owner/agent role is enforced by PostgreSQL row-level security
and server workflows, not by navigation state.

The current database grants authenticated users access only through explicit RLS policies. Owners
can read their account and agents; a person can read and update their own profile. Agent creation
uses the Supabase Admin API from a server route after checking the signed-in user's active owner
membership. The Supabase secret key bypasses RLS and must stay server-side. Agent removal goes
through an owner-checked database function.

## Credentials and AP setup

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` may be used by the browser.
- `SUPABASE_SECRET_KEY`, NuruPay keys and future provider credentials are server-only.
- `ENCRYPTION_KEY` encrypts temporary AP admin credentials, generated site/operator credentials
  and voucher inventory. Never return plaintext or encrypted AP login credentials in owner reads.
- HashiNet account passwords belong to Supabase Auth. AP management passwords are separate,
  encrypted for controller adoption and removed after successful confirmation.
- Controller-generated account Inform URLs are owner-only setup data. Keep them out of logs,
  public responses, repositories and browser navigation URLs. Never invent their parameters.
- Register serial/optional MAC as inventory data. Neither is ownership proof. Require authenticated
  controller adoption, a successful result and matching non-Pending account-site inventory before
  binding an AP. Reject conflicting serials and devices managed elsewhere. A missing reported serial
  remains owner-provided (ADR-0027).
- Superseded encrypted Device Keys/import references are preserved only in a private migration
  archive, unavailable to browser roles. No runtime path reads or submits them.

## Omada network boundary

HashiNet operates the central Omada controller; owners do not provide controller credentials.
Controller reachability and adoption are separate from Next.js HTTP requests. Select ports and API
operations from the supported controller/AP versions. Use the actual account-site Inform URL returned
by the controller API. A saved AP row or copied URL is not proof that a device is online. Keep the
advertised Device Management host reachable by APs and confirm adoption before configuring them.
Do not invent per-device `omadacId` credentials (ADR-0027).

## Payments and vouchers

All accounts use HashiNet's shared NuruPay merchant key from the server. Only a signature-verified successful provider webhook, durably matched to the expected
account, purchase, amount, currency, mode and device context, may establish proof for internet
authorization. A provider status read, browser redirect, cash/manual flag or timeout cannot grant
access. Persist and deduplicate events while updating payment/access records transactionally
(ADR-0023).
The public checkout token is high-entropy and only its hash is stored. Raw webhook bodies are used
for signature verification and are not retained in the application event table.

A voucher code is a credential. It is returned only to the buyer's proven session or authorized
staff. Redemption must trace to verified successful webhook proof; report online only after the AP
confirms the device/user state.

## Personal data and time

Development uses invented data. Keep guest phone numbers, device identifiers, voucher codes, device
keys and provider payloads out of logs. Store times in UTC and calculate business dates in
`Africa/Dar_es_Salaam`.
