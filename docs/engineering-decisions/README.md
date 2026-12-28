# Engineering decisions

Settled decisions and their rationale (architecture decision records). They are binding:
do not reverse one without a new record that states the new evidence, the trade-off and
the reason.

A record holds the decision, why it was made and what must hold. How a feature works
belongs in a [design document](../design-docs/README.md); the work belongs in an
[ExecPlan](../exec-plans/README.md).

Statuses: `accepted`, `rejected` or `superseded`. Superseded records remain as historical context;
the linked current record defines what holds now. A record may be widened in place when the decision
grows without changing direction; its status line says when. Number records sequentially as
`NNNN-short-slug.md`; numbers are never reused, so links stay valid.

| Record | Decision | Status |
| --- | --- | --- |
| [0001](0001-start-from-a-working-system.md) | Start from a working hotspot system | accepted |
| [0002](0002-toolchain.md) | NestJS, Prisma, PostgreSQL and legacy Bun runtime | superseded by [0020](0020-npm-workspaces.md) and [0018](0018-supabase-auth-and-network-providers.md) |
| [0003](0003-api-owns-logic-web-presents.md) | The API owns business logic and workflows; the web presents | superseded by [0018](0018-supabase-auth-and-network-providers.md) |
| [0004](0004-types-without-any-or-undefined.md) | Types without `any` or `undefined` | accepted |
| [0006](0006-router-management-tunnel.md) | Routers are managed through a tunnel they open to the platform | superseded by [0018](0018-supabase-auth-and-network-providers.md) |
| [0010](0010-payments-and-sms.md) | Payments, vouchers and SMS | superseded by [0018](0018-supabase-auth-and-network-providers.md) |
| [0009](0009-venue-branding.md) | A business's profile and each venue's brand, with images in R2 | superseded by [0019](0019-account-owners-and-voucher-agents.md) |
| [0008](0008-captive-portal.md) | How a guest reaches the portal, signs in and comes back |
| [0007](0007-sign-in-with-better-auth.md) | Sign-in with Better Auth, inside HashiNet (replaces 0005) | superseded by [0018](0018-supabase-auth-and-network-providers.md) |
| [0011](0011-platform-and-business-scopes.md) | Legacy business scopes and platform roles | superseded for the account experience by [0019](0019-account-owners-and-voucher-agents.md) |
| [0012](0012-audit-log.md) | The audit log, scoped like everything else | accepted |
| [0013](0013-onboarding-packages-and-pricing.md) | Onboarding packages and pricing | superseded by [0019](0019-account-owners-and-voucher-agents.md) |
| [0014](0014-service-access-and-venue-lifecycle.md) | Service access, archiving, and the venue lifecycle | superseded by [0019](0019-account-owners-and-voucher-agents.md) |
| [0015](0015-voucher-online-limit-through-radius.md) | A voucher is limited by the devices online at once, through RADIUS | superseded by [0018](0018-supabase-auth-and-network-providers.md) |
| [0016](0016-the-product-is-hashinet.md) | The product is HashiNet | accepted |
| [0017](0017-a-voucher-exists-only-by-its-sale.md) | A voucher exists only by its sale | superseded by [0024](0024-single-use-voucher-codes.md) |
| [0018](0018-supabase-auth-and-network-providers.md) | Supabase identity and database; Omada AP onboarding | accepted |
| [0019](0019-account-owners-and-voucher-agents.md) | Account owners and voucher agents | accepted |
| [0020](0020-npm-workspaces.md) | npm workspaces and package lock | accepted |
| [0021](0021-omada-controller-adoption.md) | Omada adoption uses a real controller; EAP110 compatibility must be verified | accepted |
| [0022](0022-ap-serial-number-and-device-key.md) | AP registration uses Serial Number and Device Key | superseded by [0027](0027-direct-inform-ap-onboarding.md) |
| [0023](0023-webhook-access-gates-wifi.md) | Verified payment webhooks gate WiFi access and controller confirmation reports online | accepted |
| [0024](0024-single-use-voucher-codes.md) | Staff generate six-digit codes; each connects one device once without a payment webhook | accepted |
| [0025](0025-controller-operations-and-entitlements.md) | Durable controller operations, verified AP ownership and fixed guest entitlements | accepted |
| [0026](0026-email-sign-in-for-owners-and-agents.md) | One email/password sign-in for owners and owner-created voucher agents | accepted |
| [0027](0027-direct-inform-ap-onboarding.md) | Optional MAC registration, controller-provided Inform URL and authenticated direct adoption | accepted |
| [0028](0028-site-based-guest-portal-address.md) | Site-based guest portal URLs and automatic controller reconciliation | accepted |
| [0029](0029-controller-verified-guest-connection.md) | Controller-verified guest metadata, scoped tickets and local HTTP voucher sessions | accepted |
| [0030](0030-device-presence-and-voucher-income.md) | Fresh device signal/presence and income from confirmed voucher use | accepted |
| [0031](0031-package-expiry-and-owner-bindings.md) | Remaining-duration grants, confirmed cutoff and explicit owner device bindings | accepted |
| [0032](0032-public-omada-controller.md) | Persistent public controller, trusted IP HTTPS and preserved instance identity | accepted |
| [0033](0033-owner-access-point-removal.md) | Owner-confirmed AP removal preserves history and blocks further activations | accepted |
| [0034](0034-branded-captive-portal-themes.md) | Bundled guest themes, owner draft/publish snapshots and automatic device lookup | accepted |
| [0035](0035-owner-logo-and-portal-composition.md) | Distinct guest layouts, private owner logos and editable portal composition | accepted |
| [0036](0036-device-based-free-time-offers.md) | Owner-controlled device-based free WiFi time with atomic eligibility and controller confirmation | accepted locally |
| [0037](0037-permanent-unused-voucher-deletion.md) | Deleting unused vouchers permanently voids their codes while preserving audit and uniqueness | accepted locally |
| [0038](0038-overview-users-traffic-and-period-revenue.md) | All-time confirmed guest devices, measured data usage and period revenue on Overview | accepted locally |
| [0039](0039-owner-issued-voucher-transfers.md) | Owner-only voucher issuance and audited assignments to agents | accepted locally |
