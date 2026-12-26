# Approved owner workspace and controller-backed WiFi

This living ExecPlan follows `PLANS.md` and the Supabase/Omada plan. The owner approved the revised
BongoNet-informed prototype and asked for its complete backend on 22 December 2026.

## Purpose / Big Picture

An owner manages packages, vouchers, agents, payments, guests, APs, firmware and a published portal.
Agents generate vouchers by package/quantity and see only their own inventory. Guests redeem a
single-use code or pay through mobile money; controller confirmation is required before online.
Prepare local serial/optional-MAC registration, guided AP Inform setup and authenticated adoption.

## Progress

- [x] (2026-12-25, owner request) Added an owner-only Remove access point action with deliberate
  confirmation. Preserve vouchers/payments/sessions/bindings and registered AP ownership in a
  removed record, hide it from active lists, block further grants/configuration, and request
  revocation for existing access. Retain observations needed to finish cutoffs. No hardware reset
  or controller Forget operation. Serialize removal with running controller/grant work, allow
  owner re-registration under the existing identity rules, and test RLS/concurrent boundaries in
  the disposable database. Do not remove the pilot AP during verification.
- [x] (2026-12-25) All 14 migrations and SQL contracts pass, including removal/agent/foreign-account
  checks, busy operations/guest leases, late webhook accounting, retained income/history and
  separate-connection removal-versus-worker admission without deadlock. Applied
  `20261225060449_owner_access_point_removal.sql` to hosted Supabase while preserving the real AP.
- [x] (2026-12-25) Final `npm run verify` passes: 80 offline tests, formatting/lint/unused checks,
  types and production build. Removal prototype interaction/focus/layout checks pass at desktop,
  375px and 320px in both themes. Stable localhost preview restarted on 3006; sign-in returns 200,
  anonymous removal returns 403 and production HTML contains no development reload client. Hosted
  readback confirms the removal column is available and no real AP was removed. Security advisors
  were reviewed before/after: the added owner-checked RPC is intentionally authenticated; the
  pre-existing leaked-password-protection warning is outside this change.

- [x] (2026-12-22) Implemented all approved workspace screens and their authenticated APIs.
- [x] (2026-12-22) Added package speed/data limits and immutable entitlement snapshots, account
  profile/password updates, agent pause/restore/password reset, portal business/support snapshots,
  transaction filtering/CSV, overview and guest/session views.
- [x] (2026-12-22) Added idempotent encrypted six-digit voucher batches, role-scoped inventory,
  transactional one-device redemption, secret session proof, throttling and expiry-aware status.
- [x] (2026-12-22) Added Omada Open API site/Hotspot Operator provisioning, serial/MAC validation,
  Device Key operation receipts, staged SSID/portal setup, client refresh and firmware jobs.
- [x] (2026-12-22) Verified trusted controller HTTPS/API authentication, guest SSID/portal/access
  policy readback and generated Hotspot Operator login with temporary fixtures. Removed fixtures;
  no AP was assigned, reset, moved or upgraded during these checks.
- [x] (2026-12-22) All 34 offline tests and `npm run verify` passed. All migrations, RLS,
  portal/transaction contracts and concurrent redemption passed on isolated PostgreSQL 18.3.
- [x] (2026-12-22) Added protected durable workers, a local 15-second scheduler, CI database tests,
  updated configuration examples, ADR-0025 and the local AP acceptance runbook.
- [x] (2026-12-22) Applied migration `20261222120000` to configured Supabase using its published
  root CA with verify-full. Remote history matches local migrations; existing data preserved.
- [x] (2026-12-22) Real HTTP acceptance found and fixed phone-profile bootstrap with additive
  migration `20261222130000`; agent creation now succeeds. Added GoTrue-format regression coverage.
