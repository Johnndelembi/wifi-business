# Six-digit, single-use voucher codes

Status: accepted, 22 December 2026, by explicit owner correction. Supersedes ADR-0017's
sale-before-generation workflow and narrows ADR-0023 to online mobile-money checkout.
Agent issuance was superseded by [ADR-0039](0039-owner-issued-voucher-transfers.md) on 28 December 2026.

## Decision

Owners and voucher agents select a package and quantity to generate access codes. There is no
customer mobile-number field or payment request in voucher generation. A voucher is exactly six
numeric digits, including any leading zero. Issuance records the account, issuing staff member,
batch and package price/duration snapshot. Agents can generate vouchers and read only their own.
Generating vouchers does not establish a successful mobile-money transaction or cash receipt.

The captive portal offers **Use a voucher** alongside **Buy a package**. A guest enters a code to
connect one device automatically, without another payment or staff approval. The voucher path
does not require a payment webhook. Online mobile-money purchases continue to require durable
proof from a verified successful webhook under ADR-0023.

Redemption is a server workflow. Resolve the account from the controller-confirmed AP/site context,
validate its code and package entitlement, and atomically reserve an unused code for the requesting
device. The lifecycle is `unused → redeeming → used`. Concurrent requests cannot reserve the same
code for another device. Call the controller with that reservation; report online and consume the voucher only after it confirms authorization. ADR-0025 fixes the
absolute expiry on the first grant attempt so ambiguous retries cannot extend time. A voucher always serves one device, regardless
of any multi-device setting used by online packages.

Once used, a code never becomes unused again, including after its access time expires. Retries of
one activation reuse its reservation, device and expiry; they cannot start another session or
extend time. An ambiguous controller outcome remains reserved until reconciled. Reject invalid,
already reserved and used codes without granting access.

## Implementation boundary

The approved production app implements server-generated account-unique codes, encrypted inventory,
role-scoped staff delivery, bounded redemption attempts, RLS and transactional reservation/confirmation.
Authenticated staff can copy an unused inventory code. Inventory date filters use the account's
`Africa/Dar_es_Salaam` calendar days and can select issuance or confirmed use time; filtering is
applied within the role-scoped database query before pagination. A used code remains visible for
history but cannot be copied through the unused-code action or redeemed again.
Offline and isolated database tests verify retries, concurrent reservation and permanent use.
Hardware acceptance must still verify guest access and enforced expiry on the AP. Add new migrations;
never rewrite applied history or remove the verified-webhook gate from online checkout.
