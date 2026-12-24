# NuruPay voucher payments

Status: ready for an implementation plan.

## Outcome

An account owner can sell a WiFi voucher through mobile money. The customer's payment is collected
through HashiNet's one server-side NuruPay merchant key, and a voucher sale is marked paid only after
a verified NuruPay success. Voucher, payment, customer and agent attribution stay scoped to the
owner's account in Supabase.

## Constraints

- NuruPay credentials never reach browser code or logs.
- Every collection request has an idempotency key.
- Verify webhook signatures against the exact request bytes and process each event once.
- A browser redirect or elapsed time is not proof of payment.
- Don't name the payment company in guest-facing copy; call it mobile money.

## Existing work

`apps/web/lib/payments/nurupay.ts` contains the server-side API client. The client is not yet
connected to voucher sales, webhook handling or Supabase payment persistence.

## Gate

Promote this item into an ExecPlan when voucher packages, the guest or agent sale journey, and the
account-scoped payment schema are ready to build together.