- [x] (2026-12-22) Owner replaced agent phone sign-in with the normal email/password flow. Removed
  phone sign-in and updated agent management, protected identity reservations, schema/RPCs and ADR-0026.
  No Phone provider change is needed. Applied `20261222140000`; actual Admin API testing exposed
  delayed app metadata, so `20261222150000` uses an exact UUID reservation and atomic membership.
  All seven migrations are applied and the actual email/password agent flow passed.
- [x] (2026-12-22) Restarted the local app with its protected 15-second worker. Verified owner reads,
  anonymous/agent denials, package creation, voucher generation/idempotency, agent-only inventory,
  pause/restore/password reset, portal draft/publish and profile updates using invented fixtures.
- [x] (2026-12-22) Browser-checked all 12 owner screens, both agent screens and the public guest
  portal. Checked primary owner/agent layouts at 390px; fixed long-email wrapping. Removed only
  this acceptance test's temporary accounts/data. No payment or AP action was requested.
- [x] (2026-12-22) Diagnosed the first real sticker attempt: Omada returned a completed per-key
  failure `-1501` with no serial/MAC. Fixed the client to report failure codes before checking
  serial identity, added key-only receipt regressions, and removed duplicate AP error copy.
- [x] (Retired by ADR-0027) Investigated controller Cloud Access/Device Management and the old sticker
  through localhost. The first controller-status read was temporarily blocked by automatic approval review's usage limit.
  The owner signed in; the next approved read confirmed Cloud Access Connected and that the saved
  key exactly matches the sticker QR. The serial matches the photo. Device Management was disabled;
  the owner enabled it, and its saved host now matches the Mac's current LAN address. The Mac DHCP
  address had changed; local inform/portal configuration was updated and the app restarted. A real
  localhost retry now returns `-7124`, whose installed TP-Link error dictionary says the controller
  failed to receive a response from Omada Cloud Server. Investigating outbound cloud connectivity.
- [x] (2026-12-23) Confirmed outbound cloud DNS/timeouts in the controller container. DNS through
  the Mac's router resolves in a disposable probe; direct public DNS resolvers time out. Prepared
  a controller-only ignored Compose DNS override and made `npm run omada:up` preserve it.
- [x] (2026-12-23) Recreated only the controller with router DNS, preserving its image, data and log
  volumes. Container is healthy. Cloud token lookup still times out; completed per-key receipts
  report `-7124` or `-1501`, without serial/MAC. This is not confirmed AP adoption.
- [x] (2026-12-23) Fixed async import retry handling: retain receipts until confirmed terminal failure,
  treat the installed controller's import-busy response as waiting, and report safe error codes.
  A controlled signed-in localhost retry returned 202, retained its receipt, and initially waited.
  Its completed per-device receipt again returned `-1501` without serial/MAC. No AP was reset or moved.
  `npm run verify` passed, including all 42 offline tests and the production build.
- [x] (Retired by ADR-0027) Device Key cloud-token lookup remains unreliable; the runtime no longer uses it. Saved
  sticker credentials match the photo/QR, Cloud Access is Connected, Device Management advertises
  the current LAN host, and the container is healthy with router DNS. These prerequisites have not
  produced a successful cloud lookup; do not label the AP connected or configure an unverified AP.
- [x] (2026-12-23) Researched the owner's alternative: one shared HashiNet controller and owner-set
  AP Controller Inform URL, with sticker serial/MAC registration. Confirmed TP-Link documents direct
  Inform discovery separately from Device Key ZTP. Read-only local API checks authenticate, see the
  pilot Pending, and reach AP info/adopt-result endpoints. The pilot has no reported serial and its
  adopt-result is `-39005`; this is not adoption. No device mutation was performed for this research.
- [x] (2026-12-23) Prototyped and implemented direct Inform onboarding,
  replacing the Device Key journey across registration, schema, worker, owner UI and documentation.
  Authenticate adoption using supported AP credentials where required; serial/MAC alone is not
  ownership proof. Confirm account-site assignment, successful adoption result and device identity
  before reusing the existing SSID/portal and guest authorization workflows.
