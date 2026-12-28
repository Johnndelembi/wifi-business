# Owner-issued vouchers assigned to agents

Status: accepted on 28 December 2026 by the owner's correction. Supersedes the agent-issuance part of ADR-0019 and ADR-0024. The hosted migration was applied on 28 December 2026; live acceptance is pending.

## Decision

Only the account owner creates voucher codes. An agent's dashboard contains My vouchers and no creation action. Server routes and the service-only issuance function both reject agent creation; hiding the menu is not the authorization boundary.

The owner can transfer one or more unused vouchers they issued to an active agent in the same account. Transfer does not change the code, digest, issuer, package snapshot, status or guest redemption rules. `assigned_membership_id` identifies the current holder separately from `created_by`. Agents see only vouchers assigned to their membership; the owner sees the whole account inventory. Existing agent-issued vouchers are backfilled to their original agent so the change does not erase historic inventory.

The owner may reassign an unused code to another active agent. A transfer locks all selected voucher rows, checks every one before committing and appends an event with previous holder, new holder, actor and time for each changed assignment. Repeating the same assignment is successful without adding duplicate events. A code that has begun redemption, was used or was deleted cannot be transferred. A transfer never makes a used code reusable.

For agent income reporting, the current assigned membership receives the voucher's snapshotted value when controller-confirmed use marks it `used`. No amount is credited at transfer time; see ADR-0038.

The owner may delete any unused account voucher. Agents retain the prior ability to delete unused codes they themselves issued, but cannot delete owner-issued codes transferred to them. An agent cannot transfer any code.

## Implementation boundary

Use a new additive migration with a same-account membership foreign key, owner-checked transfer RPC and owner-only history policy. The Next.js transfer route validates bounded IDs before calling it. The server's inventory reader uses the assigned membership filter even though its database client has service privileges. Test the legacy backfill, owner/agent and cross-account boundaries, mixed-batch rollback, reassignment history, idempotence and deletion rights in a disposable database. Apply the hosted migration before publishing code that queries the new assignment column.
