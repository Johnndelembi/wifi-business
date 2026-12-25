# Move the shared Omada controller to a public server

This ExecPlan is a living document. Maintain it according to `PLANS.md`.

## Purpose / Big Picture

Run HashiNet's shared Omada controller continuously on the owner's VPS, addressed by its static
public IPv4 rather than a hostname. Vercel must reach its trusted HTTPS API and APs must reach its
device/guest endpoints. Preserve existing account sites, credentials, AP ownership and Supabase
history. Website deployment remains the owner's separate Vercel step.

## Progress

- [x] (2026-12-25, Vercel readiness) Added app-root Vercel configuration and Node.js 26 engines,
  documented required Production environment/provider settings, blocked controller/live-payment
  access in previews, and applied the tested historical-SSID cutoff migration. Full repository
  verification, all 17 disposable migrations/database contracts and four Python scheduler tests pass.
  Installed/enabled the minute-by-minute VPS timer with a root-only existing secret and canonical
  origin-bound challenge verification. Its initial run safely waits for the future deployment;
  controller, certificate-renewal timer and Nginx remain healthy/active. Prepared a git-ignored,
  mode-600 `.local/vercel-production.env` import. Commit/push is the owner's authorized next step.

- [x] (2026-12-25) Owner supplied the VPS and authorized root/password access and controller setup.
  SSH authentication and read-only inspection succeeded without echoing or saving the password in
  project files. The server runs Ubuntu 26.04/x86_64, has two CPUs, about 2 GB RAM, no swap and
  ample disk. Docker/Nginx are absent; preserve the existing provider monitoring service.
- [x] (2026-12-25) Confirmed Let's Encrypt publicly issues short-lived IP-address certificates.
  No controller hostname is required. Documented provider-blocked ports do not overlap with the
  intended web/device endpoints.
- [x] (2026-12-25) Installed Docker/Nginx/Certbot 5.12.1 and 2 GB persistent swap. Public IP TLS
  validates through HashiNet's normal transport, the renewal/reload simulation passes and its
  twice-daily timer is active. Enabled the firewall while preserving SSH/provider monitoring.
- [x] (2026-12-25) Took a clean pre-change snapshot outside the repository and verified the source
  AP reconnected. Paused the local app worker, applied/read back the public Device Management host
  and both generated Inform URLs, then took the final snapshot with the Mac controller stopped.
  Transferred/verified the archive and restored it into empty VPS data paths with the exact image.
- [x] (2026-12-25) Public API authentication succeeds through system-trusted IP HTTPS. Controller,
  both sites and the exact registered AP match the pre-migration identity digest. Pointed the local
  app to the public controller, removed Mac-only TLS overrides and preserved `ENCRYPTION_KEY` and
  account/payment secrets. Guarded `npm run omada:up` against starting a competing local copy.
- [x] (2026-12-25) Verified the public Device Management address and account Inform URL. The AP's
  own settings already held the exact host/ports/site value. Authenticated the AP using the owner's
  current login and issued one fresh journaled adoption; controller confirmed the exact account-site
  AP connected, its operation succeeded and the local guest portal was configured/read back.
  Temporary encrypted AP credentials were cleared. No reset or Forget command was issued.
- [x] Configure protected durable-job scheduling and production Vercel settings, retaining the
  existing encryption key and shared merchant configuration.
- [ ] Configure automated off-server controller backups and exercise restore recovery.
- [ ] Run `npm run verify`, TLS/API/readback checks and physical guest/voucher/expiry acceptance.
  Verify the public NuruPay webhook after the owner deploys Vercel.
- [x] (2026-12-25) Fixed repeated development recompilation/reconnection during local acceptance by
  adding `npm run preview`: production server on 3006 with the protected worker and no file/DHCP
  restarts. All 80 offline tests and production build pass; live HTTP is 200 with no dev reload client.
- [ ] (2026-12-25, owner handoff) Public controller is healthy without restarts/OOM, but no fresh
  AP device connection was observed. Existing AP account login succeeds; its local managed page
  only offers Reset, which was not selected. Owner requested the exact generated Inform URL and
  will configure the AP themselves. Do not change/reset the AP while this handoff is pending.
- [x] (2026-12-25, resumed adoption) Owner explicitly requested completing public Inform/adoption
  and supplied controller dashboard credentials. Public HTTPS/API now respond and the exact
  registered MAC appears Pending; it reaches the VPS but is not adopted. HashiNet retains earlier
  adoption confirmation, so add a credential-backed reconnect path with a fresh persisted attempt
  and controller readback. The previous encrypted AP device-account login was rejected once;
  owner confirmed the current AP login differs from dashboard login and provided it. No
  factory reset, Forget, credential guesses or account transfer is authorized by this recovery.
