# Guest connection metadata comes from the controller

Status: accepted, 24 December 2026. Extends ADR-0023, ADR-0024 and ADR-0025.

## Decision

Keep the guest page visible when a captive redirect is incomplete. Resolve connection metadata
before revealing voucher and package forms, with a retry action and actionable status if the device
cannot be identified.

Treat redirect MAC/site/AP/SSID parameters and request-IP headers as discovery hints, never as
authentication or payment proof. Read the account's connected, portal-configured AP mappings and
match an active controller client on that exact site, AP and SSID. Use the supplied client MAC when
present; otherwise require an exact request-IP match. Never choose the sole available client or
fall back from an explicit unmatched MAC to a different IP match. Reject ambiguous matches. A
current controller observation supplies the client IP, radio and fresh timestamp. Accept partial
redirects when each supplied identity hint is well formed and the client MAC, site, AP and SSID
agree with the live observation. The redirect's IP, radio and timestamp may be missing, old or
malformed after DHCP, roaming or a captive-browser reopen; use the controller's current values for
the ticket. Reject malformed identity hints, foreign identities and ambiguous live matches. The LAN
IP fallback cannot identify a guest through public NAT; a deployed portal needs at least the client
MAC from the AP redirect. If no client MAC is supplied locally, the request IP must also agree with
any supplied redirect IP.

Return a short-lived encrypted connection ticket scoped to the public portal, with a separate
pseudonymous storage key. Recovered device identifiers stay out of public page props and logs.
Use the existing authenticated credential envelope and encryption key; reject altered, expired,
wrong-purpose or wrong-portal tickets. Public POST handlers accept this ticket instead of raw
client-supplied connection metadata. Tickets establish no entitlement: one-use voucher reservation
or a verified successful payment webhook and controller confirmation remain required for access.

Local LAN HTTP does not expose `crypto.randomUUID` in the tested browser. Generate the guest's
32-byte voucher retry secret with `crypto.getRandomValues`, which is available there. Guard both
the session-storage getter and its operations because captive browsers may deny them. Keep the
voucher component mounted across tab changes so its in-memory retry token survives when storage
is blocked. A full reload without permitted storage can still lose that local recovery secret;
it must never clear or reuse an already-reserved voucher as a workaround.

## Validation

Test exact and ambiguous controller matches, inactive/foreign clients, stale redirects, ticket
scope/expiry and malformed tickets, HTTP-compatible token generation and denied storage. Check
both forms in a browser on the machine's LAN address. A device outside the guest network must
not gain submission merely by opening the portal link. Physical voucher/payment authorization
and internet expiry remain separate acceptance checks.

Reference: [TP-Link external portal parameters and authorization flow](https://support.omadanetworks.com/nordic/document/132060/).
