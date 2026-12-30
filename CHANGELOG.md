# Changelog

## Unreleased

- Captive portal owners can switch Voucher and Buy choices on or off independently in the editor.
  The phone preview updates immediately; publishing hides disabled choices and blocks new guest
  voucher or payment attempts for those choices. Existing guest status checks remain available.
  The additive migration was applied to hosted Supabase after disposable database tests passed;
  the columns, function permissions, migration record and published-row backfill were read back.
  The app retains a compatibility path for deployments where the schema is not yet installed.
- Connected-device usage refresh now uses an explicit session ID on a static owner-scoped endpoint.
  The legacy nested URL remains available, and the same current-session, controller and data-cap
  checks apply to both paths.
- Added a “?” help control on Transactions that explains each payment status and distinguishes
  successful collection from controller-confirmed WiFi access. Status names are now capitalized in
  the filter and list.
- Refocused owner voucher creation on package, quantity and batch face value. Generated codes now
  replace the form in the same centered workspace, with prominent Copy, Print and agent transfer
  actions. Empty and error states give a direct next step; the layout adapts to phones and dark mode.
- Compact My vouchers filters on phones: Code and Status share one row, with date controls behind
  a Dates button that indicates when values are set. Apply and Clear remain visible.
- Overview now breaks redeemed voucher income down by assigned agent for Today, Week or Month.
  Agents see only their own TZS total and a daily table above My vouchers with the same filters.
  Unused codes and unassigned owner codes do not count as agent income. The additive metric
  migration was applied to hosted Supabase after disposable database contracts passed; its index,
  functions and execution grants were read back.
- Added a dashboard Light/Dark switch in the desktop sidebar and mobile header. Light is the
  default; the browser remembers the selected mode. Voucher codes and prices are larger and bolder
  in My vouchers, with larger codes on generated tickets.
- Only owners can create vouchers. Owners can transfer batches or selected unused owner-issued
  codes to active agents and reassign them with a visible transfer history. Agents now have only
  My vouchers, where assigned codes appear and can be copied; they cannot delete transferred
  owner-issued codes. Existing agent-issued vouchers remain with their original agents. Applied
  the additive assignment migration to hosted Supabase after disposable database tests and
  verified the schema, permissions and historic agent inventory.
- My vouchers now shades unused rows green and used rows red in both themes, with Copy code beside
  each unused voucher. Calendar filters can select Created or Used date and an inclusive Tanzania
  day range; both the inventory and exact-code search apply dates before pagination.
- Overview now has an all-time count of distinct controller-confirmed guest devices, measured
  guest data usage, and revenue for Today, This week or This month. The selector applies to usage
  and revenue; Total users stays all-time. Data usage begins with the first valid controller
  sample and shows its tracking start rather than inventing earlier traffic. Revenue keeps the
  existing live-payment and used-voucher rules. The additive hosted migration was applied at the
  owner's request after disposable database contracts passed; live traffic review remains pending.
- Connected-device details now show a live Omada download-plus-upload total in MB or GB, exact
  downloaded/uploaded byte counters, the reported device name, and the package's data cap when
  one exists. An uncapped connection still shows usage. The owner can refresh the reading;
  disconnected or unavailable clients show an explicit unavailable state instead of a fabricated
  zero.
- My Vouchers now places Delete beside unused codes. Owner and agent scope is enforced in an
  atomic database function; deletion permanently voids the code while retaining the digest and
  audit record. Deleted codes are hidden by default and available under a Deleted filter. A
  concurrent redemption/deletion test confirms one outcome. Hosted schema was applied at the
  owner's request; live acceptance is pending.
- Added owner-controlled complimentary WiFi time with a duration and new-only, every-24-hours or
  returning-after-days audiences. Eligible controller-identified guests can dismiss or claim an
  offer at the top of the portal without blocking other access choices. Owners can edit its small
  heading, duration title, message and claim/dismiss button labels with a live phone preview. A
  preview claim demonstrates the connecting step. Real claims reserve a separate
  free entitlement atomically, remain pending until controller confirmation and never count as
  payment or voucher income. Hosted schema was applied at the owner's request; live acceptance is
  pending.
