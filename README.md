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
pilot. The owner confirmed voucher use, but later reported internet access after expiry while the
AP was disconnected from its controller. An inactive historical client is not cutoff proof;
restoring the AP connection and confirming real-device expiry remain open. Payment and binding
hardware acceptance remain.
Supabase Auth/Postgres and one server-side NuruPay merchant key provide the account/payment base.

## Development

Requirements: Node.js 26 and npm 11.12.1 (pinned in `package.json`). For local Supabase services,
install the [Supabase CLI](https://supabase.com/docs/guides/cli) and Docker.

```bash
npm ci
cp apps/web/.env.example apps/web/.env.local
# Fill the Supabase URL, publishable key, secret key, site URL and NuruPay secrets.
npm run dev
```

The web app runs at `http://localhost:3006`. Owners sign up at `/sign-up`. The server uses the
Supabase project configured in `apps/web/.env.local`.

For stable hardware acceptance without development reloads, run `npm run build`, then
`npm run preview`. This also listens on port 3006 and resumes durable jobs every 15 seconds,
but does not watch files or restart the server when the LAN address changes. Rebuild/restart it
after code changes. Use `npm run dev` when actively editing the app.

With Kiri/Docker running, `npm run omada:up` starts the local Omada controller. Open
`https://localhost:8043` for initial controller setup. See [the controller guide](infra/omada/README.md)
for persistent storage, network reachability and EAP110 compatibility requirements.

For local Supabase, run `supabase start` and apply migrations with `supabase db reset`. For hosted
Supabase, set `SUPABASE_DB_URL` to the intended project's connection string (IPv4 **session** pooler
when needed) and run `npm run db:deploy`. Existing migration history and data are preserved. Supply
`SUPABASE_DB_CA_CERT_FILE` if the database needs an explicit trusted CA bundle; certificate and
hostname checks remain enabled. The local NuruPay endpoint is
`http://localhost:3006/api/webhooks/nurupay`. After deployment, register
`https://wifi-business.vercel.app/api/webhooks/nurupay` for **All events** and save its `whsec_…` signing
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

## Vercel deployment settings

Select **Next.js** and **Root Directory** `apps/web`. Enable access to files outside that directory
for the root npm workspace/lockfile. Use `npm ci`, `npm run build` and the default Next.js output.
Node.js 26 is declared in both package manifests. `apps/web/vercel.json` supplies app-root framework
configuration. See [Vercel's monorepo setup](https://vercel.com/docs/monorepos).

Add these existing values to **Production** environment variables; never regenerate the encryption
key or scheduler secret during deployment:

| Variables | Production value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Existing Supabase project values |
| `NEXT_PUBLIC_SITE_URL` | `https://wifi-business.vercel.app` or your final HTTPS domain |
| `ENCRYPTION_KEY` | Existing encryption key; changing it loses access to encrypted records |
| `NURUPAY_API_KEY`, `NURUPAY_WEBHOOK_SECRET` | Shared merchant key and deployed endpoint signing secret |
| `OMADA_CONTROLLER_ORIGIN`, `OMADA_INFORM_HOST` | Public controller HTTPS origin and bare public IP/hostname |
| `OMADA_CONTROLLER_ID`, `OMADA_CLIENT_ID`, `OMADA_CLIENT_SECRET` | Existing public controller application credentials |
| `CRON_SECRET` | Existing secret shared with the VPS scheduler |

Omit local CA paths, TLS-name overrides and `SUPABASE_DB_URL` from Vercel. Database deployment is
an operator command, `npm run db:deploy`, rather than a web build step. Guest URLs automatically
use the production domain and retain `/wifi/<portal-id>`; localhost uses the machine LAN address.
The controller stays on the VPS. Its minute-by-minute job timer works independently of Vercel cron,
verifies the deployment using a fresh challenge before sending credentials, and begins processing
once the deployed app has the matching `CRON_SECRET`. See [the VPS guide](infra/omada/production/README.md).

There are also one-time provider settings that environment variables cannot configure:

1. In Supabase Auth, set Site URL to the production origin and allow its `/auth/callback` URL.
   Configure passkeys for that domain; localhost passkeys do not transfer between domains. Ensure
   public sign-up email delivery is configured (custom SMTP if using Supabase's restricted default
   sender). See [Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls) and
   [SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
2. In NuruPay, register `https://wifi-business.vercel.app/api/webhooks/nurupay` for **All events**, then
   put that endpoint's signing secret in Vercel and redeploy. Allow public access to the guest
   portal, webhook and scheduler proof endpoint through any deployment protection.
3. Stop the local `dev`/`preview` server when production takes over: its worker would otherwise
   reconcile controller portal settings back to the local LAN URL.

Give Preview deployments a separate Supabase project and test payment credentials. Controller
access and live NuruPay keys are blocked in preview, but those guards do not isolate database writes.
Run `npm run verify` before deployment. Confirm a real guest can connect, use a voucher, lose access
at expiry, and receive access after a provider-delivered signed payment webhook before selling access.

## Licence

[Functional Source License 1.1, Apache 2.0 future licence](LICENSE.md) (FSL-1.1-ALv2).

Developed and maintained by **Shikome Technology Limited** ([@hashikome](https://github.com/hashikome)).
