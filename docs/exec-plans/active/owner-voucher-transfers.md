# Owner-issued vouchers transferred to agents

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

Only the account owner creates vouchers. The owner selects one or more unused vouchers, transfers them to an active agent, and can later reassign them while they remain unused. The agent's only dashboard page is My vouchers, where assigned codes appear and can be copied. Transfer history and the original issuer remain recorded. Existing agent-issued codes remain visible to their original agents.

## Progress

- [x] (2026-12-28) Inspected issuance, inventory, owner/agent routes, voucher RLS and historic agent-issued codes. The owner chose owner-only deletion of transferred codes and reassignment with history.
- [x] (2026-12-28) Implemented the additive transfer schema, role restrictions and migration upgrade for historic agent inventory.
- [x] (2026-12-28) Implemented owner transfer controls on voucher creation/inventory and the agent-only My vouchers journey.
- [x] (2026-12-28) Passed `npm run verify` (111 offline tests and production build), `npm run test:database`, anonymous route checks and `git diff --check`.
- [x] (2026-12-28) Applied the migration to hosted Supabase under the owner's earlier migrate/test/commit/push instruction; read back schema, RLS, grants and legacy inventory.
- [x] (2026-12-28) Fetched remote main and prepared the verified application change for commit and push.
- [ ] Confirm the owner and agent views with live authenticated accounts after deployment.

## Surprises & Discoveries

- Current issuance accepts agents in a service-role database function as well as the API. The new owner-only rule must replace both checks.
- Agents' inventory currently filters on `created_by`. Assignment must be separate so issuer and voucher history are not rewritten.
- Current agents can void unused codes they issued. A transferred owner-issued code must remain owner-only for deletion.

## Decision Log

- Store an optional account-scoped assigned membership on vouchers; backfill agent-issued legacy vouchers to their own membership. Keep `created_by` immutable.
- Permit owner-only transfer and reassignment of unused owner-issued vouchers to active agents in the same account. Lock all selected rows and apply the batch atomically; unchanged repeat assignments do not duplicate history.
- Store each changed assignment in an audit table with previous and next membership, actor and time.
- Agents can read assigned codes and prior self-issued codes through the backfill. They cannot issue, transfer, or delete owner-issued transferred codes. Owners retain account-wide inventory and deletion rights.
- The owner's earlier instruction to migrate, test, commit and push completed work applies to this feature. Apply the hosted migration before pushing code that reads the new columns.

## Outcomes & Retrospective

Implementation and local verification are complete. The hosted migration was applied and its key schema, grants and historic agent assignment were read back. Live authenticated owner/agent review remains pending.

## Context And Orientation

`apps/web/app/(account)/dashboard/vouchers/` contains the owner and agent voucher pages. `apps/web/app/api/account/vouchers/` handles issuance, search and deletion. `apps/web/lib/vouchers/inventory.ts` reads encrypted codes with the admin client but must still filter by membership. `supabase/migrations/` owns authorization rules; `scripts/test-database.mjs` runs all migration contracts in an isolated loopback database.

## Plan Of Work

Add the assignment and transfer log in a new migration, backfill historic agent-issued vouchers, update RLS and replace the issuance function's allowed role. Add an authenticated owner-only transfer function that validates the target and all voucher rows before changing any. Update inventory to filter agents by assignment and show holder details to the owner. Add a transfer API and owner controls, then remove all agent creation links and guard the creation page/API. Update the source-of-truth docs and verify.

## Concrete Steps

Run `npm run verify` and `npm run test:database` against only the disposable loopback `hashinet_test` database. Check that the anonymous and agent issuance routes reject requests, that transfer API rejects non-owners, and that the owner/agent page links lead to their intended pages. Check `git diff --check` and staged file names before any publication.

## Validation And Acceptance

- Agents see only My vouchers in navigation; opening Create vouchers redirects to My vouchers and issuance POST returns 403.
- Owner creation succeeds, and transferring selected unused owner-issued vouchers to an active same-account agent makes them visible to that agent without changing the code, package, status or issuer.
- Reassigning unused codes changes the holder and appends a transfer event; the prior agent loses inventory access. Repeating the same request is safe.
- A paused/foreign agent, foreign voucher, agent-issued voucher, used/connecting/void voucher or mixed invalid batch cannot be transferred. Transfer and redemption serialize on voucher rows.
- Agents cannot transfer or delete transferred owner-issued codes; owners can delete them. Historic agent-issued codes remain visible and retain their previous delete rule.
- A code remains single-use and account-scoped after every transfer.

## Idempotence And Recovery

Repeated transfer to the same holder returns success without another event. A failed validation or concurrent redemption rolls back the whole transfer. No historic voucher's issuer or digest is rewritten. The migration is additive and must never be changed after application.

## Artifacts And Notes

No new screen is introduced; transfer controls live on the approved My vouchers and Create vouchers pages.

## Interfaces And Dependencies

The owner-only transfer endpoint accepts an active agent membership ID and up to 50 distinct voucher IDs, then calls the authenticated transfer function. The inventory service returns holder information but never exposes code ciphertext. Voucher redemption still uses the unchanged account digest and controller proof path.
