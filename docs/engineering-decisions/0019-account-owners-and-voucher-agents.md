# Account owners and voucher agents

Agent voucher issuance was superseded by [ADR-0039](0039-owner-issued-voucher-transfers.md) on 28 December 2026. Agents now receive owner-issued vouchers through transfer.

Staff sign-in amendment: [ADR-0026](0026-email-sign-in-for-owners-and-agents.md) replaces the
phone-login details below. Both owners and agents now use email/password. The account/role
boundaries remain in force.

Status: accepted, 18 December 2026. Supersedes the business-team hierarchy in ADR-0011 for the
replatformed HashiNet account experience.

Payment-proof alternatives are narrowed by [ADR-0023](0023-webhook-access-gates-wifi.md):
only verified successful provider webhooks establish online mobile-money payment proof.
[ADR-0024](0024-single-use-voucher-codes.md) supersedes the voucher-sale payment requirement:
staff generate six-digit codes by package and quantity without a customer mobile number; guests
redeem each code once for one device without a webhook. Both paths require controller confirmation.

## Context

The product is a self-service WiFi voucher system. A person signs up, owns their HashiNet account,
connects access points, reviews account dashboards and manages vouchers and payments. Some owners
delegate counter sales to voucher agents.

## Decision

1. A public email/password sign-up creates one user profile, one account and one owner membership.
   The owner is the administrator of that account.
2. An owner creates voucher agents with a name, Tanzanian mobile number and password. Agents sign
   in with that phone number and password. Agent credentials are created server-side and passwords
   are never stored in HashiNet tables or shown again after creation.
3. A person has one account membership, either `owner` or `voucher_agent`. Owners manage account
   settings, access points, dashboards, vouchers, payments and agents. Agents can create vouchers
   and read only their own sales. RLS and server workflows enforce these boundaries; hiding a page
   in the web is not authorization.
4. WiFi customers are not HashiNet account users. Their visits and voucher purchases are business
   records inside the account.
5. Keep passkey sign-in available for account users and do not require MFA. Account owners use
   email/password; voucher agents use phone/password.
6. Every account's online collection uses HashiNet's one NuruPay merchant key, held only on the
   server. A voucher sale is paid only after a verified `collection.succeeded` event or a verified
   provider status read. Account and agent attribution remains in HashiNet's records.

## Options considered

- The platform/business/venue owner-manager-operator hierarchy in ADR-0011. It fits a centrally
  onboarded multi-venue service but adds roles and invitations that do not match the owner's
  self-service account workflow.
- One owner account with owner-created voucher agents (chosen): each account is its own tenant, and
  sales can be attributed directly to the agent who made them.

## Consequences

- `accounts` and `account_memberships` replace businesses, platform scopes, venue roles and
  invitation-based team onboarding in the replatformed experience.
- `auth.users` holds credentials; `profiles` holds display name and login identifiers; passwords
  never enter application tables.
- Agents are phone-only identities confirmed by the server at creation. The owner is responsible
  for giving the agent their initial credentials. Later agent voucher workflows must write their
  creator membership on every sale and scope agent reads to that membership.
- Existing businesses, venues, routers, packages, vouchers and payments still require a deliberate
  account mapping before the old data store is retired. No production data is dropped by this
  decision.
- NuruPay proceeds land in the balance for HashiNet's shared NuruPay merchant key; this ADR does

## Re-evaluate if

The product begins serving agencies that need multiple accounts per user, staff who need broader
account roles, or separate merchant settlements per account.