- [x] (2026-12-23) Applied migration `20261223200000`, preserving encrypted old setup data in a
  private archive and removing its live columns. All eight migrations and RLS/upgrade tests pass
  in isolated PostgreSQL; `npm run verify` passes with 50 offline tests and the production build.
- [x] (2026-12-23) Checked the local prototype and live owner page at 1440px/390px, light/dark,
  without overflow. Real localhost acceptance passed serial-only creation, generated Inform URL,
  anonymous denial, invalid MAC/partial-login validation, confirmation, identification-needed state,
  later MAC update and encrypted credential storage. Removed the invented AP fixture; no adoption
  command was sent. The real AP was still unadopted at that check.
- [x] (2026-12-24) The owner completed direct Inform adoption. Read-only audit confirms controller
  Connected/detail 14, matching serial/account-site identity, adopted storage state, guest SSID
  broadcast/guest mode, assigned AP WLAN, enabled external portal and restricted pre-auth policy.
  Temporary AP admin credentials are cleared. Two packages are active and the portal is published.
- [x] (2026-12-24) Replaced stale local portal/Inform overrides with automatic machine-LAN
  detection. Enabled and read back the controller Device Management host, generated Inform URL and
  external portal on the current interface. The AP remains Connected with no provisioning error.
- [x] (2026-12-24) Recreated only the controller with HTTP guest portal 8088 network-published;
  persistent volumes/certificate/adoption are retained and HTTPS administration 8043 remains
  loopback-only. The container is healthy and its HTTP listener responds over the LAN. Full
  firmware-generated captive redirect remains a real WiFi-client test below.
- [x] (2026-12-24) Added the shared site-origin resolver, removed the competing portal-origin
  override, added confirmed `portal_applied_url` tracking and protected worker reconciliation.
  Local DHCP changes refresh Next's explicit dev origins. Public origins use the configured site
  or Vercel's production/preview domain, preserving the account's existing `/wifi/<portal-id>` path.
- [x] (2026-12-24) All nine migrations and isolated database/RLS/upgrade tests passed. Applied
  `20261224120000` to hosted Supabase with verify-full, using router-resolved address only after
  system DNS temporarily failed. `npm run verify` passed with 60 offline tests and production build.
- [x] (2026-12-24) Actual readback confirms controller Device Management/Inform/portal host and
  pre-auth allowlist match the resolved machine address; free authentication stays disabled. The
  owner editor shows the same guest URL; guest HTML and JavaScript both return 200 over the LAN.
  No payment collection or guest authorization was initiated by these checks.
- [ ] Finish hardware acceptance for no access before authorization, second-device code rejection,
  explicit internet-connectivity confirmation, package limits and timed expiry. The earlier audit
  preceded the owner's successful voucher test recorded below.
- [x] (2026-12-24, guest bug fix) Mode buttons switch state, but missing/rejected Omada context
  hides both forms. The owner reproduced this from automatic WiFi sign-in; the controller sees an
  active associated guest. Resolve incomplete context using exact redirect MAC or request-IP hint
  matched to a current controller client on this account's adopted AP/SSID. Never select an
  arbitrary client. Return a scoped encrypted context ticket, keeping recovered device identifiers
  out of public page props. Keep both forms visible with an actionable connection state; redemption
  and payment still require a valid connection, voucher/webhook proof and controller confirmation.
  Replace HTTP-unavailable `crypto.randomUUID` with browser `getRandomValues` and tolerate blocked
  captive-browser session storage. Verify buttons, missing context, local HTTP and storage errors
  without initiating live payments or consuming an owner's voucher.
- [x] (2026-12-24) Implemented controller-confirmed context recovery, encrypted portal-scoped
  tickets and both visible forms with a refresh action. LAN HTTP browser checks confirm both tabs
  display the inputs, `getRandomValues` is available while `randomUUID` is absent, and no browser
  exceptions occur. Unidentified preview devices cannot submit. Offline regression tests cover
  exact/foreign/ambiguous matches, ticket scope/expiry and blocked storage. The controller had no
  active guest during the final read; real-phone submission and internet access remain pending.
