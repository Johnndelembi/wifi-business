# Owners remove APs without deleting access and sales history

Status: accepted, 25 December 2026. Extends ADR-0027, ADR-0031 and ADR-0032.

## Decision

Owners can remove an AP through a deliberate confirmation on its card. A scoped DELETE route and
owner-checked database function enforce the action. Agents and other accounts cannot remove it;
UI visibility alone is not authorization. Record `removed_at` and `removed_by` instead of deleting
the row. Hide it from active AP, firmware, binding-selection and dashboard lists/counts. Preserve
AP identity, guest/session/binding joins, voucher use, payment proof and income history.

Removal blocks new checkout admission, voucher redemption, manual binding activation and controller
grants. Cancel pending configuration/adoption/firmware work and remove temporary AP-login
ciphertexts. Request durable revocation of existing access, retaining the controller/AP/site
mapping and client observations needed to finish and verify cutoffs. An offline AP still leaves
cutoff unverified. Already-admitted mobile-money attempts can settle; a valid late webhook must
still record real payment, without granting access through the removed AP.

Serialize admission/removal with the existing account advisory lock before row locks. Refuse
removal while a mutating controller operation, ambiguous adoption or guest-controller lease is
active. Retain read-only client observation jobs; those use the saved site mapping and never
bootstrap site/operator configuration for a removed AP. Do not call controller Forget, factory
reset hardware, or delete account sites as part of this action.

The same account owner can register the retained AP again under existing serial/MAC identity
rules. Preserve its confirmed ownership; require portal reconciliation before further activation.
Removal does not release a verified AP to an unrelated account. A transfer is a separate future
journey, not an implication of a typed serial/MAC or a removed card.

## Validation

Test owner/agent/cross-account permissions, idempotent removal, preserved history and identity,
lease/running-operation exclusion, removed-AP grant rejection and late webhook accounting in a
disposable database. Test confirmation/cancel/error states and stale status responses in the UI.
Do not remove the live pilot AP to verify the feature.
