# Permanently invalidate unused vouchers

Status: accepted by the owner on 26 December 2026; hosted schema applied with approval, live acceptance pending. Extends ADR-0024.

## Decision

My Vouchers offers Delete only for an unused voucher. The account owner may delete any unused account voucher; a voucher agent may delete only an unused voucher they issued. The database function locks the same voucher row that redemption locks, checks active membership and voucher state, then changes its status to `void` with actor and time. A connecting or used voucher cannot be deleted. A parallel redemption or deletion has one winner; the loser observes the updated state.

The code digest and encrypted code remain in a retained audit row. This makes deletion permanent: redemption requires `unused`, and the account's unique digest prevents generating the same six-digit code again. Physically removing the row would lose that protection and batch history. The default inventory hides voided vouchers; a Deleted filter and direct code search can show their audit state. Deletion never releases an already used code or changes payment, income or controller access.

An unused voucher may retain a timestamp from an earlier attempt. Deleting it preserves that timestamp in the audit row.

## Validation

Test owner and agent scope, another account, repeat deletion, connecting and used codes, failed redemption of a voided code, digest retention, and a real two-connection delete/redeem race in the disposable database. Verify the My Vouchers action and status filter in the local app before publication.