- [x] (2026-12-24) `npm run verify` passes with 71 tests and the production build. Actual browser
  storage-denial checks pass: voucher input survives tab changes, unidentified submission makes
  no POST, and no browser exceptions occur. Both public handlers reject invalid tickets with 400
  and an actionable refresh message. No voucher redemption or payment collection was initiated.
- [x] (2026-12-26, guest lookup diagnosis) Live read-only Omada checks found one active guest on the
  connected, portal-configured AP. Client reads completed in roughly 0.2–1 second. Full redirect
  and exact LAN-IP matching succeeded locally, but a valid partial redirect was rejected. The
  controller's external portal and saved AP target matched the local LAN origin; over a 25-second
  read-only sample the saved target changed from deployed to local during a sync job. Eleven sync
  jobs were created in the preceding 12 hours, most in the latest 30 minutes. This is evidence of
  competing local and deployed portal reconciliation, not proof that each failed phone reached Omada.
- [x] (2026-12-26) Partial/old redirect recovery, unique multi-AP matching, malformed identity
  rejection and faster terminal guidance pass `npm run verify` (97 offline tests and a production
  build). A read-only live check changed partial-redirect acceptance for the initial active guest
  from 0/1 to 1/1; a later check saw two active controller guest clients, both accepted by the
  revised matcher without exposing their identifiers. The local launcher
  now honors `HASHINET_DEV_NETWORK_JOBS=0` in ignored `.env.local`; after disabling its worker,
  the deployed scheduler restored the public target, still present four minutes later. No voucher,
  payment or guest authorization was initiated by diagnosis.
- [ ] (2026-12-26) Deploy and physically confirm a previously failing phone. Record only the
  presence/absence of Omada redirect field names and whether that phone appears as an active guest
  on the configured AP/SSID. The owner reported automatic redirect to the deployed page but could
  not yet confirm its Omada client record; partial fields remain a demonstrated software defect,
  not the proven cause of each failed device.
- [x] (2026-12-24) The owner confirmed the captive-portal fix worked on the phone and reported a
  successful voucher test. Accept the reported voucher-redemption journey; second-device reuse,
  timed expiry and the mobile-money/webhook journey remain separate checks.
- [x] (2026-12-24) Extend Connected devices with controller RSSI in dBm, current observed
  online/offline status, activation time and last-seen information. Preserve successful access
  authorization independently of physical presence; stale observations must not claim online.
  Refresh the existing list automatically and make manual refresh reflect completed observations.
  Include each controller-confirmed used voucher's snapshotted price once in overview income
  and daily totals; unused inventory and pending activations are not income. Keep test payments
  excluded, account/owner scope enforced and existing records intact. Test additive schema,
  observation transitions, date boundaries and mixed payment/voucher totals before applying it.
- [x] (2026-12-24, priority bug implementation) The owner reports a voucher session shown as expired still has
  internet. Validate External Portal timeout units/meaning against TP-Link's specification and
  live controller authorization timing. Correct the grant duration without extending the stored
  absolute deadline, and implement scoped, retryable expiry enforcement if needed. Reconcile
  existing expired grants without resetting APs, reusing codes or interrupting newer valid access
  for the same device. Verify controller readback and request real guest confirmation of cutoff.
- [x] (2026-12-24) Add an owner-only Unauthenticate action using the same persisted revocation
  workflow. Add Device binding navigation and a prototype/form for MAC, IP, package and AP. Saving
  details must not grant access; an explicit owner activation creates a separate manual entitlement,
  verifies the live client on the account AP and applies the package's fixed deadline and limits.
  Bindings must not manufacture voucher income or successful payment proof. Keep agents excluded.
