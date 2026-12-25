# Local HashiNet Omada controller

This runs TP-Link's Omada Software Controller in Kiri/Docker. It is a new dependency for Omada AP
adoption, separate from the Next.js application and its Supabase account database.

For a public VPS with an IP-address certificate, see the [production profile](production/README.md).

The image is packaged by the community maintainer
[mbentley](https://github.com/mbentley/docker-omada-controller), not published by TP-Link.
Version `6.3.0.112` is pinned for initial compatibility assessment: the maintainer documents firmware
requirements that can prevent older devices from upgrading to 6.4. This is not a claim that the
pilot hardware beyond the verified EAP110-Outdoor EU V3.20/5.1.38 combination is supported.

## Start and configure

For a local controller, set `OMADA_CONTROLLER_ORIGIN=https://127.0.0.1:8043` in
`apps/web/.env.local`. The start command refuses to start a local copy when HashiNet is configured
for a remote controller, preventing an accidental competing instance after migration.

```bash
npm run omada:up
docker compose -f infra/omada/compose.yml ps
```

Initial startup can take several minutes in a busy Kiri VM. The container has a 2 GB memory limit,
a 1 GB Java heap and a ten-minute health-check startup grace. Wait for `docker compose ps` to show
healthy before continuing.

Open `https://localhost:8043`. The local controller uses a self-signed certificate during setup.
Create the controller administrator in the setup wizard and store those credentials in your
password manager. They are separate from HashiNet owner and voucher-agent accounts.

HTTPS administration on 8043 binds only to localhost. Guest portal ports 8088/8843 and device
ports are published on the Docker host for
local testing. Kiri runs containers in a VM, so this is not a public endpoint customer APs can use.
Do not paste `localhost`, a container address, or another platform's inform URL into an AP.

HashiNet reads each account's real Inform URL from Omada's supported site URL API. Configure the
Device Management hostname/IP centrally. A loopback controller uses the automatically detected LAN
host; remote controllers use the configured `OMADA_INFORM_HOST`. The worker updates and verifies
that host through the supported controller settings API.
Owners copy the complete generated URL; do not build it manually or replace its identifiers.

The owner flow registers a serial and optional MAC, then guides AP login and Inform URL setup.
Direct adoption uses the AP admin login when needed, encrypted server-side until controller
confirmation. A Pending discovery entry does not establish account ownership. The old Device Key
cloud-import runtime is removed (ADR-0027); its prior encrypted data is privately archived by the
new migration. Sticker onboarding and timed guest access still need physical acceptance.

## Storage and lifecycle

`hashinet-omada-data` stores the controller configuration and embedded MongoDB. `hashinet-omada-logs`
stores controller logs. Neither uses the Supabase database or the old HashiNet PostgreSQL volume.

```bash
docker compose -f infra/omada/compose.yml stop
docker compose -f infra/omada/compose.yml start
```

Allow the controller 60 seconds to stop cleanly. Do not run `down --volumes`: that removes the
controller's configuration. Take a controller backup before upgrades and follow the image
maintainer's version-specific instructions.

## Acceptance and limits

The local controller is configured; the app's platform API credential is installed server-side.
Trusted HTTPS/API access, guest profile readback and automatic site-scoped Hotspot Operator login
were verified with temporary fixtures. The prior pilot AP firmware/adoption was confirmed manually;
its current pending discovery entry is not a connected account AP. Follow
[local AP acceptance](../../docs/runbooks/local-ap-acceptance.md) for deliberate reset, sticker
registration, SSID/guest access and expiry. Starting the container never resets or flashes an AP.

The app creates account sites and operators automatically. Keep platform credentials server-side,
retain `ENCRYPTION_KEY`, and trust the local controller CA using `OMADA_CA_CERT_FILE` plus its actual
certificate DNS name in `OMADA_TLS_SERVER_NAME`. Public deployment still needs persistent controller
hosting, reachable device ports, trusted HTTPS, the public guest origin and a worker scheduler.

## Local DNS override

`npm run omada:up` also reads an optional, git-ignored `.local/omada-network.json` Compose override.
For a Kiri DNS forwarding failure, use a resolver reachable from inside the VM/container. During
local acceptance, direct public resolvers timed out but the Mac's router resolver worked. Apply a
DNS override only to `hashinet-omada-controller`, then run the command again; persistent volumes
and TLS verification stay in place. Do not store private router addresses in tracked Compose files.
If the router changes, update that local override. Ordinary `docker compose ... stop` preserves it.

The former Device Key flow returned `-7124` when its cloud onboarding service did not respond. Inspect DNS and timeout
errors in controller logs without copying credentials or device identifiers. `-1501` is the
controller's cloud-busy message. Neither failure establishes a serial/key mismatch. A connected
cloud control channel does not demonstrate that every outbound cloud API request works.
