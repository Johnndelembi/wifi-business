# Local AP and guest acceptance

The pilot hardware is EAP110-Outdoor EU V3.20 with official firmware 5.1.38 Build 20261203.
The local controller is Omada Software Controller 6.3.0.112 in Kiri. Keep its persistent volumes.

## Prepare the backend

1. Populate `apps/web/.env.local` from its example. The owner console stays on
   `http://localhost:3006`; guest links automatically replace localhost with the machine LAN address.
   Keep the Mac and AP on the same router. Local controller device routing also uses the detected
   LAN host; a remote controller needs its own stable `OMADA_INFORM_HOST`.
2. Enable controller **System Settings → Device Management** with the reachable host. HashiNet
   reads the actual account-site Inform URL through Open API and confirms the platform device host.
   The direct flow no longer calls Device Key cloud lookup. Cloud Access is a separate controller
   service, not something Vercel deployment automatically enables. Preserve the complete URL.
3. The controller application uses Client Credentials and needs permission to create sites and
   manage APs for current and future account sites. Store its client ID, secret and controller ID
   server-side. HashiNet creates its own site-scoped Hotspot Operators; no manual operator `.env`
   credentials are needed. A local self-signed controller requires its trusted CA file and actual
   certificate DNS name. Do not disable TLS verification.
4. Run `npm run db:deploy`. It verifies the configured Supabase project, preserves migration history
   and applies missing migrations transactionally. Do not reset a hosted database.
5. Run `npm run verify`. For isolated database tests, provide `TEST_DATABASE_URL` pointing to a
   loopback PostgreSQL database named `hashinet_test`, then run `npm run test:database`. This test
   destroys only that disposable database's test schemas and uses invented fixtures.
6. Owners and agents both use the enabled Email provider. Owners create agents with name, email
   and initial password. Agent identities are server-confirmed; this workflow sends no invitation
   or SMS and requires no Phone provider (ADR-0026).
7. Run `npm run dev`; by default the local process resumes durable network and guest-authorization
   work every 15 seconds, reconciles changed guest addresses and queues fresh AP/client observations.
   Set `HASHINET_DEV_NETWORK_JOBS=0` in `.env.local` when a deployed scheduler shares the database
   and controller: both workers would alternate the controller's single external-portal URL between
   local and deployed origins. The background route requires the private `CRON_SECRET` bearer token.

## Owner and AP

1. Sign up or sign in as the owner. Create an active package with price, duration and optional speed
   or data limit. In **Captive portal**, save a draft, preview it, and deliberately publish it.
2. Connect the AP to power and the same router. In **Access points**, enter its sticker serial,
   optional MAC, friendly name and guest SSID. Registration starts account-scoped discovery work.
   It does not reset, upgrade or adopt a device automatically from sticker identifiers.
3. Under **Connect access point**, copy the complete controller-generated Inform URL. Sign in to
   the AP's management page; create an admin login if this is its first setup. Open **System →
   Controller Settings → Controller Inform URL**, paste and save the URL. Return to HashiNet,
   confirm it was saved and choose **Check connection**. If the AP omits its serial, add the optional
   sticker MAC. If prompted for adoption authentication, enter the AP admin login only in HashiNet's
   protected setup form; never paste it into chat. HashiNet encrypts and later removes those values.
   A successful adoption result plus matching non-Pending site inventory establishes the binding.
4. A previous controller registration may need deliberate release by its administrator. HashiNet
   surfaces that condition instead of moving or forgetting someone else's AP. Do not retry by
   guessing local passwords or changing another tenant's mapping.
5. Confirm **Connected** and **Guest portal: Controller configured**. These are separate facts.
   SSID setup is restricted to the validated EAP110 family. A saved row is not successful setup.
6. In **Firmware**, request a check. Install only a compatible version reported by the controller,
   with explicit confirmation. Wait for the AP to reconnect and report that exact version.

## Agent and guest

