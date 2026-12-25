# NuruPay webhook endpoint

HashiNet uses one server endpoint for all NuruPay events. Local development remains on localhost;
deployment is a separate step.

| Environment | Endpoint |
| --- | --- |
| Local development | `http://localhost:3006/api/webhooks/nurupay` |
| Planned production | `https://wifi-business.vercel.app/api/webhooks/nurupay` |

`GET` returns a small endpoint description for checking the route. Provider deliveries use `POST`.
The route does not require an owner sign-in and bypasses Supabase user-session refresh. An unsigned
POST is refused; a browser GET does not verify the signing secret or database readiness.

## Dashboard setup after deployment

1. Deploy the Next.js app and confirm the production endpoint is reachable over HTTPS without a
   redirect or Vercel deployment-protection challenge. No deployment was made while adding this
   endpoint.
2. In NuruPay, open **Developers → Webhooks** in the intended mode. Add
   `https://wifi-business.vercel.app/api/webhooks/nurupay` and select **All events**. The currently
   documented events are `collection.succeeded`, `collection.failed` and `collection.expired`.
3. Save the endpoint's signing secret as server-only `NURUPAY_WEBHOOK_SECRET`. Use the dashboard
   secret beginning `whsec_`, not the API key. Never put either secret in a `NEXT_PUBLIC_` variable.
4. Set server-only `NURUPAY_API_KEY` for the same merchant and mode, and configure
   `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` for the intended HashiNet database. Existing
   migrations provide `apply_nurupay_webhook`; this handler change needs no new migration.
5. Restart the local server after changing `.env.local`; redeploy after changing production
   environment variables. Test and live webhook configurations have separate signing secrets.
   A deployment accepts only the mode of its configured API key.

NuruPay cannot deliver directly to localhost. Until public deployment, use the offline tests and
the local route checks below. Keep `NEXT_PUBLIC_SITE_URL=http://localhost:3006` during local work;
use `https://wifi-business.vercel.app` for production.

## Delivery behavior

HashiNet verifies HMAC-SHA256 against the original request bytes, uses a constant-time comparison
and enforces a five-minute timestamp tolerance. The signed envelope mode must match the server
API-key mode. Collection status must match its event type. The request body is limited to 64 KiB,
including streamed bodies without a declared content length.

Matched collection events are passed to the existing database transaction, which deduplicates event
IDs, validates the reference, collection, amount, currency and mode, and writes the final payment
state. A successful payment creates a pending controller authorization in that same transaction.
Failed and expired collections never schedule access. Conflicting final payment outcomes are
rejected by the database; do not replace webhook proof with a provider status read.

The handler acknowledges durable storage before controller work. Storage calls share a six-second
timeout; failures return `503` so NuruPay can retry. After the response, Next.js `after` attempts
Omada authorization. Online status still requires controller confirmation. The pending database
authorization survives a failed attempt, and the authenticated guest payment-status workflow can
retry it. `after` is not a durable queue; unattended controller retries remain part of the network
integration work.

Valid signed events for unsupported future types, unrelated orders or missing local payments are
acknowledged with `{ "received": true, "ignored": true }` and have no payment or device effects.
Matched events return `{ "received": true }`. These ignored events are not stored as HashiNet
payment proof. Invalid signatures/envelopes return `401`; invalid collection values return `400`;
oversized requests return `413`; missing server configuration or storage failures return `503`.

Voucher codes use their separate single-use entitlement under ADR-0024. This endpoint does not
require a payment webhook for a staff-issued voucher or manufacture voucher batches from payments.

## Local verification

```bash
npm test
npm run verify
curl http://localhost:3006/api/webhooks/nurupay
curl -X POST http://localhost:3006/api/webhooks/nurupay -H 'Content-Type: application/json' -d '{}'
```

The GET describes the endpoint. The unsigned POST returns `401` when local server credentials are
configured. The offline tests cover all three collection outcomes, original UTF-8 bytes, timestamp
tolerance, test/live separation, unrelated events, invalid values, storage failures and body limits.
They use invented secrets and never call NuruPay or the hosted database. `npm run verify` includes
these tests and the production build.

The local HTTP handler was also checked with an unsigned request (`401`) and a correctly signed
unsupported no-op fixture (`200`, ignored). No live collection was created or database row changed.
Real provider delivery, production configuration and paid-to-online hardware acceptance remain
deployment checks.

Reference: [NuruPay webhook documentation](https://docs.nurupay.io/docs/webhooks), supplied by the
owner on 22 December 2026; the installed Next.js version's `after` and Route Handler guides.
