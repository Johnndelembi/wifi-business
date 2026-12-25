# Enforce package expiry and explicit owner device access

Status: accepted, 24 December 2026. Extends ADR-0023 through ADR-0025 and ADR-0030.

## Decision

Omada 6.3's installed External Portal handler computes the authorization end as current time plus
the supplied `time`. Send remaining milliseconds until HashiNet's fixed deadline, recalculated
after Hotspot Operator login. Never send an epoch timestamp as that duration, restart the original
package duration on a retry, or authorize after the deadline passes during login. Preserve package
speed and traffic limits. This behavior was confirmed in the installed controller implementation;
the vendor guide's phrase "Expiration time" alone does not distinguish duration from timestamp.

Use supported site-scoped Hotspot Open API unauthentication and read back authorization records
and client state. Persist revocation intent, reason, attempts, errors and controller confirmation.
A deadline-derived Expired label alone does not prove traffic stopped. Surface pending cutoff and
retry through the protected worker. A current authentication-free/non-portal client is not proof
of cutoff. Preserve consumed vouchers, payment proof and original access deadlines.

An offline AP or an inactive historical client cannot prove cutoff either. Require the exact
account AP to be connected and the current site client list to show the matching AP/SSID client
pending authentication, with no valid authorization record. Store that result separately in
`controller_cutoff_confirmed_at`, preserving historical `controller_revoked_at` receipts. Treat
older receipts as unverified until the live check passes. A later authorized observation after
expiry or owner revocation reopens work unless a newer valid entitlement protects that device.
Keep pending cutoff visible and allow the owner to retry. Physical internet acceptance remains
separate from all controller observations.

Serialize grant and revoke work with a server-only account/site/device lease. Expiry work cannot
disconnect a newer valid entitlement for the same device. A protected older expiry is deferred so
it does not starve other devices. Owner-requested Unauthenticate records intent before contacting
the controller, prevents reauthorization of the stopped entitlement and reports completion only
after readback. An obsolete historical row cannot terminate a newer active session.
Use a conservative local elapsed-time guard before issuing controller mutations so slow database
or observation reads cannot send a command after the lease window has passed.

Device binding is a separate owner-only journey. Save MAC, IPv4, package and account AP first;
saving grants nothing. An explicit Authorize package action records the owner's approval and
creates one manual entitlement/session, with immutable package snapshots and an absolute expiry.
Activation retries return the original session. Before each controller grant, verify the exact
MAC/IP on the selected account AP/site/SSID. The form does not create a DHCP reservation. An owner
creates a new binding entitlement when a previously activated package has ended.

Binding access is not a mobile-money purchase or voucher sale: create no payment/webhook/code and
include no binding value in sales income. The successful-webhook requirement continues to apply
to mobile-money access. Agents cannot create, approve, inspect or revoke owner device bindings.

## Validation

Cover remaining-duration/login latency and retry behavior; supported unauthentication/readback;
unknown/authentication-free states; leases, newer-grant protection and owner/agent RLS; binding
save/approval/idempotency; source-proof checks; and preserved voucher use/income after cutoff.
Use additive migrations without rewriting applied history. Run the offline suite, isolated
PostgreSQL contracts and production build. Controller readback and a real device with mobile data
disabled are separate acceptance checks; do not infer internet cutoff from database state alone.

References: [External Portal API](https://support.omadanetworks.com/nordic/document/132060/),
the installed 6.3.0.112 Open API Client/Hotspot schemas and its External Portal handler.
