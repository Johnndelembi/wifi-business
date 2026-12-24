# npm workspaces and package lock

Status: accepted, 18 December 2026. Supersedes ADR-0002's package manager and workspace decision.

## Context

WACRM uses npm workspaces and `package-lock.json`. HashiNet's target application uses the same
Next.js and Supabase shape, and Forkrail's Next.js build needs an npm-compatible workspace
dependency graph. The retired NestJS API and router simulator no longer belong to the runtime.

## Decision

1. npm manages root workspaces and dependencies. Pin npm 11.12.1 in `package.json` and commit the
   root `package-lock.json`.
2. Use `npm ci` for clean local, CI, Docker and deployment installs. Declare internal workspace
   dependencies with their package versions so npm can link them; do not use Bun's `workspace:`
   protocol.
3. Run the web app and HashiNet application code with Node.js and npm. The third-party Omada
   Software Controller uses its own Java/MongoDB runtime, as documented in ADR-0021.

## Consequences

- Dependency versions and their resolved tree are reproducible from the npm lockfile.
- New application work should not introduce new Bun-only runtime APIs.
