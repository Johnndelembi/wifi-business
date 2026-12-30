# Product

## Summary

HashiNet helps an account owner sell time-bound WiFi access as vouchers. The owner connects
access points, manages voucher packages and sales, and can delegate counter sales to agents. Guests
use a captive portal and voucher; they do not need HashiNet accounts.

## People and access

| Person | Access |
| --- | --- |
| Account owner | Self-signs up with email/password; can use a passkey; manages account, access points, dashboards, payments and agents |
| Voucher agent | Owner-created email/password login; sees and sells only vouchers assigned to them |
| WiFi customer | Uses the captive portal and a voucher; has no HashiNet staff login |

Each user has one account membership: `owner` or `voucher_agent`. Supabase Auth owns credentials;
`profiles`, `accounts` and `account_memberships` hold identity display data and account scope.
MFA is not required. See [ADR-0019](docs/engineering-decisions/0019-account-owners-and-voucher-agents.md).

## Product requirements

1. An owner can sign up, sign in again and manage passkeys.
2. An owner can add an agent with a name, email and initial password, then remove
   the agent's access. Agents have no owner dashboard or access to another agent's records.
3. An owner registers an Omada EAP110 with its **Serial Number** and optional sticker **MAC**.
   HashiNet displays the actual account-site Controller Inform URL. The owner signs in to the AP,
   saves that URL, then confirms setup. The backend discovers the exact AP and requests its admin
   login when needed to authenticate adoption. A controller-confirmed binding precedes WiFi setup;
   a registration row or copied URL cannot establish connection (ADR-0027).
4. Owners create/edit packages with whole-TZS price and durations in minutes, hours or days. Each
   purchase keeps its price/duration snapshot and selling agent. Agents see only their own sales.
5. Guests use an account-branded captive portal. Customers are records, not HashiNet login accounts.
6. Online mobile-money collections use HashiNet's one server-side NuruPay merchant key. Webhooks
   are signature-verified and requests are idempotent. Only a verified `collection.succeeded`
   webhook matched to the purchase may establish proof for internet authorization; polling and
   manual confirmation cannot grant access.
7. Owners generate vouchers by package and quantity, without a customer mobile number, then may
   transfer unused owner-issued codes to active agents. Agents have only My vouchers and cannot
   generate codes. Reassignment keeps a transfer history, and historical agent-issued codes remain
   with their original agent (ADR-0039).
   Each voucher is a six-digit numeric code, redeemable once by one device in the captive portal.
   Valid unused codes connect the guest automatically without a payment request or webhook.
   Reserve a code atomically, fix its deadline on the first controller attempt, and report online
   only after confirmation. Retries cannot extend that deadline (ADR-0025).
   Used codes cannot be reused, including after expiry (ADR-0024).
8. Owners can see account usage, visitors, voucher sales and payment dashboards. Overview shows
   each agent's redeemed assigned-voucher value for Today, Week or Month. Agents see their own
   voucher income and daily rows above their assigned inventory with the same period choices.
   Overview counts all distinct guest WiFi devices ever confirmed by the controller. Daily,
   weekly and monthly filters apply to revenue and measured guest data usage; data starts at the
   first valid controller sample and does not backfill old traffic.
9. Owners inspect all account transactions with status/date/search filters and details.
10. Owners choose four visibly different captive-portal layouts: New Year, Coastline, Night Market
    or Hearth. They can upload their own logo, place it left, center or right, or hide it; align text;
    edit guest action labels; set primary and secondary button fill/text colours, shape and whether
    the access choices sit side by side or stack. Business copy, support, optional footer and package
    visibility remain editable. Voucher and Buy choices can each be hidden; guests see a clear
    message about those choices if both are off. There is no fixed HashiNet attribution below an owner footer. A phone
    preview, private draft and deliberate publish separate editing from the live guest page. The
    small validated logo is served from HashiNet's own origin; custom scripts, markup and external
    guest asset hosts are not accepted. The guest page automatically retries device identification
    from Omada's redirect and live client list before redeeming a voucher or starting payment.