- [x] (2026-12-24, expiry diagnosis) The installed 6.3 external-portal handler computes its end
  as current time plus the supplied time. HashiNet incorrectly sent an epoch timestamp. Changed
  authorization to remaining milliseconds, recalculated after login; retry/login-expiry tests pass.
  Automatic approval review subsequently failed due to its usage limit, blocking further live
  controller/hosted migration checks. This was a review failure, not a finding of unsafe scope.
- [x] (2026-12-24) All 79 offline tests, production build and all 12 migrations/database contracts
  pass, including forged binding proof, same-account agent denial, per-device lease exclusivity,
  newer-package protection and preserved used-voucher history. Applied `20261224160000` and
  `20261224170000` to Supabase with verify-full, preserving existing data. Approval review became
  available again; the earlier usage-limit block is resolved.
- [x] (2026-12-24) The protected local worker returned 200 and revoked the existing expired grant.
  Database confirmation/error state and a separate Omada readback agree that its authorization is
  gone. No new package or payment was created. Real owner overview readback shows positive voucher
  income and the correct voucher/mobile-money sum. The binding prototype passed 1440px/390px
  browser layout checks. Localhost is running with the 15-second protected worker.
- [x] (2026-12-24) Final verification still passes after the lease-window and idempotent-cutoff
  guards. Live anonymous POSTs cannot save/activate bindings or unauthenticate devices (403).
- [ ] (2026-12-24, reopened) The owner reports continued internet access after expiry. Restore the
  AP's controller connection and repeat physical cutoff acceptance. Owner binding activation/manual
  button acceptance on hardware also remains distinct from the passing database/controller contracts.
- [ ] (2026-12-24, reopened cutoff bug) The owner reports the previously expired device still has
  internet. Its controller authorization record is invalid, but client detail reports inactive
  without an AP/SSID/IP. That offline record cannot prove AP traffic enforcement. Recheck client
  list/detail shape, AP connection/configuration, authentication-free/pre-auth policies and any
  alternate traffic path. Correct proof/retry handling and resolve the live mismatch; never report
  physical cutoff from an inactive historical client alone. Keep real identifiers out of this plan.
- [x] (2026-12-24) Corrected false cutoff proof and added a separate live-confirmation field while
  preserving historical receipts. Worker/owner retries now require connected-AP and live matching
  client proof. Later authorized observations reopen work unless a newer entitlement explains them.
  All 80 offline tests, production build and 13 isolated migration/database contracts pass. Applied
  `20261224180000` to hosted Supabase with verify-full and preserved existing data/history.
- [x] (2026-12-24, readiness review) Documented Vercel's `apps/web` root, production site origin,
  Auth domain settings, persistent controller and protected scheduler requirements. Domain resolution
  is implemented; public deployment and the real-device expiry failure remain separate open gates.
- [ ] Complete provider-delivered test-mode payment/webhook-to-access acceptance, including failure,
  duplicate delivery and recovery. Two provider-linked test attempts remain Pending beyond ten
  minutes with no authorization grants. Reconcile them using matching test-mode provider evidence;
  do not delete or invent payment outcomes. The configured merchant key is currently live.
- [ ] Public deployment, persistent controller routing, production scheduler and real NuruPay
  webhook delivery after deployment. The owner explicitly kept this milestone on localhost.

## Surprises & Discoveries

- Controller scenarios are a string list on the installed controller, not object records.
- Pending AP discovery appears in every site's device list and omits serial numbers. It cannot
  establish ownership. Direct adoption must authenticate the AP and confirm a non-pending site device;
  never configure an unrelated discovered AP.
- The installed controller exposes `GET /sites/{siteId}/url`. It returns the actual account-site
  `omada://` Inform URL, including its routing parameters. Preserve it verbatim and restrict its
  response to the owner; do not build a lookalike URL.
- Omada External Portal requires a Hotspot Operator session, separate from the Open API token.
- A reachable captive page can still lack accepted connection metadata. Its tab buttons hydrated
  and switched correctly, but the old context gate hid both forms. LAN HTTP also lacks browser
  `crypto.randomUUID`; `getRandomValues` is available. Connection discovery hints are not proof
  of entitlement, so resolving them never bypasses voucher/payment/controller authorization.
  Generated site-scoped operator login was verified against the actual controller.