- Connected devices now shows ten sessions per page with numbered navigation and a short status
  list. Checkout, expired states and elapsed access deadlines are removed from every list page and filter;
  recorded history remains available for charts. An owner-only sliding detail panel shows the
  stored IP address, WiFi radio band, AP,
  package, signal, activation/expiry and cutoff information. A week/month chart counts that
  device's controller-confirmed access starts in Tanzania calendar days; it does not imply
  continuous traffic telemetry.
- Fixed guest lookup for partial or old Omada redirects and accounts with multiple APs while
  preserving unique active-client, account-site, AP and SSID matching. Failed checks now finish
  with actionable guidance sooner. When a deployed scheduler shares the controller, local dev
  jobs can be disabled with `HASHINET_DEV_NETWORK_JOBS=0` to prevent alternating the external
  portal between local and deployed addresses.
- The captive portal now reveals voucher and package actions only after the controller identifies
  the guest device. Guests can request another controller check from the same page while lookup is
  running or after it times out. The full-width retry button uses a high-contrast label in every
  portal theme; unavailable devices see connection guidance without unusable forms.
- Reworked the four captive-portal themes into distinct page compositions and expanded the owner
  editor with a private logo upload, logo/text placement, editable guest action labels, primary and
  secondary button colours, shapes and access-choice layout. The optional owner footer replaces the
  fixed HashiNet line. Draft changes still require publishing; voucher, payment and controller
  authorization rules are unchanged.
- Added four bundled captive-portal themes (New Year, Coastline, Night Market, Hearth) with a
  richer owner editor, phone preview, private drafts and published snapshots. Added automatic,
  controller-verified guest device lookup when Omada's redirect arrives before its client list.
  Existing published portals use refreshed Hearth styling without changing voucher or payment rules.


- Updated the planned Vercel site and NuruPay webhook origin to `wifi-business.vercel.app`; the VPS network scheduler now targets that domain.

- Prepared the nested Next.js app for Vercel with Node.js 26, production environment guidance,
  preview guards for Omada/live payments and a VPS scheduler for frequent durable jobs without
  Vercel cron. Bind scheduler proofs to the canonical HTTPS origin before sending credentials.
- Fixed revocation after an SSID rename: retain strict SSID checks for new access, but locate
  historical sessions by account/site/AP identity and verify live cutoff against the old or current
  WiFi name. Added an additive migration and database/controller regression coverage.

- Recovered an already-verified Omada AP that returned Pending after migration: show a reconnect
  form, require explicit owner confirmation/current AP login, record a fresh encrypted attempt and
  verify its controller result while preserving account/site/MAC and access history. Guard against
  overlapping network/guest leases. Applied both additive migrations after 83 offline tests and 16
  disposable migration/database contracts passed. Confirmed the pilot AP connected on the public
  controller and its local guest portal was configured; temporary AP credentials were cleared.
- Added owner-confirmed Remove access point with per-device errors and protection against stale
  polling or overlapping registration. Preserve session, binding, payment and voucher history;
  exclude removed APs from active lists/counts, block new activation/configuration and request
  durable guest cutoff. Keep ownership for same-account re-registration and retain read-only
  observations for unfinished cutoff. No hardware reset or controller Forget operation is issued.
  Applied the additive removal migration after all 14 migration/RLS/history contracts and a
  separate-connection removal-versus-worker race passed in the disposable database.
- Corrected cutoff verification that accepted an inactive historical client while its AP was
  disconnected. Require connected-AP/live-client proof, retain older controller receipts separately,
  audit later authorized observations and allow pending-cutoff retries. Applied the additive
  confirmation migration after all 13 migrations/database contracts, 80 offline tests and the
  production build passed. The reported physical expiry failure remains open pending AP reconnection.
- Fixed package expiry sending an epoch timestamp where Omada expects a remaining duration.
  Recompute after login and preserve the original deadline on retries. Added durable expiry and
  owner-requested Unauthenticate work, device leases, newer-entitlement protection and controller
  readback before reporting cutoff. Used vouchers remain used and historical income stays intact.
- Added Device binding navigation, a form for MAC/IP/package/AP, and explicit owner authorization
  after saving. Verify the live device before applying its package, retain immutable snapshots,
  keep activation idempotent and allow manual unauthentication. Manual bindings do not record sales
  or bypass proof for mobile-money purchases. Agents have no access to this workflow.

