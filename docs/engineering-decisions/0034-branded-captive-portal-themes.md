# Branded captive portal themes and automatic device lookup

Status: accepted, 25 December 2026. Extends ADR-0008 and the owner portal workflow.

## Decision

Offer four bundled, account-selectable captive portal themes: New Year, Coastline, Night Market and
Hearth. Hearth is the default for existing accounts. The owner may edit a short text brand mark,
eyebrow, welcome copy, announcement, support phone, footer note, background/action colours and
package visibility. Store draft and published values separately. Saving a draft never changes the
public page; publishing atomically copies a complete snapshot. Only an account owner can write it.

Use local CSS decoration and self-hosted fonts. Do not fetch theme assets from an external host while
the guest has only captive-network access. Never accept custom scripts or HTML from owners. Keep
voucher redemption and mobile-money proof/controller authorization separate from appearance.

Omada's redirect may arrive before its controller client list reflects the device. Retry the
controller-verified lookup for a bounded period in the guest browser. Redirect MAC/IP values are
hints, never ownership proof; issue a sealed connection ticket only after exact account/site/AP/SSID
and live-client matching. Until that ticket is ready, show the identification status without voucher
or package actions. Let guests request a fresh controller lookup from the same page while checking
or after the bounded automatic lookup ends. The retry never grants access without a verified match.

## Consequences

The updated Hearth style refreshes existing published pages on rollout, but their copy, colours,
package setting and guest access rules remain. Adding a theme requires a new allowed ID, a bundled
CSS treatment and a matching database constraint/migration. Existing portals stay usable while the
new schema is deployed before application code.
