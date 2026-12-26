# Owner logo and captive-portal composition

Status: accepted, 25 December 2026. Extends [ADR-0034](0034-branded-captive-portal-themes.md).

## Context

The first four portal choices changed colour and decoration but kept nearly the same layout. The
owner asked for visibly different designs and direct control of their own logo, text alignment,
guest action wording and button appearance. A captive browser can load the HashiNet portal before
it has general internet access, so a logo hosted on a separate public domain may not load.

## Decision

Keep the four theme IDs, but give each a different composition, spacing and type hierarchy. Share
the same voucher, package, checkout and status behavior across themes. Owners can upload a PNG,
JPEG or WebP logo of at most 500 KB, position it left, center or right, or hide the logo/mark. When
no image is uploaded, the editable short text mark remains the fallback. Owners can align copy
left, center or right; edit each guest action label; choose primary and secondary button fill/text
colours; choose square, soft or pill corners; and lay out the access choices in a row or stack.
The selected package price remains visible when the payment button label is customized.

Keep logo objects in private Supabase Storage under account-scoped immutable paths. The owner
upload and draft read routes require an active owner session. Public guest HTML receives a
same-origin image URL whose route verifies the account is active and the portal is published, then
serves only that portal's published logo. The upload route validates size and raster signature; it
does not accept SVG, custom HTML or scripts. The owner save RPC validates settings and keeps draft
and published fields separate. Publishing copies the complete setting snapshot and logo path.
Changing a draft logo must not change the published image.

An optional owner footer note is the only portal footer. Remove the fixed "WiFi access by HashiNet"
line from both preview and public page.

## Consequences

Existing portals retain their saved copy, colours and package visibility. Their CSS theme layout
can change when the app revision is deployed, so the owner should review the published page on a
phone. Uploaded logos add a same-origin image request and private Storage dependency. If image
retrieval fails, the page and access flows remain usable. Theme appearance and owner wording cannot
change payment proof, voucher single use, device verification or controller authorization.
