# Core beliefs

## Repository knowledge

- The repository is the source of truth for implementation decisions.
- `AGENTS.md` and `ARCHITECTURE.md` are maps; detail lives in focused documents next to
  the concern.
- Substantial work is recorded in versioned ExecPlans ([PLANS.md](../PLANS.md)).

## Architecture

- Stay lean: no new service without a measured need. Shared platform services by purpose
  are the default; a dedicated instance needs a concrete, recorded reason.
- Server workflows own rules and derived state; clients are replaceable delivery surfaces.
- Nothing reports success before the system that does the work confirms it.

## Delivery

- Small, verifiable steps; every step ends with `npm run verify` passing.
- Run each service in its documented runtime and deployment environment. Keep web and network
  device-control traffic on service boundaries that can receive the required protocols.
- Renames and contract changes cut over cleanly; no compatibility shims for retired names.
- Record accepted compromises in [backlog/](backlog/README.md) with a clear retirement condition.

## Product safety

- Access is granted by the configured access point and reported only once it confirms it.
- A voucher code is a credential.
- Guests' personal data is minimal: an optional phone number and the device details the
  router reports.
