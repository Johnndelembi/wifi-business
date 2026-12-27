# Observed device signal and redeemed-voucher income

Status: accepted, 24 December 2026, following the owner's request. Extends ADR-0024 and ADR-0025.

## Decision

Connected devices shows the controller's signed `rssi` reading in dBm, not its separate
`signalLevel` percentage. Missing or invalid signal readings remain unknown. Persist a complete
AP/client observation atomically through a server-only function, matched by account, confirmed
AP/site, SSID and device MAC. Observations cannot create an entitlement or consume a voucher.
Delayed snapshots cannot overwrite newer ones.

Keep successful access activation, current presence, last positive observation and last completed
check separate. Online/offline status requires an observation less than two minutes old; otherwise
show unknown. A stale or offline client has no current signal reading. Expiry is still derived
from the absolute access deadline. An offline observation never deletes access history, resets
the voucher or extends that deadline. The owner list polls automatically and follows pending
manual refresh work until the completed snapshot is visible.

The owner list shows ten sessions per page and keeps a compact status summary. Opening a session
shows its stored IP and radio band, connection and entitlement details in a drawer. IP and band
describe the activation context, not a continuously sampled current value. The week/month chart
counts controller-confirmed access starts for the same device across seven or thirty Tanzania
calendar days, including days with zero starts. It does not report packet counts, dwell time or
traffic volume because those measurements are not stored. The owner-scoped detail route reads
both the session view and its underlying context by account and session ID; no detail is loaded
for another account.

For an active connection, the detail drawer may request Omada's current per-client `trafficDown`
and `trafficUp` byte counters. Match the owner-owned session's site, AP, SSID and device MAC before
returning only the numeric reading and controller-reported device name. Display their sum in decimal
MB or GB and show exact download/upload byte counters separately. Read the immutable package data
cap snapshot from the corresponding entitlement; a
missing cap does not hide usage. The reading describes the current WiFi connection and is not a
stored lifetime or entitlement total. If Omada cannot provide an exact active client and valid
counters, show unavailable rather than zero. The owner can refresh this read-only measurement.

Connected Devices excludes checkout and expired sessions. Exclude those states and any elapsed
access deadline from its first page, filtered pages and totals. Refresh at the visible deadline so
the row leaves the list promptly. Retain checkout and expired session history for guest records and
the device's access-start chart.

Overview income combines gross successful live mobile-money payments with the snapshotted price
of each used voucher, recognized on `used_at` when the controller confirms activation. Generated
unused codes and reservations awaiting confirmation contribute nothing. Count each voucher once,
including codes issued by agents, regardless of later disconnects or expiry. Package edits cannot
change historical voucher value. Keep the two income sources available as a breakdown and use the
same rule for weekly totals, grouped in `Africa/Dar_es_Salaam`.

This is the product's redeemed-voucher sales reporting rule. A voucher is not a provider collection
or proof of a cash receipt; do not manufacture payment rows, provider balances or webhook events
for it. Test-mode payments remain separate from income. Only the account owner can read overview
totals or device observations, enforced by RLS and the existing owner-scoped server workflows.

## Validation

Use an additive migration and preserve existing sessions, vouchers and payment records. Test
online/offline/reconnect/stale/expired observations, real RSSI parsing, protected writes and RLS,
unused/pending/used vouchers, repeated confirmation, immutable price snapshots, live/test payment
separation and Tanzania day/week boundaries. Verify the running owner list and overview using
existing records without redeeming another voucher, disconnecting a guest or initiating a charge.

Reference: [Omada RSSI measurement](https://support.omadanetworks.com/my/document/13257/).
Radio ID mapping: [Omada external portal API](https://support.omadanetworks.com/cz/document/132060/).
Client traffic units and connection scope: [Omada AP user guide](https://static.tp-link.com/upload/manual/2025/202509/20250905/1910013169_Access%20Point%20User%20Guide_REV5.2.0.pdf#page=66).