- [x] (2026-12-25, resolved approval limit) The AP login provided by the owner succeeded and the AP's
  Controller Settings readback exactly matches the public Inform host, ports and account site. The
  public controller reported that exact AP Pending. Implemented reconnect recovery; 83 offline tests,
  disposable database contracts and production build pass. Hosted migration
  `20261225063153_verified_access_point_readoption.sql` was applied before a final local guard
  change. After the approval limit reset, verified the recorded text, restored it exactly and
  added/applied `20261225110255_readoption_observation_lease.sql`. All 16 disposable migrations,
  SQL contracts and race tests pass. The authenticated fresh adoption then succeeded.

## Surprises & Discoveries

- The VPS has less memory than the suggested production starting point. Add bounded swap and
  conservative controller memory limits for pilot operation; measure memory/restarts before launch.
- Root SSH accepts the supplied credential. Credential retrieval stays in the current session and
  SSH's private askpass pipe, outside command arguments and repository files.
- Existing local AP disconnection and expiry acceptance remain open; a server migration alone
  does not prove traffic cutoff. See `owner-workspace-and-payments.md` and ADR-0031.
- A previously confirmed AP can return as Pending while its historical adoption timestamp remains
  in HashiNet. That receipt must not hide the reconnect form or authenticate a new adoption.

## Decision Log

- (2026-12-25) Use the supplied public IP and public IP-SAN TLS certificate, with automated renewal
  and web-server reload. Keep normal certificate/hostname validation enabled.
- (2026-12-25) Keep Omada persistent and separate from Next.js/Vercel. Start with the installed
  controller release; assess controller/firmware upgrades separately from migration.
- (2026-12-25) Preserve the local controller backup and existing database mappings until the public
  controller's identity and AP connection are verified. Never run two active competing controllers.
- (2026-12-25) Use a clean stopped-instance snapshot with the identical amd64 image digest. The
  container maintainer documents this backup method; it preserves the existing controller ID,
  sites and credentials without requiring another interactive controller login.
- (2026-12-25) Keep the exact retained account/site/MAC identity during re-adoption, require current
  AP admin credentials and explicit Inform confirmation, and record a fresh server-only attempt.
  Historical adoption and sales/session records stay intact; a Pending observation alone grants
  no ownership or guest access.

## Outcomes & Retrospective

Server access is verified. Installation, migration and physical acceptance remain in progress.

## Context And Orientation

`infra/omada/compose.yml` runs the local controller with persistent Docker volumes and loopback
administration. `apps/web/lib/network/controller-http.ts` verifies HTTPS and supports a private CA
for local use. Production must use its trusted IP certificate without a Mac-only CA file/name.
`/api/jobs/network` resumes durable controller work behind `CRON_SECRET`. Supabase stores the
account/site mappings and encrypted site/operator credentials; retain `ENCRYPTION_KEY`.

## Plan Of Work

Inspect, install and verify the server first. Set up certificate challenge service, public HTTPS
and renewals. Export/migrate the controller through supported facilities or a validated recoverable
instance backup; verify identities before switching the app or AP. Add backup/job timers, verify
network/API/Inform/portal readback and then complete real guest acceptance.

## Concrete Steps

Use the already verified SSH host key and privately supplied credential; real connection details
and secrets are not recorded here. Inspect OS, memory, disk, containers, listeners and existing
network rules before installing. Validate production Compose/web-server configuration before
starting services. Run `npm run verify` from the repository root after application changes.

## Validation And Acceptance

- Public HTTPS validates against system trust for the IP itself; renewal/reload is tested.
- Controller storage survives a deliberate service restart, with a backup/recovery procedure.
- Existing account-site/AP identities and API/operator authentication match after migration.
- Inform URLs contain the public device address and the AP confirms connection in its exact site.
- Protected scheduled work runs without an open dashboard or the Mac running the controller.
- Expired/manual-cutoff devices lose real internet access; a database label or offline history is
  not proof. Public webhook acceptance remains a post-Vercel-deployment check.

## Idempotence And Recovery

Use persistent volumes, bounded logs and repeatable configuration. Back up before migration or
upgrades; preserve the old instance and encryption key for rollback. Do not reset APs, drop data,
remove volumes, alter unrelated services or replace the server's SSH access. Apply additive schema
changes only when necessary and authorized; never rewrite applied migrations.

## Artifacts And Notes

Keep backups and sensitive controller exports outside tracked repository/ref/log paths with
restricted permissions. Current upstream references: [IP certificates](https://letsencrypt.org/2026/03/11/shorter-certs-certbot),
[Omada migration](https://support.omadanetworks.com/en/document/13126/) and
[device ports](https://support.omadanetworks.com/en/document/13090/).

## Interfaces And Dependencies

The VPS supplies stable device TCP/UDP and verified HTTPS API/guest endpoints; Vercel supplies the
public Next.js app/webhook; Supabase supplies account/auth/entitlement persistence. Keep platform
and per-site secrets server-only. Mobile-money grants still require verified webhook proof and
vouchers retain atomic single-use reservation and fixed absolute deadlines.