- Added actual Omada signal strength in dBm, activation/last-seen/check times, automatic refresh
  and Online/Offline/Unknown filters to Connected devices. Save AP observations atomically and
  hide stale signals; offline badges no longer appear green. Overview income and weekly totals
  now include each successfully activated voucher's saved price once, with a voucher/mobile-money
  breakdown. Unused/pending vouchers and test-mode payments stay excluded. Added migration and
  database coverage for presence transitions, reporting, date boundaries and account scope.

- Fixed captive-portal tabs hiding the voucher and package forms when redirect details were
  missing. Recover the device only from an exact active controller match on the account's AP/SSID,
  use scoped encrypted connection tickets, and show a refresh action when identification fails.
  Voucher secrets now work on local HTTP, blocked browser storage is handled, and changing tabs
  preserves the pending voucher state. Payment/webhook and controller-confirmation gates remain.
  The owner confirmed the fix with a successful real-device voucher test.

- Unified guest portal URLs with the site base: localhost uses the machine LAN address, while
  Vercel uses the public site/canonical deployment domain. Removed the separate portal-origin
  override. Added confirmed-URL tracking and automatic controller reconciliation, local address
  change handling, Device Management host readback and LAN access to the HTTP guest portal.

- Confirmed the pilot's direct Omada adoption, serial/account-site identity and applied guest
  SSID/portal policy after the owner's successful connection. Recorded remaining local address/
  portal-port and configuration-refresh gaps, guest/payment acceptance and production setup in the
  active plan. This audit did not change the AP or initiate payments.

- Replaced Device Key onboarding with serial/optional-MAC registration, the controller-generated
  account Inform URL, guided AP setup, encrypted AP-login adoption and explicit discovery/adoption
  states. Persist attempts before commands, resume ambiguous outcomes, verify account-site/MAC and
  any reported serial, and remove temporary AP credentials after confirmation. Added a data-preserving
  migration that privately archives old encrypted setup data and retires active cloud imports.

- Fixed AP retries dropping in-progress Omada import receipts. Keep polling the existing import;
  only an explicit owner retry can replace a confirmed failed receipt. Report safe operation names
  and numeric controller errors instead of a generic rejection. Added async-import regressions.

- Added an optional local-only controller network override to `npm run omada:up`, so a verified
  router-DNS workaround survives controller restarts without putting private addresses in git.
  Map Omada's `-7124` to a cloud Internet/DNS response error, preserving TLS validation and AP
  identity checks; its installed error dictionary defines `-1501` as cloud busy.

- Fixed false AP serial/key mismatch errors for Omada onboarding receipts that contain a failed
  Device Key and status but no serial. Preserve the actual failure code; `-1501` now points to
  checking the documented Cloud Access/Device Management prerequisites. Pending or successful
  receipts without a serial still cannot prove ownership. Added regression tests and stopped
  displaying the same provisioning failure twice on an AP card.

- Unified owner and agent sign-in on email/password at the owner's request. Agent management now
  takes name, email and password; a protected UUID reservation makes profile/membership creation
  atomic without bootstrapping an owner account. Added ADR-0026 and additive migrations after real
  GoTrue tests exposed its delayed app-metadata write; public metadata cannot select roles. No Phone provider or SMS configuration is needed.

- Implemented the approved owner, agent and guest workspace backends: package limits, six-digit
  single-use voucher batches, scoped inventory/printing, atomic redemption, transaction filtering
  and CSV export, guest/session history, profile/password management, agent pause/restore and
  password resets, and published portal business/support details. No payout workflow was added.
- Added durable Omada jobs, encrypted per-account site/operator credentials, trusted TLS,
  Device Key receipt/serial/MAC verification, staged guest SSID/portal configuration, controller
  status/client refresh and explicitly confirmed compatible firmware upgrades. Verified controller
  profile readback and Hotspot Operator login with removable test fixtures, without changing the AP.
  Pending AP discovery is global and cannot establish account ownership. Added automatic local
  retries and documented the persistent controller and scheduler needed for deployment.
- Fixed phone-only profile bootstrap to normalize Supabase Auth's digits-only phone and blank email,
  preserving agent-only membership. Added its own migration and regression contract.
