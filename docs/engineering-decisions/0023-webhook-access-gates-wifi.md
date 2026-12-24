# Verified payment webhooks gate WiFi access

Status: accepted, 21 December 2026. Narrows payment-proof alternatives in ADR-0018 and ADR-0019.
Scope narrowed on 22 December 2026 by [ADR-0024](0024-single-use-voucher-codes.md): the verified
webhook requirement applies to online mobile-money purchases. Staff-issued, single-use vouchers
have their own redemption entitlement and do not require a payment webhook.
Delivery behavior clarified on the same date: one endpoint accepts all collection outcomes and
acknowledges durable payment processing before starting controller work.

## Decision

1. Only a signature-verified successful payment-provider webhook, durably matched to its account,
   purchase, expected amount, currency, mode and device context, may establish payment proof for
   online mobile-money authorization. The current successful event is `collection.succeeded`.
2. Browser redirects, status polling, manual paid flags, cash confirmation and owner or agent
   actions cannot establish this payment proof. Voucher redemption follows ADR-0024.
3. Persist provider event IDs and deduplicate deliveries. Apply payment state and create a pending
   device authorization in the same database transaction. Duplicate events cannot create another
   authorization.
4. Controller calls happen after payment proof commits. A valid entitlement can retry a failed
   activation without charging again. Report a device online only after the controller confirms it.
   For Omada v6, TP-Link's External Portal API uses a Hotspot Operator login followed by
   `/api/v2/hotspot/extPortal/auth` with the EAP client/AP context. HashiNet checks that the
   controller site and AP MAC map to a connected AP in the paying account, then requires the
   controller's `errorCode: 0` response before calling the database confirmation function.
5. Owners manage packages, their account transactions, access points and captive-portal branding.
   Agents remain restricted to voucher creation and their own sales. Portal customization uses
   structured fields and preview/publish, never owner-supplied executable scripts.
6. AP bootstrap now follows ADR-0027 (serial/optional MAC, Inform URL and authenticated direct adoption). Credentials are encrypted at rest and
   never returned by owner-facing reads. The HashiNet central Omada controller owns adoption and
   configuration; an owner does not supply controller credentials.
7. `/api/webhooks/nurupay` accepts all documented final collection events. Verify the raw request
   and timestamp before use, enforce endpoint mode, and commit matched events before returning
   success. Signed unrelated or unsupported events may be acknowledged and ignored without access.
   Controller work runs after the response through Next.js `after`, using the persisted pending
   authorization. Storage errors remain retryable provider failures; a controller outage does not
   turn a stored payment into a failed webhook delivery.

## Consequences

Only controller-confirmed state can change a paid device from pending access to online. A saved
serial number and optional MAC are registration data, not proof that the AP was adopted. HashiNet
must operate a reachable controller compatible with the AP firmware and must map each adopted device
to exactly one account before authorizing guests.

Sources: [NuruPay webhooks](https://docs.nurupay.io/docs/webhooks), [TP-Link External Portal API](https://support.omadanetworks.com/nordic/document/132060/), [TP-Link inform URL guidance](https://community.tp-link.com/en/business/threads/topic/802898), and the EAP110 hardware support matrix.