11. Owners see fresh device signal in dBm, online/offline/unknown observations, activation and
    last-seen times. They can unauthenticate a device; controller cutoff is confirmed separately
    from an elapsed deadline. Connected Devices omits checkout and expired sessions while retaining history.
    Its detail view shows the controller-reported device name, live data usage in MB or GB, exact
    download/upload bytes, and the package cap when set. Overview income includes each successfully
    used voucher once.
12. Owners save a device's MAC/IP, package and AP in Device binding, then deliberately authorize
    its package without payment. Saving grants nothing; live device verification and controller
    confirmation are required. Agents cannot bind devices. Manual bindings do not count as sales.
13. Owners can remove an AP after confirming the action. Removed APs leave active lists and stop
    accepting activations. Existing guest cutoffs are requested and tracked, while voucher,
    transaction, session and binding history stays available. Removal does not factory-reset an AP.
14. Owners can turn a complimentary WiFi time offer on or off, set its duration and choose new
    devices only, all devices every 24 hours, or returning devices after a chosen number of days.
    Guests see a small, editable claim-or-dismiss offer at the top of the portal only after controller
    device identification and eligibility; voucher and package choices remain usable.
    The claim uses device identity, reserves access atomically and reports online only after
    controller confirmation. Free claims are not payments or voucher sales (ADR-0036).
15. On My Vouchers, an owner can delete any unused account voucher and an agent can delete only
    an unused voucher they historically issued themselves. An agent cannot delete an owner-issued
    transferred voucher. Deletion permanently voids the code, preserves its digest and
    audit row, and cannot affect a connecting or used voucher (ADR-0037).

## Current build status

The approved workspace has implemented owner/agent auth, account settings, package price/duration
and optional limits, six-digit voucher issuance/printing, atomic redemption, agent access controls,
transaction search/export, confirmed-session/guest history, portal draft/publish and payment
webhooks. Controller jobs create account sites and site-scoped operators, discover serial/optional
MAC registrations, authenticate direct Inform adoption, verify account-site identity, configure the
guest SSID/portal, refresh clients and manage compatible firmware.
Connected-device pagination/detail, complimentary time offers and unused-voucher deletion are
implemented, with authenticated visual review and live AP acceptance pending. The owner approved
applying the free-time and voucher-deletion schema to hosted Supabase on 26 December 2026.
Live connected-device usage is implemented locally; earlier session traffic totals are not reconstructed.
The new Overview period cards and observed daily traffic ledger are implemented. The additive
hosted schema was applied at the owner's request on 27 December 2026; live data review is pending.
Owner-issued voucher transfers and the agent-only My vouchers dashboard are implemented. The
additive assignment migration was applied to hosted Supabase on 28 December 2026; authenticated
live owner/agent review is pending.
The owner agent-income breakdown and agent daily income table are implemented. Their additive
metric migration was applied to hosted Supabase on 28 December 2026; authenticated live review
remains pending.

The local API connection, guest SSID/portal readback and Hotspot Operator login were verified on
Omada 6.3.0.112 using temporary fixtures without changing the AP. The pilot EAP110-Outdoor EU V3.20
already runs official firmware 5.1.38 Build 20261203. Its direct adoption, serial/account-site and
guest SSID/portal policy were confirmed on 24 December 2026. Portal links now follow the site base:
localhost uses the machine LAN address; Vercel uses the public site domain. LAN guest page/assets,
controller host and portal allowlist readback pass. The owner confirmed a real voucher test.
Fixed the External Portal duration bug. The owner subsequently reported continued access after
expiry while the AP was disconnected; invalid historical controller records cannot prove cutoff.
Live cutoff verification and AP reconnection remain open. Payment access and
new owner binding/manual-action acceptance remain hardware checks. Production
deployment remains pending. Follow the [acceptance runbook](docs/runbooks/local-ap-acceptance.md).

## Product rules

- Supabase RLS and server routes enforce access; UI navigation does not grant permission.
- The owner controls one account. Agents cannot invite users, edit account settings or read other
  agents' sales.
- Do not name payment providers in guest-facing copy; call it mobile money.
- Store time in UTC and calculate business days in `Africa/Dar_es_Salaam`.
- Keep real personal data and credentials out of the repository and logs.
