# HashiNet web

This is the current HashiNet application: Next.js with Supabase Auth and Postgres. Owners create an
account with email/password and can sign in with a passkey. An owner can create and remove voucher
agent logins; agents sign in with email/password.

The approved workspace implements account-scoped package, voucher, payment, guest/session, agent,
portal, AP and firmware workflows. Controller profile readback and operator login are verified;
physical sticker adoption and timed guest access still require hardware acceptance. Follow the
[local AP runbook](../../docs/runbooks/local-ap-acceptance.md).

## Commands

From the repository root:

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts Next.js on port 3006 |
| `npm run build` | Builds the production app |
| `npm run typecheck` | Typechecks the web workspace |

Copy `.env.example` to `.env.local`. The Supabase URL and publishable key use the documented
`NEXT_PUBLIC_` variables. Keep the Supabase secret key and shared NuruPay keys server-only.
