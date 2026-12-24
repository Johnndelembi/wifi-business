# HashiNet owns Omada controller adoption

Status: central-controller boundary accepted. AP inputs/bootstrap updated by
[ADR-0027](0027-direct-inform-ap-onboarding.md), 23 December 2026.
The following context records the initial investigation; use ADR-0027 for current setup.

## Context

The owner uses an Omada EAP110 and wants to add it by entering Serial Number and Device Key inside
HashiNet. The owner does not have, and should not need to operate, an Omada controller account.
HashiNet must own the central controller service and associate adopted devices with their HashiNet
accounts.

TP-Link's [inform URL guidance](https://community.tp-link.com/en/business/threads/topic/802898)
describes controller discovery. Later verification confirmed the installed Software Controller also
supplies an account-site Inform URL through its supported Open API; see ADR-0027. The
`omadacId` value identifies a controller, not a per-device secret. A previously used platform's URL
does not establish a HashiNet device-key protocol.

The current Kiri Software Controller 6.3.0.112 reports `configured: false`; its management UI binds
to localhost. It is not a production controller endpoint that customer APs can reach. The EAP110
hardware revision, firmware support and exact meaning of Device Key remain unverified.

## Decision

- HashiNet owns a central, reachable Omada controller. Owners register Serial Number and Device Key
  in HashiNet and do not supply their own controller credentials.
- Use only a supported controller API and the correct device adoption protocol. Do not infer
  successful adoption from form submission or invent an HTTP endpoint that pretends to be an Omada
  controller.
- Keep controller ID and network routing separate from per-device registration credentials. Do not
  generate a random per-device `omadacId`.
- Keep the Device Key encrypted at rest and out of owner reads, URLs, deployment settings and logs.
  Verify its role against the selected controller and AP firmware before sending it to the
  controller.
- A controller-confirmed adoption and account/site mapping are required before reporting the AP
  connected or authorizing guest internet access.
- Confirm hardware revision and firmware before selecting a production controller version. Do not
  reset, upgrade or take over an AP automatically.

## Consequences

Next.js/Supabase own the account and AP registration; the Omada service owns device discovery,
adoption, configuration and live state. The owner registration form and encrypted AP record exist,
but the controller integration is not complete. The Kiri controller requires initial setup and a
publicly reachable device path before it can serve customer APs.

Sources: [TP-Link Inform URL guide](https://community.tp-link.com/en/business/threads/topic/802898),
[Omada EAP110 support](https://www.tp-link.com/en/support/download/eap110/), and
[Omada Software Controller guide](https://static.tp-link.com/upload/manual/2025/202506/20250620/1910013169_Omada%20EAP_Software%20UG_REV5.1.0.pdf).
