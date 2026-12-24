# Owner workspace reference review

Status: BongoNet owner navigation reviewed and the revised HashiNet prototype approved by the owner
on 22 December 2026. Backend implementation is authorized. The observations describe visible
screens and controls. Their backend behavior
has not been verified.

The owner requested BongoNet as a functional reference for HashiNet. The authenticated review
visited all 27 destinations in its owner navigation. No forms were submitted. This document
contains page structure and workflow observations with no copied customer records, credentials,
balances, voucher codes, or device identifiers.

## Observed pages

| Reference page | Visible workflow | HashiNet treatment |
| --- | --- | --- |
| Dashboard | Business summary, connected devices, active sessions, links to packages and APs | Overview with sales, payments, controller-confirmed connectivity, and setup tasks |
| Voucher Packages | Name, price, minutes/hours/days, optional data and speed limit, active toggle | Package create/edit/pause with canonical minutes, whole TZS, explicit limits |
| Free time | Duration and guest eligibility rules | Requires a separate product decision because ADR-0023 requires paid webhook proof |
| Create Vouchers | Package selection, quantity, generation, result area | Owner/agent six-digit code generation with package snapshots; no customer mobile number or payment request |
| My Vouchers | Status/search/print filters, batch, package, usage, print/PDF actions | Separate voucher inventory and sales with agent attribution and usable print output |
| Voucher agents | Name, login phone, initial password, enable and password controls | Owner creates email/password agents scoped to their own voucher sales |
| Voucher QR | Counter display, next voucher, full screen | Future staff delivery surface for the single-use credentials defined in ADR-0024 |
| WiFi Vending Machine | Machine name, location, assigned AP, registration code | Later device-provider journey |
| Income Reports | Date range, per-AP income, voucher use and revenue | Account-scoped sales and payment summaries with CSV and date filters |
| Wateja WiFi | Guest payments, package, AP, expiry, data use, status filters | Guest access history with separate paid, pending-controller, online and expired states |
| Mobile Income | Phone, AP, package, amount, payment status | Transactions with verified provider event state, reference, fee and account scope |
| Payment QR | Copy and print a payment link | Public account portal QR after the portal URL is deployed |
| Regular guests | Visit count, phone, vouchers, spend and last seen | Privacy-conscious repeat visitor summary from confirmed sessions |
| Withdraw | Mobile-money destination and payout request/history | Removed from HashiNet at the owner's earlier request |
| My Access Point | Provider choice, serial/key/password, name, location, SSID, rename/reboot/transfer/remove controls | Omada-first setup with serial/key, friendly name, guest SSID and controller-confirmed progress |
| Ruijie AP | Provider/model-specific stock and platform firmware downloads, linking instructions | Omada firmware center using official compatible releases and controller upgrades |
| Load balance MIKROTIK | MikroTik-dependent WAN feature and connection guidance | Later MikroTik provider journey |
| PPPoE MIKROTIK | Subscriber-management page | Separate later product scope |
| Connected | Current devices and unauthentication actions | Live controller sessions, remaining entitlement and confirmed disconnection actions |
| Device Binding | Find or manually enter a guest device | Bind paid entitlement to validated Omada client context and enforce package device limit |
| Portal Branding | Business name/logo, colors, media, guest preview | Structured editor, upload validation, draft/publish, mobile preview |
| Guest Help | Guest support number and save action | Optional support mobile number in the published guest portal |
| Free WiFi | Free-access offering page | Requires the same payment-proof policy decision as Free time |
| Referral guests | Owner referrals, activation and bonuses | Later commercial feature |
| Platform Fee | Platform pricing/status page | Later commercial feature |
| Licence contribution | Contribution payment prompt | Requires HashiNet's own confirmed commercial/legal requirements |
| Account | Owner/business profile and password change | Supabase owner profile, password and passkeys without MFA |

Source: [BongoNet owner dashboard](https://www.bongonet.co/owner/dashboard.php).

## Proposed HashiNet structure

Use the existing HashiNet Hearth colors and locally hosted Figtree. Group the owner navigation
into sales, guests, and network. Keep one page title and one primary create action per page.
Use labeled forms, readable tables, explicit empty/error states, and a responsive navigation drawer.
Owners see the complete account. Voucher agents see the voucher desk and their own sales.

The local prototype at `prototypes/owner-workspace-reference/index.html` covers overview, packages,
voucher creation/inventory, transactions, connected devices, regular guests, agents, access points,
firmware, captive portal, guest voucher redemption and the separate mobile-money purchase journey.
Voucher creation uses package and quantity only, generates six-digit codes and supports copying
and printing. The portal accepts a code, simulates automatic controller confirmation and rejects
reused codes, including after expiry. All prototype data is invented. Prototype
controller and payment transitions are clearly marked simulations.

## Network journey

1. An owner registers the printed serial/key and names the guest SSID inside HashiNet.
2. The backend uses a platform Omada API credential to create or recover the account's unique site.
3. The backend submits Device Key onboarding and records the controller operation. Existing
   standalone devices may require a supported credential-assisted adoption step.
4. The controller discovers the device and confirms its serial, model, firmware, site and status.
   The app shows Registered, Connecting, Connected or Needs attention based on confirmed state.
5. HashiNet attaches the external portal and guest access policy to the SSID, allows the portal host
   before authentication, then confirms configuration before reporting the WiFi ready.
6. Guests either redeem a single-use voucher or buy through mobile money. Voucher redemption
   atomically reserves the code for one device (ADR-0024). Online purchases require a successful
   signed webhook (ADR-0023). Both paths automatically request controller authorization with the
   package duration; only controller confirmation reports online. The first grant attempt fixes the absolute expiry;
   ambiguous retries reuse that reservation/expiry and cannot extend the package (ADR-0025). Used codes remain consumed.
7. Firmware actions show the exact hardware/region, installed version and compatible official
   release. An upgrade needs an explicit action and confirmation after the device reboots.

The pilot EAP110-Outdoor EU V3.20 is running official firmware 5.1.38 Build 20261203. Omada
6.3.0.112 confirmed manual local adoption. The approved production app now implements device-key
receipts and serial/MAC validation, account-site mapping, staged guest SSID/portal configuration,
firmware jobs, vouchers and payment-authorized access. Controller profile/operator verification and
offline/isolated database tests passed. Physical reset/sticker onboarding, actual guest access and
enforced expiry still need acceptance; a pending discovery entry is not Connected.

## Deployment boundary

Vercel runs the Next.js owner dashboard, guest portal, authenticated APIs and payment webhook.
Supabase owns identity, account data and durable jobs. Omada needs a reachable service with
persistent controller storage and the device management TCP/UDP ports. The production plan must
provide that service and an HTTPS API path from Vercel. Each owner still manages APs through HashiNet.
Firmware downloads can be selected and initiated through HashiNet while Omada performs the
compatible device update.

Sources: [Omada discovery and Device Key onboarding](https://support.omadanetworks.com/en/document/13223/),
[Omada Open API](https://support.omadanetworks.com/en/document/139218/),
[Omada portal configuration](https://support.omadanetworks.com/en/document/111643/),
[Omada device ports](https://support.omadanetworks.com/en/document/13090/),
[Vercel runtime and network boundaries](https://vercel.com/i/railway-alternatives-backend-api).

## Acceptance

The owner approved the local prototype and backend implementation on 22 December 2026, following
[the prototype workflow](../../prototypes/README.md). Complete the controller-backed AP-to-guest
journey against hardware before deployment. Keep payment confirmation, voucher creation,
controller authorization and live connectivity as separate persisted facts.
