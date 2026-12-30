# Architecture

HashiNet is a single Next.js app backed by Supabase Auth and Supabase Postgres. Supabase owns
identity, sessions and persistence. Next.js server routes orchestrate privileged workflows; the
browser uses only the Supabase publishable key. Row-level security and server-side role checks
enforce account boundaries.

## Current app

```text
Owner browser ── Supabase Auth ── Next.js ── Supabase Postgres/RLS
                                   ├── owner and agent routes
                                   └── server-only provider clients
```

The current identity model has one `profiles` row per auth user, one `accounts` row per owner and
one `account_memberships` row per person. Roles are `owner` and `voucher_agent`. A database trigger
creates the account and owner membership during email sign-up. Owners provision email/password
agents through a server route using the Supabase Admin API. A protected UUID reservation lets the
profile trigger assign the agent membership atomically instead of bootstrapping another owner
account. The service secret never reaches the browser (ADR-0026).

Passkeys are supported through Supabase Auth. MFA is not required. Owners use email/password;
voucher agents use email/password.

## Network and guest access

`portal_settings` stores draft fields separately from a complete published snapshot. The owner-only
portal RPC validates copy, theme, layout, logo position, alignment, action labels and button colours;
the public `/wifi/<portal-id>` route reads only published fields. Voucher and Buy visibility are
independent published settings. The voucher redemption and checkout POST routes reject new attempts
for hidden choices while existing session status reads continue. Four bundled CSS themes provide
different page compositions without external guest asset hosts. The logo upload route accepts small
validated raster files into private Supabase Storage under an immutable account-scoped path. The
authenticated preview reads the draft logo, while a same-origin public route serves only the active
published logo. Replacing a draft logo cannot alter the live page before publish, and the guest
never needs direct access to the Storage host. No custom HTML, SVG or owner script is rendered.

Omada's redirect fields are hints for device discovery; the server checks the exact active AP,
site, SSID and live client before sealing a device ticket. The guest page retries that lookup
automatically when the controller client list lags behind the redirect. Browsers never submit a
trusted MAC directly.


HashiNet operates a persistent Omada controller separately from the Next.js app. One controller
site belongs to each account. The Open API client uses server-only platform credentials; each site
has an encrypted device password and Hotspot Operator credential for external-portal authorization.
A standard TLS-verified HTTPS transport supports an explicitly trusted private CA for local use.

Owners submit the sticker serial and optional MAC, then copy the account-site Inform URL supplied
by the controller into the AP. The backend discovers the exact device and authenticates direct
adoption with its admin login. Persist an attempt before sending the command; confirm its result,
MAC and non-Pending account-site inventory before binding. Missing reported serials remain
owner-provided. Temporary AP login credentials are encrypted and removed after confirmation.
See ADR-0027 for the ownership, retry and data-preservation rules.

Owner removal retains the AP row with `removed_at`/`removed_by` for historical joins and pending
cutoff work. Active lists and grant/configuration admission exclude it. The owner-checked RPC
serializes against network/grant admission and records revocation intent; read-only observations
remain available without site/operator provisioning. Same-owner re-registration retains confirmed
identity; removal does not authorize an account transfer or a hardware reset. See ADR-0033.

`network_operations` has account-wide leases and delayed retry. Authenticated routes schedule work
after responding; `/api/jobs/network` resumes it with a private bearer token. Development runs this
worker every 15 seconds. Deployment requires a scheduler and a controller reachable from the app
and APs; Vercel cannot run that persistent device-management service.

Guests redeem a six-digit, one-device voucher or buy through online mobile money. Vouchers have
account-keyed lookup digests, encrypted staff-deliverable codes, idempotent batch issuance and a
transactionally locked `unused → redeeming → used` lifecycle. A reserved code is never available
to another device. Online checkout snapshots package policies; only a matched, persisted successful
webhook establishes payment proof. Provider polling and manual paid flags cannot do so.

Only owners issue voucher batches. An owner may assign unused owner-issued codes to an active
agent. The current assigned membership determines agent inventory access while `created_by` keeps
the original issuer. Assignment and reassignment lock voucher rows and append an owner-readable
history; redemption still uses the unchanged account digest and single-use state. Historical
agent-issued codes are backfilled to their original agent. See ADR-0039.

Both entitlements retain a fixed absolute deadline and send the remaining milliseconds to the
site's Hotspot Operator API after login. Retrying the same device never extends its deadline.
Controller confirmation consumes the voucher and marks
access authorized. Views derive expiry and distinguish authorization from fresh controller-observed
presence, with fresh signed RSSI, last-seen/check times and automatic owner-list refresh. Stale
presence is unknown and does not expose an old signal as current. Owner income combines used
vouchers' immutable prices on controller-confirmed activation with successful live mobile-money
payments; generated/pending vouchers and test payments stay excluded (ADR-0030). The owner period
metric attributes used vouchers with an assigned agent membership to that agent, and the agent's
own period metric returns only that active membership's total and Tanzania daily rows. Assignment
alone is not income; neither metric represents a recorded cash receipt (ADR-0038). Firmware/AP setup and timed
guest access require physical acceptance even after offline tests and controller profile checks pass.

Connected-device usage refresh reads an explicit session ID through an owner-only route. The server
checks account ownership and the exact live Omada client before showing current download/upload
counters; a package data cap comes from the saved entitlement snapshot. A disconnected or expired
session has no current usage reading.

Owners can also save device bindings and explicitly authorize the selected package without a
sale. Verify its exact live MAC/IP/AP/site/SSID before granting access; saving alone grants nothing.
Preserve manual approval and immutable package snapshots as a separate entitlement source. Bindings
do not create payment proof or voucher income. A server-only per-device lease serializes grants
and revocation. Protected expiry work and owner Unauthenticate requests persist intent, preserve
used codes/history and protect newer valid access. Cutoff confirmation requires a connected account
AP and a live matching AP/SSID client reporting pending authentication, with no valid authorization
record. A separate confirmation timestamp preserves older controller receipts without treating
offline history as proof. Later live observations of authorized access reopen cutoff work unless a
newer valid entitlement explains the access. See ADR-0031.
See [ADR-0025](docs/engineering-decisions/0025-controller-operations-and-entitlements.md).

## Boundaries

- `apps/web/app`: Next.js routes and screens.
- `apps/web/app/api`: authenticated server workflows, including agent creation, access pause/restore and password reset.
- `apps/web/lib/supabase`: typed browser, server and server-only admin clients.
- `apps/web/lib/payments`: server-only NuruPay client.
- `supabase/migrations`: Postgres schema, RLS and role-limited database functions.

## Security

- Never authorize from UI state. Check the Supabase session, active membership and role on every
  server operation.
- Keep sign-in credentials in Supabase Auth and platform keys in server-only secrets. Retained
  AP/site credentials and voucher inventory are encrypted, excluded from ordinary authenticated
  column grants and never bundled into browser code.
- Enforce account and agent ownership in RLS and database functions as well as server routes.
- Store timestamps in UTC; calculate business dates in `Africa/Dar_es_Salaam`.
