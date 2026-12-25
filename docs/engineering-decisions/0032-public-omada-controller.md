# A persistent public controller with IP-address HTTPS

Status: accepted, 25 December 2026. Extends ADR-0027, ADR-0028 and ADR-0031.

## Decision

Run the shared Omada instance on an owner-supplied persistent VPS, separately from the Vercel
Next.js deployment. A static public IP is an accepted controller address; the owner does not need
a controller hostname. Use a publicly trusted IP-SAN HTTPS certificate and automate its renewal
and Nginx reload. Let's Encrypt IP certificates are short-lived, so test renewal before acceptance.
Normal certificate validation stays enabled. Omit DNS SNI when the HTTPS target is an IP literal.

Nginx terminates public HTTPS and verifies the controller's private upstream certificate. Bind
native controller web listeners to loopback host ports; publish only the required device TCP/UDP
ports. Keep the controller's advertised Device Management host and generated account Inform URLs
on the public IP. Preserve the provider's monitoring and existing SSH access when configuring the
server firewall. Protect credentials from command arguments, repository files and diagnostic output.

Migrate with a clean recoverable instance snapshot and the exact source image digest/architecture.
Preserve controller identity, sites, platform API app, site/operator credentials and AP mappings;
verify these before switching HashiNet. Keep the prior snapshot and source volumes for rollback,
and avoid competing active copies. Source and target credentials must never be guessed, reset or
recreated merely to make an unverified device appear connected. Require a fresh target-controller
AP heartbeat, rather than the snapshot's historical connection state.

Vercel receives the public controller origin/inform address and existing server-only credentials;
it does not receive a Mac-only CA path or local TLS-name override. Retain `ENCRYPTION_KEY` and all
account/payment history. A protected VPS timer resumes `/api/jobs/network` independently of Vercel cron. Before sending
its bearer secret it checks a fresh HMAC proof bound to the application's trusted canonical HTTPS
origin; caller-controlled host headers cannot select that origin. This allows safe preconfiguration
of the future deployment URL without giving an unrelated endpoint the secret. Keep Preview on
separate Supabase/test credentials and deny shared-controller access or live payment keys there.
Public deployment and real guest/payment/expiry acceptance remain separate gates.

## Validation

Validate Compose and Nginx configuration, real IP TLS from the application transport, automated
certificate renewal/reload, preserved source/target identity, fresh AP connection and restart/
backup recovery. Run `npm run verify` after application changes. Do not infer physical internet
cutoff from an elapsed database deadline, a stale imported state or an offline client record.

References: [Let's Encrypt IP certificates](https://letsencrypt.org/2026/03/11/shorter-certs-certbot),
[container snapshot guidance](https://github.com/mbentley/docker-omada-controller#controller-backups)
and [Omada device ports](https://support.omadanetworks.com/en/document/13090/).
