# Direct Inform discovery and authenticated AP adoption

Status: accepted, 23 December 2026. Replaces ADR-0022 and the Device Key bootstrap in ADR-0021/0025.

## Decision

HashiNet operates one shared persistent Omada Software Controller, with an account-scoped site.
Owners register a sticker serial number and an optional MAC, a device name and guest SSID.
Registration starts discovery work but is not device ownership or a successful connection.

Read the actual account-site Inform URL from the supported `GET /sites/{siteId}/url` API. Verify
its advertised host against platform configuration and deliver it only to that account's owner
with private/no-store caching. Preserve the controller-supplied URL, including its scheme and
parameters; do not invent an `omadacId` or substitute a website URL. Owners sign in to their AP,
create its admin login if necessary, and paste the complete URL into its Controller Inform setting.
No customer-operated controller or platform controller credentials are required.

Discovery searches for the exact registered MAC when supplied, otherwise the reported serial.
Some devices, including the observed Pending EAP110, omit serials before adoption. Show that state
and allow the owner to add the optional MAC; never choose an arbitrary Pending AP. Reject serial
conflicts, ambiguous discovery and devices managed elsewhere.

Before sending an adoption command, require the owner to confirm the Inform setting and provide
the AP management login through HashiNet when authentication is needed. Encrypt it server-side;
never grant browser SELECT of either credential. A typed MAC/serial or an owner checkbox cannot
prove device ownership. Use `POST /devices/{deviceMac}/start-adopt` with those credentials, then
poll `GET /devices/{deviceMac}/adopt-result` and the account site's device inventory. Do not guess
factory passwords or silently reset, move, forget or take over an AP.

Persist an attempt timestamp and candidate MAC before the command. Ambiguous timeouts resume
observation without another command. Only a fresh owner retry may restart a confirmed failed
attempt when the AP is not already adopting. Active jobs retain their credentials and attempt.
Successful authentication plus a successful adoption result and matching non-Pending account-site
MAC establish the binding. If the controller reports a serial, it must match. If it omits one,
keep the serial explicitly owner-provided and leave its controller-verification timestamp null.
Delete temporary encrypted AP login credentials after the binding is confirmed. Existing generated
site Device Account credentials continue to protect managed APs.

Reuse the existing staged SSID/external-portal policy, readback and guest authorization workflows.
Verified successful payment webhooks remain mandatory for mobile-money access; voucher redemption
still requires its independent one-use entitlement. Neither path reports online before controller
confirmation. Firmware installation continues to need explicit version confirmation.

## Deployment and data

The Vercel configuration deploys Next.js, not a controller. Production needs a persistent controller,
storage/backups, public device routing, trusted HTTPS API access, the public portal origin and a
worker scheduler. Configure the controller's advertised Device Management host centrally. The
direct-adoption code does not call Device Key cloud lookup or assume Cloud Access will turn on at
deployment. Local tests do not establish production reachability.

An additive migration preserves prior encrypted Device Keys/import references in a private archive,
then removes their live columns. Preserve AP IDs, accounts and payment history; do not rewrite
applied migrations. Cancel superseded active imports so they cannot become implicit direct
adoptions. Existing unconfirmed registrations need the new setup steps. No legacy runtime path,
fallback to cloud-key imports or public credential read is retained.

## References

- [TP-Link discovery, Inform and Device Key guide](https://support.omadanetworks.com/us/document/13223/).
- [Controller guide](https://support.omadanetworks.com/en/document/111217/).
- [Open API access and version guidance](https://support.omadanetworks.com/en/document/139218/).

The installed 6.3 controller's site-URL and adoption-result reads were checked directly. Pilot
adoption, reported serial/account-site and guest policy were confirmed on 24 December 2026.
Guest reachability, actual internet access and expiry remain live acceptance gates.