1. The owner creates an invented test agent with an email and password. Check that the agent
   can only create vouchers and inspect their own vouchers. Pause/restore access as the owner.
2. Generate a voucher with package and quantity only. Check six numeric digits, copying and printing.
   Keep codes private; do not paste them in logs, issues or screenshots.
3. Connect a guest device to the configured SSID. Verify it has no internet before authorization and
   that the AP's redirect opens `/wifi/<portal-id>` with fresh device, AP, site and SSID context.
   Voucher and package actions appear after the controller identifies the guest. If redirect fields
   are incomplete, the backend can recover an exact active client using the supplied MAC or its LAN
   request IP; it never chooses an arbitrary client. If identification fails, keep the device on the
   guest SSID and choose **Check device again**.
   Submission stays disabled until the controller identifies it. A manually opened owner-machine
   preview is not a guest connection. Public NAT requires the AP's redirect metadata.
   Before comparing local and deployed results, confirm which origin the controller's external
   portal currently targets. One SSID has one target; manual navigation to the other origin lacks
   the controller's redirect fields. Keep local unattended jobs disabled while the deployed
   scheduler owns the shared controller.
4. Redeem one unused code. Wait for controller confirmation, then verify internet access. Attempt
   the same code on a second device: it must fail. Confirm expiry stops access and the code stays
   used. Controller timeout retries must retain the same device and absolute expiry.
   Disable mobile data during the expiry check so cellular fallback cannot look like WiFi access.
   Confirm the owner list shows controller-confirmed cutoff, rather than only an elapsed deadline.
   Use **Unauthenticate** on the current device session to test an owner-requested cutoff as well.
   Reconnect using a new valid entitlement, then verify delayed old expiry work does not stop it.
5. Separately test online checkout using a **test** NuruPay key and matching webhook secret through
   a reachable HTTPS endpoint. Do not initiate a collection while using a live key for development.
   A signed successful webhook must match the order before authorization. Polling, failed events
   and manual payment flags must not grant internet. Localhost alone cannot receive NuruPay events.
6. Compare owner transactions, voucher inventory, connected-device refresh and regular-guest history
   to confirmed records. Test collections stay separate from live income.
7. In **Device binding**, save a test device's current WiFi MAC/IP, package and your connected AP.
   Saving must grant no access. Choose **Authorize package** deliberately; the backend must find
   that exact live client before connecting it. Confirm expiry and Unaunthenticate behave the same
   as other package access. These manual grants must not create a payment or voucher sale.

## Recovery and deployment

Failed jobs show sanitized messages and can be retried from the AP page. A running job's lease
expires after five minutes. Never clear a voucher reservation to solve an ambiguous controller
response: reconcile the original device and deadline. Preserve the encryption key and controller
backup. Keep all real credentials and device identifiers out of repository files and logs.

The guest link always uses `/wifi/<portal-id>` on the resolved site origin. A local DHCP change
refreshes the dev server's allowed origins and queues controller policy reconciliation. The HTTP
portal port 8088 and HTTPS portal port 8843 must be reachable by clients; HTTPS administration
8043 stays loopback-only in the local Compose configuration.

The future public app and webhook use `https://wifi-business.vercel.app`. Before deploying, configure
Supabase Auth origins/passkeys, public HTTPS, a persistent reachable controller with the required
TCP/UDP device ports, the public site URL, matching webhook signing secret, and a scheduler
calling `/api/jobs/network` with `Authorization: Bearer <CRON_SECRET>`. The current `vercel.json`
does not schedule jobs; choose a scheduler interval suitable for the hosting plan. Vercel does not
replace the Omada controller runtime.

References: [TP-Link Open API](https://support.omadanetworks.com/en/document/139218/),
[external portal API](https://support.omadanetworks.com/nordic/document/132060/),
[device onboarding](https://support.omadanetworks.com/en/document/13223/),
[controller ports](https://support.omadanetworks.com/en/document/13090/).
