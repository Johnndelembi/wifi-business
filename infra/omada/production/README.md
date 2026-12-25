# Public Omada controller

This profile runs the shared controller on a persistent Linux/x86_64 VPS. It does not run on
Vercel. The server needs a stable public IPv4, Docker/Compose, Nginx, Python and Certbot 5.4 or
newer. The validated installation uses Certbot 5.12.1 in `/opt/hashinet/certbot`.

The default resource limits fit a small 2 GB pilot with 2 GB host swap and a 768 MB Java heap.
Measure memory, swap and restart counts before increasing load; a larger production host gives
more headroom. Keep the controller version/image digest explicit and handle upgrades separately
from migration. The controller image is community packaging, not a TP-Link image.

## Layout and network

Copy this directory to `/opt/hashinet/omada` on the server. Set `OMADA_IMAGE` in its root-only
`.env` to the source controller's inspected image digest. Data and logs bind to
`/var/lib/hashinet/omada/data` and `/var/lib/hashinet/omada/logs`; backups belong in a restricted
directory outside the repository.

Nginx serves trusted public IP HTTPS on 443, native-compatible management/firmware HTTPS on 8043,
HTTP guest portal on 8088 and HTTPS guest portal on 8843. Docker web listeners are loopback-only
on 18043, 18088 and 18843. Device traffic reaches UDP 29810 and TCP 29811–29817 directly.
TCP 8044 is needed for ES upgrades on 6.3 and all device upgrades on 6.4; assess that separately
when changing the supported controller/device versions. This AP profile does not publish OLT,
mobile-app discovery or database ports.

Preserve SSH and existing provider monitoring when enabling a firewall. Docker published ports
also affect packet filtering; do not assume a host firewall hides a published container port.

## IP HTTPS

1. Serve `/.well-known/acme-challenge/` on public port 80 from `/var/www/hashinet-acme` and verify
   it externally. Keep that directory readable by Nginx, separate from private controller data.
2. With a compatible Certbot, request a staging IP certificate, then a production certificate:

   ```bash
   /opt/hashinet/certbot/bin/certbot certonly \
     --non-interactive --agree-tos --register-unsafely-without-email \
     --preferred-profile shortlived --webroot --webroot-path /var/www/hashinet-acme \
     --ip-address <public-ip> --cert-name <public-ip> --key-type rsa --rsa-key-size 2048
   ```

3. Copy the source controller's public CA certificate to `/etc/hashinet/omada/upstream-ca.pem`.
   Render `nginx.conf.template` into `/etc/nginx/conf.d/hashinet-omada.conf`, replacing the IP and
   actual private upstream certificate DNS-name placeholders. Do not disable upstream verification.
4. Test with `nginx -t`, reload, and validate the public IP with the app's normal HTTPS transport.
   No custom CA or TLS-name override is needed in the Vercel app for this public endpoint.
5. Install the certificate service/timer in `/etc/systemd/system`, reload systemd and enable
   `hashinet-certbot.timer`. Test the complete renewal path with
   `certbot renew --dry-run --run-deploy-hooks`. Certificates last about six days; renewal and
   Nginx reload must stay automated.

## Move an existing instance

Take a clean rollback snapshot outside the repository before changing configuration:

```bash
python3 infra/omada/production/backup-instance.py --destination <private-backup-directory>
```

This stops the controller cleanly, snapshots its data/logs and restarts it. Preserve the archive
and its source image digest. Pause the local Next.js worker before changing the advertised host,
otherwise it can reconcile the controller back to the old LAN address. Apply/read back the public
Device Management host through the supported API, then take a final snapshot with `--keep-stopped`.
If snapshot creation fails, the script restarts the source automatically.

Transfer the final archive over authenticated SSH, compare its checksum, and restore only into an
empty target data directory. Preserve file ownership and source volumes. Start the target with:

```bash
docker compose -f /opt/hashinet/omada/compose.yml --env-file /opt/hashinet/omada/.env up -d
```

Compare exact controller/site/AP identities and test platform/operator authentication before
switching the app. Verify a fresh AP heartbeat on the target; an imported Connected state is not
enough. Keep the source stopped and its volumes/snapshots intact. Do not reset or forget APs.

## Application and Vercel

Set the public `OMADA_CONTROLLER_ORIGIN=https://<public-ip>` and `OMADA_INFORM_HOST=<public-ip>`.
Keep the verified controller/app credentials and `ENCRYPTION_KEY`. Remove the local-only
`OMADA_CA_CERT_FILE` and `OMADA_TLS_SERVER_NAME` overrides from the app's remote-controller
configuration. Local `NEXT_PUBLIC_SITE_URL` remains localhost; production uses the deployed HTTPS
site origin. Restart the development runner after changing its environment.

The VPS timer can be prepared for the intended production origin before deployment. It sends no
bearer credential until that endpoint proves knowledge of the shared secret for the exact canonical
origin. Install `run-network-jobs.py` with its service/timer and create the root-only environment
file `/etc/hashinet/network-jobs.env` with mode 600. Keep the secret out of arguments and logs:

```text
HASHINET_APP_ORIGIN=https://your-deployment.example
CRON_SECRET=the-existing-server-only-secret
```

Enable `hashinet-network-jobs.timer`; before deployment a failed proof is expected, and no secret
is sent. After deployment, start the service once and confirm processing. Before
sending its bearer credential, the client sends a random challenge without the secret and checks
the endpoint's HMAC proof bound to its configured canonical origin. The site must resolve that
origin to exactly the same HTTPS origin configured in `HASHINET_APP_ORIGIN`. Vercel preview
deployments do not issue proofs; for a non-Vercel deployment, explicitly set the server-only
`SCHEDULER_PROOF_ORIGIN` to the same public origin. The client uses standard HTTPS validation and
refuses redirects on both requests. This is an additional check, not a replacement for verifying
control of the domain: another installation configured with the same origin and secret could
still answer a relayed challenge.
Stop local workers sharing the production database before enabling public scheduling, or align
their canonical site URL with production; competing local/public portal origins must not alternate
the AP policy. Use separate data/sites for independent development environments.

Complete provider-delivered webhook, voucher, expiry and manual-cutoff acceptance after the
website is deployed.
