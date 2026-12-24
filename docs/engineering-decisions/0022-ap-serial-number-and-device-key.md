# AP registration uses Serial Number and Device Key

Status: superseded by [ADR-0027](0027-direct-inform-ap-onboarding.md), 23 December 2026.
The following records the previous Device Key decision; it is no longer the active runtime.

## Context

The owner specified Serial Number and Device Key as the inputs for registering an Omada access
point. EAP110 is the current hardware target. The local form and account-scoped schema now accept
these inputs; the hosted registration schema is now applied, while controller adoption remains pending.

## Decision

- The owner registers an AP inside HashiNet with **Serial Number** and **Device Key**. The database
  stores `serial_number` and an encrypted `device_key_ciphertext`.
- Serial Number identifies the registered device. Device Key is a sensitive setup credential. Its
  supported source, format and verification workflow must be confirmed for the AP/controller.
- Account ownership and authorization are enforced on the server and through Supabase RLS.
  A serial number alone cannot claim a device, and a device cannot be claimed by another account
  simply by resubmitting its serial number.
- Device Key stays out of logs, URLs, per-AP deployment settings and read responses. The local
  server encrypts it at rest using the server-only `ENCRYPTION_KEY`.
- MAC addresses may be discovered from the controller as operational metadata. They are not an
  owner-entered registration requirement or a substitute registration path.
- Keep the controller boundary in ADR-0021. The registration Device Key is separate from the
  controller's inform URL and `omadacId`; their equivalence is not established.

## Consequences

The local registration workflow follows these inputs. Hosted schema application, hardware
compatibility and controller-supported key verification remain acceptance requirements before
claiming successful AP adoption.