- Applied the additive workspace migration to hosted Supabase with full TLS verification and
  preserved existing data/history. Added isolated PostgreSQL migration/RLS and concurrent-redemption
  tests, CI database checks and 34 offline payment/controller/credential tests. Preserved the
  successful-webhook gate for mobile-money access and controller confirmation for both entitlements.
  Verified real local owner/agent POST/PATCH workflows, all owner/agent screens and primary mobile
  layouts with invented fixtures, then removed those test records. Physical reset/sticker adoption,
  live guest access/expiry and deployment remain acceptance work.

- Hardened the NuruPay webhook endpoint for all three final collection events, signed unsupported
  events and unrelated orders. Added raw-body limits, endpoint-mode validation, bounded storage
  calls, a public route description and post-response controller authorization. Kept durable event
  deduplication and payment matching in the existing database transaction. Added 17 offline
  contract tests to `npm run verify` and a local/future-production setup runbook. Local HTTP checks
  passed without creating payments or changing database records; no deployment was made.
- Corrected the local voucher prototype: package and quantity generate six-digit access codes,
  with no customer mobile number or payment prompt. Added captive-portal voucher entry, automatic
  simulated activation for one device, permanent used status and rejected reuse after expiry.
  Recorded ADR-0024; online mobile-money checkout keeps its verified-webhook requirement.
- Reviewed all 27 BongoNet owner navigation pages as a functional reference. Added the HashiNet
  workflow mapping and a local interactive owner/agent/guest design prototype. The preview covers
  package and AP creation, vouchers, transactions, connected devices, firmware, portal editing and
  payment-to-controller state changes with invented data. Verified navigation, sample form actions,
  role navigation, expiry and phone/tablet/desktop layouts. The owner approved the revised screens and backend implementation on 22 December 2026.
- Confirmed the pilot hardware as EAP110-Outdoor EU V3.20. Installed official firmware 5.1.38
  Build 20261203 and verified it after reboot. Configured the local Omada 6.3 controller and
  confirmed the AP was adopted and Connected. Automated app provisioning and paid guest
  authorization remain pending.

- Built the owner workspace with package editing, payment transactions and CSV export, AP
  registration by Serial Number and Device Key, and a draft/publish captive-portal editor. Removed
  owner wallet and withdrawal screens, routes, and schema; transactions are payment-only. Added guest
  checkout, signed NuruPay webhook processing and durable device-access authorization. Only a
  matched successful webhook records payment proof; a device stays pending until the controller
  confirms access. Applied the owner-workspace and Omada external-portal migrations to Supabase and
  verified their migration history.
- Implemented TP-Link Omada v6 External Portal guest authorization. A verified successful webhook
  triggers the documented Hotspot Operator login and EAP client authorization call. HashiNet checks
  the guest's AP/site against a connected AP in the account, and marks the device online only after
  Omada confirms. Added persisted portal context and a throttled retry claim. Live controller use
  remains unverified because the Kiri controller is unconfigured and not publicly reachable.
- Added visible page-header actions for access points, packages and voucher agents. Their create
  forms stay available when loading existing records fails. AP and package writes use the applied
  owner-workspace schema; agent creation uses the account workflow already in place. Write routes
  identify missing database schema instead of returning only a generic save error.

- Rebuilt the target account foundation on Next.js and Supabase: owner sign-up, password/passkey
  sign-in, account creation, and owner-managed voucher-agent accounts. Applied the account schema to
  the configured Supabase project without dropping its existing data.
- Switched dependency installation and the web runtime to npm 11.12.1 and Node.js. Removed the
  retired NestJS/Prisma API, Better Auth, business/venue workspace, old web screens and API types,
  router simulator, tunnel service, Dokploy stack, and Bun lockfile.
- Set Omada AP onboarding as the current network target: owners provide Serial Number and Device Key;
  HashiNet owns the controller workflow. MAC addresses are controller-discovered metadata. Device-key
  behavior and real EAP110 adoption remain unverified, so registration does not claim configuration.
- Started a healthy persistent local Omada Software Controller in Kiri, using the pinned
  community-packaged TP-Link controller image. Initial administration is limited to localhost;
  EAP110 hardware/firmware compatibility and adoption still need validation.
- Package, payment, transaction, AP registration, captive-portal and external guest authorization
  code is implemented locally, and the Supabase migrations are applied. The Omada controller is not
  configured for remote AP onboarding and EAP110 compatibility has not been verified, so AP adoption,
  SSID provisioning and paid internet access remain pending. The agent voucher desk and full voucher
  redemption flow remain to be built.
