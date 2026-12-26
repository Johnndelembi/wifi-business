# Device-based complimentary WiFi time

Status: accepted by the owner on 26 December 2026; hosted schema applied with approval, live acceptance pending. Extends ADR-0025, ADR-0029 and ADR-0034.

## Decision

An account owner may set an enabled complimentary WiFi duration and one audience: new devices only, all devices once every rolling 24 hours, or returning devices after a selected number of days. A device is identified by the MAC that Omada confirms on the account's guest WiFi; there is no guest login or phone-number requirement. A private MAC change can make the same physical phone appear new. A new device has no prior controller-confirmed session for the account; a returning device has at least one. Cooldowns use the accepted claim timestamp of the most recent **controller-confirmed** free grant. Unconfirmed reservations do not consume future eligibility.

The guest sees a compact, dismissible offer at the top of the portal card only after device identification and a server eligibility check. It does not block voucher or package choices. The owner may edit the offer's small heading, title, message and claim/dismiss button labels; `{duration}` in the title or message expands to the current configured duration. Copy is bounded plain text rendered without markup. A claim is voluntarily submitted with a signed connection ticket and a browser-held random retry token. A service-only database transaction locks the device, checks the live owner policy and registered AP/site/SSID, and reserves exactly one free entitlement. Another active or pending entitlement blocks a conflicting claim. Settings changes take effect immediately: disabling stops new claims but leaves an already accepted grant to finish.

Free time is a fourth, explicit authorization source alongside verified payment, single-use voucher and owner binding. It has a duration snapshot but no payment proof, voucher code or sale amount. The controller authorization path rechecks the live client on the same account site/AP/SSID. The session is reported online only after Omada confirmation. Pending reservations expire if no controller attempt succeeds; they cannot extend a confirmed entitlement by retrying. Existing payment-webhook proof and voucher single-use rules stay in force.

## Consequences and validation

Owner settings and claim history are account scoped by RLS. Public offer, claim and status routes return no MAC or voucher material and use private, no-store responses. Status tokens are high entropy and stored only as hashes. Rate limiting and the atomic claim function prevent repeated or concurrent grants. The owner sessions view labels these sessions “Free time” and keeps them separate from income. Test all audiences, 24-hour and selected-day boundaries, disabling, idempotent retry, parallel claims, controller confirmation/failure and owner isolation in a disposable database before publication.
