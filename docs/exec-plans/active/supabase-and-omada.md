# Supabase account journeys and Omada EAP110 onboarding

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

HashiNet uses Next.js with Supabase Auth/Postgres. A person signs up with email/password and owns
one account. Owners create voucher agents with a name, email and password. Keep
passkeys without an MFA gate. Agents can sell vouchers and read only their own sales; owners manage
APs, packages, payments, agents and account dashboards. Use one server-side NuruPay merchant key.

The verified pilot device is an Omada EAP110-Outdoor EU V3.20, running 5.1.38 Build 20261203. Owners register its Serial Number and optional MAC in
HashiNet; HashiNet owns the central controller service and is responsible for AP setup/adoption. A
real controller must receive the AP's device traffic and confirm connection. Controller ID is not a
per-device secret. Direct Inform adoption follows ADR-0027; complete physical EAP110 adoption and
guest acceptance before claiming readiness. MikroTik is a later provider journey.

## Progress

- [x] (2026-12-18–21) Implemented Next.js/Supabase owner auth, passkeys without MFA and owner-created
  email/password agents; migrated to npm and removed the explicitly authorized legacy runtime.
- [x] (2026-12-21) Applied account, owner workspace and external-portal migrations to hosted Supabase.
- [x] (2026-12-21–22) Configured Kiri Omada 6.3.0.112; identified EAP110-Outdoor EU V3.20, installed
  official firmware 5.1.38 Build 20261203 and confirmed manual local adoption. No device identifiers
  or credentials are recorded here.
- [x] (2026-12-22) Owner approved the revised BongoNet-informed screens, corrected vouchers to
  quantity-only six-digit single-use codes and authorized the complete backend implementation.
- [x] (2026-12-22) Owner created the explicitly approved platform API credential in `.env.local`.
  Verified trusted HTTPS/API access, isolated guest SSID/portal policy readback and automatic
  site-scoped Hotspot Operator login; removed temporary controller fixtures without touching the AP.
- [x] (2026-12-22) Implemented account-site mapping, Device Key receipts/serial verification, AP
  status/SSID/firmware jobs, atomic voucher workflows, payment-to-controller authorization and all
  approved workspace backends. Added 34 offline contracts, isolated SQL/RLS/race tests and CI.
- [x] (2026-12-22) Applied additive migration `20261222120000` using Supabase's published root CA;
  preserved data and confirmed the applied migrations match remote history. The phone-format fix is preserved in history; ADR-0026 now changes agents to email/password
  through a new migration, without enabling the Phone provider.
- [x] (2026-12-22) Applied the final email-agent/atomic-provisioning migrations, verified real
  owner/agent HTTP workflows and desktop/mobile screens, and removed invented acceptance fixtures.
  See [owner-workspace-and-payments](owner-workspace-and-payments.md).
- [x] (2026-12-24) Direct Inform adoption, reported serial/account-site identity and guest SSID/portal
  policy were confirmed on the pilot; temporary AP credentials were cleared.
- [x] (2026-12-24) Fixed local Inform/portal address resolution and guest HTTP listener reachability,
  added automatic origin-change reconciliation, and verified the live guest page/assets and policy.
- [ ] Accept real WiFi-client captive redirect, voucher/payment access and enforced expiry.
  The detailed audit is in [owner-workspace-and-payments](owner-workspace-and-payments.md).
- [ ] Public app deployment, reachable persistent controller, production scheduler and actual payment
  webhook delivery remain separate from the authorized localhost milestone.

## Surprises & Discoveries

- WACRM provides the architectural reference, not HashiNet roles or product screens.
- Supabase passkeys are experimental in the installed SDK; deployment RP ID/origins need alignment.
- TP-Link's AP guide documents inform URL parameters `dPort`, `mPort`, `omadacId`. TP-Link's
  controller guidance identifies `omadacId` as a controller ID. A randomly generated per-device ID
  is not a proven adoption or authentication mechanism.
- TP-Link's current discovery guide documents Controller Inform URL/IP Address for software and
  hardware controllers, plus Device Key ZTP from 5.15.24. Earlier cloud-only guidance in this plan
  was too narrow. Kiri's controller is now configured. Public device reachability is still pending.
- Saving a serial number, key or URL does not connect an AP. A controller must receive device traffic and confirm
  discovery/adoption. Port requirements depend on controller/device version and hosting.
- The first controller boot exceeded the image's five-minute readiness grace in Kiri's busy
  two-vCPU VM. A JVM diagnostic showed Spring classpath scanning, not a network handshake fault.
  The configuration now uses the default 1 GB Java heap and a ten-minute startup grace.
- EAP110 is available in multiple hardware revisions; model name alone is not sufficient for
  controller compatibility. Check the actual label/firmware before installing or configuring.
- TP-Link's [External Portal API guide](https://support.omadanetworks.com/nordic/document/132060/)
  targets Omada Controller v6.2.10 or above and documents guest authorization only. It provides
  Hotspot Operator login and `/api/v2/hotspot/extPortal/auth`, but not AP adoption, site assignment
  or SSID provisioning. The adapter follows its EAP fields and leaves `originUrl` empty as in the
  TP-Link sample.

