# Omada access-point setup

The local controller is configured Omada Software Controller 6.3.0.112. The pilot is
EAP110-Outdoor EU V3.20, running official firmware 5.1.38 Build 20261203. Trusted HTTPS/API
access, managed guest profile readback and generated Hotspot Operator login are verified.
Direct Inform adoption and the pilot's reported serial/account-site and guest policy are confirmed
as of 24 December 2026. Local guest page/assets and HTTP portal listener are LAN-reachable;
actual WiFi redirect, guest access and expiry still need acceptance.

## Owner journey and ownership

Owners register the sticker serial and optional MAC, friendly name and guest SSID. HashiNet creates
or reuses the account site and reads its actual Inform URL from Omada's supported site URL API.
The owner signs in to the standalone AP, creates its admin login if necessary, saves the displayed
URL in Controller Settings, and checks the connection in HashiNet. The app searches by exact MAC
or reported serial; when an AP omits its serial before adoption, it asks for the optional MAC.

A Pending discovery entry is not ownership. The owner confirms the Inform setting and supplies the
AP admin login for authenticated direct adoption. Credentials are encrypted, excluded from browser
reads and removed after confirmation. Persist the attempt before `start-adopt`, then poll
`adopt-result` and non-Pending account-site inventory without duplicating ambiguous commands.
Reject serial conflicts and devices managed elsewhere. If the AP omits a serial after authenticated
adoption, keep it explicitly owner-provided and bind the confirmed MAC/site. See ADR-0027.

## Guest WiFi and enforcement

Each AP has one managed WLAN and guest SSID. Start with a temporary password and disabled broadcast,
configure/read back the external portal and restricted pre-authentication host, then open the guest
SSID and confirm AP WLAN assignment. Only the controller establishes connection and portal readiness.
The currently validated automatic SSID dialect is the EAP110 family on the tested controller.

A guest redeems a six-digit single-use voucher or buys a mobile-money package. Voucher reservation
is atomic and bound to one device plus secret retry proof. Online payment requires persisted matching
signed-success webhook evidence. Both paths call the account site's Hotspot Operator external-portal
API with the fixed absolute expiry and optional package limits. Controller confirmation consumes the
voucher and establishes authorized access. Retry never extends the deadline. Fresh controller
presence is shown separately; presence alone is not an entitlement.

## Runtime and recovery

`network_operations` stores onboarding, settings, status, client and firmware jobs with account-wide
leases and delayed recovery. `npm run dev` calls the protected worker every 15 seconds. A production
scheduler must do that work after deployment. TLS verification stays enabled; local self-signed
HTTPS uses an explicitly trusted CA and certificate DNS name. Credentials remain server-only and
site/operator passwords are encrypted before controller mutations.

One resolver derives the guest portal from the site origin: localhost becomes the machine LAN
address; Vercel uses the public site/canonical deployment domain. Persist the last controller-confirmed
URL and reconcile adopted APs when it changes (ADR-0028). The owner console can remain localhost. The AP
and guest must reach the controller/portal. Copy the complete controller-provided Inform URL; do not manufacture its scheme, site binding or
parameters. The configured Device Management host must match a device-reachable LAN or public host. Firmware checks use the controller's compatible vendor feed; upgrades
need explicit version confirmation and are complete only after reconnect/version readback.

Vercel runs Next.js, not the persistent controller/device protocols. Public deployment requires
persistent controller storage, reachable TCP/UDP device ports, an HTTPS API from Vercel, the public
portal origin, webhook configuration and a worker scheduler. See
[ADR-0025](../engineering-decisions/0025-controller-operations-and-entitlements.md) and
[local AP acceptance](../runbooks/local-ap-acceptance.md).

References: [Open API](https://support.omadanetworks.com/en/document/139218/),
[External Portal API](https://support.omadanetworks.com/nordic/document/132060/),
[onboarding](https://support.omadanetworks.com/en/document/13223/),
[device ports](https://support.omadanetworks.com/en/document/13090/).
