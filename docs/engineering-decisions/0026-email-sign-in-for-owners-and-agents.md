# Email sign-in for owners and voucher agents

Status: accepted, 22 December 2026. Replaces the phone-login portions of ADR-0018 and ADR-0019.

## Decision

Owners and voucher agents use the same email/password sign-in form. Owners still self-register;
only an active owner creates an agent by entering their name, email and initial password. Keep
passkeys and omit MFA. Agent creation confirms the email server-side and sends no invitation or SMS;
the owner gives the agent their sign-in details.

Before calling Supabase Admin, the backend reserves a generated user UUID, email and target account
in a server-only table. Admin `createUser` uses that exact UUID. The auth-profile trigger validates
the reservation and active owner, then atomically inserts the agent profile and membership in that
account. Public signup cannot create reservations or choose the Admin UUID. A normal email signup
creates an owner account. Do not use application metadata at insert time: actual GoTrue tests show
that Admin app metadata is persisted after the initial profile trigger.

Authorization comes from active account memberships and RLS, never metadata or UI. Failed identity
creation releases its own reservation; ambiguous completion never converts an existing user or
reassigns an account. Agent passwords are delivered only after membership confirmation.

Existing email identities cannot be silently converted or taken over by another owner. Agent access
pause/restore and password reset stay owner-scoped. Preserve existing records; do not invent an email
for a historical phone-only identity. Phone data still used for mobile-money checkout and guest
support is unrelated to staff sign-in.

## Reason

The owner requested one consistent sign-in experience instead of enabling a separate phone provider.
This also removes the project's phone-provider configuration dependency for voucher agents.
