# Durable controller operations and guest entitlements

Status: accepted, 22 December 2026. Extends ADR-0021 through ADR-0024.

## Decision

HashiNet manages one controller site per account through Omada Open API Client Credentials.
Platform API credentials stay server-side. Persist the site mapping and encrypted device and
site-scoped Hotspot Operator credentials before controller mutations so retries reuse the same
identity. Keep TLS certificate and hostname validation enabled, including with the local controller's
explicit private CA. Owners never receive platform or Hotspot Operator secrets.

AP bootstrap is updated by [ADR-0027](0027-direct-inform-ap-onboarding.md): serial/optional MAC,
controller-generated Inform URL and authenticated direct adoption replace Device Key imports.
Persist attempts before vendor commands and verify the adoption result plus account-site inventory.
Pending discovery entries cannot prove ownership. Do not automatically move, forget, reset or take
an AP managed elsewhere. Only confirmed controller state can establish connection.

Give each AP one managed WLAN group. Configure its SSID with a temporary password until the external
portal and pre-authentication allowlist are written and read back. Then enable open guest WiFi and
assign that WLAN group to the AP, confirming the assignment. A database registration or successful
HTTP request alone cannot establish portal readiness. Firmware uses the controller's compatible
release feed and needs explicit version confirmation; confirm the installed version after reconnect.

Persist controller work in `network_operations`, with an account-wide lease, bounded attempts per
worker request, delayed retries and recoverable leases. Start work after the HTTP response; a
protected scheduler resumes it. The local development command runs this scheduler. Vercel deployment
needs a reachable persistent controller and a production scheduler; it cannot host the controller.

Voucher codes are six-digit credentials, encrypted for authorized staff delivery and indexed by an
account-keyed digest. Generation uses package snapshots and an idempotent batch ID. A transactional
row lock reserves each voucher for one device and secret session proof. Staff and agents see only
authorized inventory. Code searches use POST bodies to keep credentials out of request URLs.

Both voucher and verified-payment entitlements use the same controller authorization path. Fix an
absolute expiry when the first controller attempt is claimed, then reuse it on retries. This narrows
ADR-0024's timing description: the device is reported online and the voucher consumed only after
controller confirmation, but an ambiguous retry must never extend the original deadline. Keep a
reserved voucher unavailable to other devices; expiry never makes it reusable. Online purchases
continue to require a matched, persisted successful webhook, including when a worker retries.

Separate authorization from observed connectivity. Session views derive expiry from the stored
deadline and report controller presence only while its observation is fresh. Presence alone never
authorizes a device. Live and test mobile-money income are separate; generating a voucher is not
proof that cash was collected.

## Consequences

Supabase is authoritative for account scope, entitlement, reservation and durable work. Omada is
authoritative for AP adoption, configuration and guest access. Keep the encryption key and controller
backup; losing either requires deliberate recovery. Hardware acceptance must exercise sticker
onboarding, guest redirects, timed access and expiry before claiming production readiness.