## Decision Log

- (2026-12-22) Owner corrected the voucher journey: package and quantity generate six-digit,
  single-use access codes without a customer mobile number or online payment request. Guests redeem
  a code in the captive portal for one device. Redemption reserves the code atomically; controller
  confirmation starts its package time and permanently consumes it. Paid package checkout retains
  its signed-webhook requirement. Update the local prototype and product decisions first; the
  production voucher schema/routes are implemented; controller-backed acceptance remains pending (ADR-0024).
- Supabase owns identity/persistence; Next.js server workflows and database RLS enforce account scope.
- Owners self-register and create email/password agents. Keep passkeys and omit MFA (ADR-0019).
- NuruPay uses one HashiNet merchant key for all accounts; only verified success webhooks establish
  online payment proof (ADR-0023). Staff-issued voucher redemption is a separate entitlement (ADR-0024).
- Retire the old runtime completely at the owner's explicit instruction. Preserve production data,
  local secrets and existing database volumes; no compatibility routes.
- HashiNet, rather than each owner, operates the central compatible Omada controller. Keep the
  serial/optional-MAC and controller-generated Inform journey; report connection only after
  authenticated controller adoption and account-site verification.
- Follow ADR-0027: serial/optional MAC, controller-generated Inform URL and authenticated direct adoption.
  A MAC is an optional discovery identifier, not proof of ownership. AP admin credentials stay encrypted and are removed after adoption.

## Outcomes & Retrospective

The target app has replaced the removed stack. Approved workspace backends, managed controller
sites/operators, voucher entitlements and durable network jobs are implemented. Offline contracts,
isolated database tests and real controller configuration/operator checks passed. Physical
adoption and local guest reachability are confirmed; actual WiFi redirect, guest access and timed expiry remain acceptance steps. Final migration/local
browser progress is in the owner-workspace plan.

## Context And Orientation

`apps/web` is the only npm workspace. `supabase/migrations` owns the applied account and owner
workspace schemas. `apps/web/lib/payments/nurupay.ts` is connected
to public guest collection creation and signed webhook processing in local code.
`apps/web/.env.local` supplies local credentials and must never be printed or committed.

HashiNet's Omada controller is a platform dependency, not something each owner must provide. The Kiri
controller is persisted and configured for a local pilot. Its management endpoint is localhost-only. Do not restore the old NestJS API/tunnel
or invent a controller protocol listener. AP records are account-scoped; platform controller
credentials stay on the server.

## Plan Of Work

Implementation is complete for the approved local workspace. Physical acceptance and deployment
remain separate from build/SQL/controller profile checks:

1. Direct Inform adoption and guest policy readback are complete on the pilot.
2. Repair current local address/portal reachability and verify guest redirect on hardware.
3. Verify captive redirect, single-use voucher access and controller-enforced expiry.
4. After public deployment, verify real signed test-mode payment delivery, paid-to-online access,
   persistent controller/device routing and the production job scheduler.

## Concrete Steps

Run from the repository root:

```bash
npm ci
npm run verify
npm run dev
```

Local sign-in and sign-up are at `http://localhost:3006`. Configure Supabase Auth site/redirect URLs
and passkey RP/origins for this origin and the final production origin. For schema changes add a new
migration; never edit the applied account migration.

## Validation And Acceptance

- Verify passes without old code, dependencies or API routes.
- Browser receives only Supabase publishable values; admin and NuruPay secrets stay on the server.
- Cross-account and agent privilege restrictions are enforced in RLS and server workflows.
- Hardware/controller compatibility and adoption are demonstrated on the target EAP110.
- Registration requires serial and accepts an optional MAC; Inform setup/adoption follow ADR-0027.
- A serial number/controller ID alone never grants ownership; status comes from the controller.
- Device keys are absent from logs, URLs, deployment settings and read responses after setup.
- Payments require verified provider success and vouchers require confirmed device state.
- Owner, agent and guest journeys are reviewed live before production acceptance.

## Idempotence And Recovery

Supabase tracks applied migrations. Do not drop databases, reset the AP, replace firmware or take
over managed equipment during repository cleanup. Future controller changes need explicit device
ownership and recovery procedures. Repeated payment callbacks must not repeat a sale or activation.

## Artifacts And Notes

- [EAP110 support](https://www.tp-link.com/en/support/download/eap110/).
- [TP-Link controller inform URL guidance](https://community.tp-link.com/en/business/threads/topic/802898).
- [Network design](../../design-docs/network-architecture.md).
- [ADR-0021](../../engineering-decisions/0021-omada-controller-adoption.md).
- [ADR-0027](../../engineering-decisions/0027-direct-inform-ap-onboarding.md).
- [TP-Link External Portal API guide](https://support.omadanetworks.com/nordic/document/132060/).

## Interfaces And Dependencies

Supabase Auth owns credentials/sessions; accounts and memberships own tenant roles. NuruPay stays
server-side. Omada controller manages AP discovery/adoption; HashiNet uses its supported API and
account/site mappings. Controller endpoints, API modes and port requirements must be verified on the
selected version. MikroTik follows after Omada acceptance.