- The Supabase pooler certificate uses Supabase's private root, which is absent from the system CA
  store. Trust its official downloaded CA explicitly; do not disable validation.
- The AP pilot runs official 5.1.38 Build 20261203 on EAP110-Outdoor EU V3.20. On 24 December its
  direct adoption, reported serial/account-site and guest policy were confirmed. Guest internet and
  expiry remain separate acceptance gates.

## Decision Log

- Keep one shared HashiNet merchant key. Verified successful webhook proof remains mandatory for
  online payment entitlements. Voucher redemption is a separate entitlement, without a phone or
  payment request (ADR-0023/0024).
- Generate six numeric digits, preserve leading zeros, deliver only to authorized staff. Keep an
  account-keyed digest for lookup and encrypted code for staff inventory/printing. Search codes in
  POST bodies. Row locks and secret session proof bind redemption permanently to one device.
- Fix the expiry on the first controller attempt and retain it across ambiguous retries. Controller
  confirmation consumes the code and reports online. This timing clarification is in ADR-0025.
- One account owns one controller site; each AP has a managed WLAN. Persist encrypted site/operator
  credentials before vendor mutations. No automatic reset, move, forget or takeover is supported.
- Keep the owner console on localhost and expose the guest portal through the Mac's LAN address.
  Public Vercel deployment needs a separate reachable persistent controller and scheduler.
- (2026-12-23) The owner reaffirmed the shared-controller model: owners paste HashiNet's controller
  address into their AP's Controller Inform URL setting. They do not connect their own controllers.
  Investigate direct adoption to avoid the failing Device Key cloud lookup. The current Vercel
  configuration deploys only the Next.js app and does not bootstrap a controller or enable its
  Cloud Access/Device Management settings. Public controller setup remains platform work.

## Outcomes & Retrospective

Approved screens now have account-scoped backend workflows. Offline and real-controller profile/
operator checks passed. Hosted migrations and local owner/agent browser/HTTP acceptance passed;
physical direct adoption and guest policy readback now pass. Local guest page/assets and the
controller HTTP portal listener are LAN-reachable with automatic address reconciliation. The owner
confirmed real voucher use, then reported continued access after expiry. The earlier cutoff result
used offline history and was not live proof. Its replacement preserves that receipt and requires a
connected AP/live matching client; physical expiry, binding/manual-action hardware acceptance and
public deployment remain open gates.

## Context And Orientation

`apps/web/app/api/account` contains owner/member workflows; `/api/public/vouchers` handles guest
redemption and `/api/public/checkout` handles mobile money. `/api/webhooks/nurupay` persists signed
payment proof. `lib/network/authorize-guest.ts` is the shared entitlement-to-controller path.
`lib/network/operations.ts` resumes durable AP jobs and `omada-api.ts` implements supported controller
management. `lib/credentials.ts` seals sensitive retained values. SQL is in `supabase/migrations`;
the direct-Inform transition is `20261223200000`, following the seven applied migrations. Never
rewrite applied migrations.

## Plan Of Work

Finish hosted schema application and local owner/agent browser checks, then hand the physical AP
step to the owner. Use the local AP runbook for the Inform/adoption/guest journey. Resolve genuine
vendor incompatibilities from controller responses and official documentation, without claiming
unverified adoption. Keep deployment and live financial transactions outside this local milestone.

For the direct Inform alternative, use a persistent shared Software Controller with a stable
device-reachable hostname. Vercel hosts the app/API/webhook; Supabase hosts account data/auth.
Provision the controller's public device routing and trusted API access separately. Configure its
advertised Device Management host centrally, rather than requiring every customer to administer
Omada. Register serial/optional MAC, show the actual controller-generated account Inform URL, and instruct the owner
to set it on the standalone AP. Poll for that exact device and use the documented `start-adopt` and
`adopt-result` APIs with supported device credentials. Handle changed credentials explicitly; never
adopt a globally visible Pending AP merely because someone typed its MAC. Retain a verified
adoption/account binding and reject already-managed devices. Verify whether this EAP110 firmware
reports its serial after direct adoption and the account-site binding during hardware acceptance. The site URL API is verified; do not invent a site URL or treat a typed serial as controller-confirmed identity.

