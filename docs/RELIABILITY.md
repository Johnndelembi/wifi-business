# Reliability

## Data integrity

Supabase Postgres is authoritative. Schema changes are reviewed SQL migrations under
`supabase/migrations/`; never edit an applied migration.

## Jobs and retries

Background work is idempotent and safe to retry; a retry never repeats an effect that
already happened.

## Releases and recovery

The web app and the Omada Software Controller have separate health checks and deployment
boundaries. Do not report an access point as connected, adopted or serving until the Omada
controller confirms its state. Recovery procedures for Supabase and the controller endpoint
must preserve account and AP records.
