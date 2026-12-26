# Guest portal addresses follow the site environment

Status: accepted, 24 December 2026. Extends ADR-0025 and ADR-0027.

## Decision

Use one origin resolver for owner portal links, Omada external-portal settings and development
asset origins. `NEXT_PUBLIC_SITE_URL` is the site base, without a path or credentials. For a
localhost/loopback site, replace only the hostname with the machine's active physical LAN IPv4,
preserving the local scheme and port. Exclude loopback, virtual bridges and VPN interfaces from
automatic selection. Absence of a usable LAN address is an actionable configuration failure;
never advertise localhost to WiFi guests.

For a public deployment, preserve the configured public HTTPS site origin. On Vercel, when the
site value is absent or still local, use `VERCEL_PROJECT_PRODUCTION_URL` for production and
`VERCEL_URL` for previews, adding HTTPS. A configured custom public site origin takes priority.
The account's existing public portal ID remains `/wifi/<portal-id>` in every environment. Do not
derive this routing from untrusted request Host headers. Remove `OMADA_PORTAL_ORIGIN`; it is not
a second override or legacy fallback.

The Omada controller has a separate device endpoint. A local controller reached on loopback uses
the detected LAN host; a remote controller uses platform `OMADA_INFORM_HOST`. Never substitute
the Vercel website hostname for the controller. Use supported global settings to enable/update
Device Management and require readback. Preserve the controller-generated account Inform URL.

Persist `portal_applied_url` only after controller policy/WLAN readback and AP connection are
confirmed. A protected worker compares the desired URL with that last confirmed value and queues
sync for already-adopted APs when it changes. Clear the readiness timestamp before changing a
policy and restore it only after confirmation. Existing account leases and active-job uniqueness
prevent overlapping changes; this reconciliation never starts adoption or extends guest access.

The local dev launcher checks for LAN origin changes and restarts Next.js to refresh its explicit
allowed development origins. Set `HASHINET_DEV_NETWORK_JOBS=0` locally while a deployed scheduler
shares the database and controller. Omada has one external
portal URL per SSID, so two environments must not reconcile it to different origins.
The local controller publishes HTTP portal port 8088 and HTTPS portal port 8843 to the LAN;
HTTPS administration on 8043 stays bound to loopback. Preserve controller volumes and adoption
when changing published ports. Production requires stable controller routing, trusted HTTPS and
a production scheduler independently of the Vercel web deployment.

## Validation

Cover local NIC selection/address changes, Vercel production/preview/custom origins, unsafe URL
rejection, existing-portal origin refresh and global Device Management readback with offline tests.
Apply the additive migration without rewriting history. Verify the running owner link, published
guest page, LAN portal ports, controller external URL/allowlist and retained AP adoption. Full
WiFi-client redirection, authorization and expiry remain their own physical acceptance journey.

References: [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables),
[Omada controller ports](https://support.omadanetworks.com/en/document/13090/), and the installed
Next.js `allowedDevOrigins` guide.