Implementation milestone: register an optional canonical sticker MAC separately from a controller-confirmed
MAC; save only encrypted AP login credentials after the owner confirms the Inform setting. Require
that explicit confirmation before any adoption command. Persist the attempt before sending it,
poll adoption results and the account site's inventory, reject serial conflicts or devices already
managed elsewhere, and resume ambiguous attempts without sending duplicate commands. If the
controller omits its serial, label the serial as owner-provided and bind by authenticated adoption
plus confirmed MAC/site; never claim the controller verified a value it did not report. Archive
superseded encrypted keys and import references privately before removing their live columns, and
preserve existing AP/account/payment data. Existing incomplete registrations use the new setup step;
a MAC can be added when the controller omits the serial during discovery. Use the approved existing screen layout and the owner's approved journey for
the prototype; implementation is explicitly authorized by the owner. Validate migrations/RLS,
offline controller state transitions, desktop/mobile UI and the running local owner workflow.

References: [TP-Link discovery and Inform URL guide](https://support.omadanetworks.com/us/document/13223/),
[controller guide](https://support.omadanetworks.com/en/document/111217/), and
[Open API access and version guidance](https://support.omadanetworks.com/en/document/139218/).

## Concrete Steps

```bash
npm run verify
TEST_DATABASE_URL=postgresql://...@127.0.0.1:55439/hashinet_test npm run test:database
npm run db:deploy
npm run dev
```

Use `.env.local` privately; do not print keys, database URLs, voucher codes or device identifiers.

## Validation And Acceptance

- Owner/agent server checks and RLS enforce scope. Agents cannot read owner analytics, networking,
  another issuer's codes, controller credentials or payment records.
- Voucher generation is idempotent; two devices racing one code yield one entitlement. Used/expired
  codes never become unused. Only controller confirmation marks access online.
- Payment status alone cannot authorize; the persisted successful webhook must match the purchase.
- Portal drafts preserve published snapshots. Transaction filters/export remain account-scoped.
- AP registration does not report adoption. Verify serial/MAC and non-pending site membership before
  provisioning. Read back portal/access policy and WLAN assignment. Firmware is version-confirmed.
- Hardware tests verify no access before authorization, actual access after confirmation and expiry
  enforcement. Do not infer these outcomes from a mock, a payment row or profile readback alone.

## Idempotence And Recovery

Additive schema application preserves history/data. Batch IDs, locked redemption, controller receipts,
account leases and fixed deadlines make retries safe. Keep reserved vouchers bound during ambiguity.
Preserve the encryption key and controller volumes/backups. Failed jobs expose sanitized messages.

## Artifacts And Notes

- [ADR-0025](../../engineering-decisions/0025-controller-operations-and-entitlements.md).
- [ADR-0029](../../engineering-decisions/0029-controller-verified-guest-connection.md).
- [ADR-0030](../../engineering-decisions/0030-device-presence-and-voucher-income.md).
- [ADR-0031](../../engineering-decisions/0031-package-expiry-and-owner-bindings.md).
- [Local AP acceptance](../../runbooks/local-ap-acceptance.md).
- [Owner reference review](../../design-docs/owner-workspace-reference.md).
- [Network design](../../design-docs/network-architecture.md).

## Interfaces And Dependencies

Supabase Auth/RLS owns account scope and persistence. Next.js owns server orchestration. Omada owns
AP state and guest enforcement. NuruPay supplies signed online-payment outcomes. The EAP110 and guest
must reach the local LAN services for acceptance; public networking is a separate deployment step.
