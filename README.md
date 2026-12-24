# HashiNet

HashiNet gives an account owner one place to manage WiFi access and voucher sales. Owners sign up
with email and password, can keep a passkey, and can create voucher-agent logins with an
email and password. Agents have a voucher desk scoped to their own sales.

The approved owner workspace includes packages, voucher generation and printing, transaction filters
and CSV export, agents, guest/session history, portal draft/publish, AP onboarding and firmware
operations. Guests redeem six-digit single-use codes or buy through mobile money. Only a verified
successful webhook proves an online purchase; both access paths require controller confirmation.
Owners can save device bindings (MAC/IP/package/AP), then explicitly authorize a package without
recording a sale. Connected devices includes signal/presence observations and an Unauthenticate
action. Expiry and owner cutoff use durable controller-confirmed revocation.
Direct AP adoption, guest-policy readback and LAN guest-page reachability are confirmed on the
pilot. The owner confirmed voucher use; controller cutoff of the expired session is verified.
The owner deferred the real-phone expiry check. Payment and binding hardware acceptance remain.
Supabase Auth/Postgres and one server-side NuruPay merchant key provide the account/payment base.

## Development

Requirements: Node.js and npm 11.12.1 (pinned in `package.json`). For local Supabase services,
install the [Supabase CLI](https://supabase.com/docs/guides/cli) and Docker.

```bash
npm ci
cp apps/web/.env.example apps/web/.env.local
# Fill the Supabase URL, publishable key, secret key, site URL and NuruPay secrets.
npm run dev
```

The web app runs at `http://localhost:3006`. Owners sign up at `/sign-up`. The server uses the
Supabase project configured in `apps/web/.env.local`.

With Kiri/Docker running, `npm run omada:up` starts the local Omada controller. Open
`https://localhost:8043` for initial controller setup. See [the controller guide](infra/omada/README.md)
for persistent storage, network reachability and EAP110 compatibility requirements.

For local Supabase, run `supabase start` and apply migrations with `supabase db reset`. For hosted
Supabase, set `SUPABASE_DB_URL` to the intended project's connection string (IPv4 **session** pooler
when needed) and run `npm run db:deploy`. Existing migration history and data are preserved. Supply
`SUPABASE_DB_CA_CERT_FILE` if the database needs an explicit trusted CA bundle; certificate and
hostname checks remain enabled. The local NuruPay endpoint is
`http://localhost:3006/api/webhooks/nurupay`. After deployment, register
`https://hashinet.vercel.app/api/webhooks/nurupay` for **All events** and save its `whsec_…` signing
secret as server-only `NURUPAY_WEBHOOK_SECRET`. See [the webhook runbook](docs/runbooks/nurupay-webhooks.md).
Never place `SUPABASE_SECRET_KEY`, AP admin credentials or NuruPay keys in browser code.

## Repository map

- `apps/web`: Next.js app, server routes, Supabase clients and server-only integrations.
- `supabase/migrations`: account schema, RLS policies and database workflows.
- `infra/omada`: local Omada Software Controller and setup instructions.
- `docs/exec-plans/active/supabase-and-omada.md`: remaining product build plan.
- `docs/engineering-decisions`: settled architecture and product decisions.

Run `npm run verify` for formatting, lint, unused-code checks, typechecking, offline payment,
controller and voucher tests, and the production build. `npm test` runs offline contracts alone.
`TEST_DATABASE_URL=postgresql://...@127.0.0.1:55439/hashinet_test npm run test:database` tests all
migrations, RLS and concurrent single-use redemption in a **disposable** database. CI runs both gates.

`npm run dev` also resumes durable controller/guest work every 15 seconds using `CRON_SECRET`.
Keep `NEXT_PUBLIC_SITE_URL=http://localhost:3006` locally: guest links automatically use the
machine LAN address. Production uses the configured public site URL or Vercel's canonical domain. Follow [local AP acceptance](docs/runbooks/local-ap-acceptance.md).
The Vercel app will still need a persistent reachable Omada service and a production job scheduler.

The root `next` dependency supports Forkrail's framework detection from the repository root. Knip
keeps that deployment dependency explicitly. Run `npm run verify` before deployment. Live AP setup
requires a reachable, configured central Omada controller and verified EAP110 compatibility.

## Licence

[Functional Source License 1.1, Apache 2.0 future licence](LICENSE.md) (FSL-1.1-ALv2).

Developed and maintained by **Shikome Technology Limited** ([@hashikome](https://github.com/hashikome)).
