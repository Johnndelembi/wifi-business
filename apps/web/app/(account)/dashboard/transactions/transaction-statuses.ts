export const TRANSACTION_STATUSES = [
  {
    value: "created",
    label: "Created",
    kind: "wait",
    description:
      "HashiNet started a payment record, but has not confirmed that NuruPay accepted the collection request.",
  },
  {
    value: "pending",
    label: "Pending",
    kind: "wait",
    description: "NuruPay accepted the request. HashiNet is waiting for its final payment result.",
  },
  {
    value: "succeeded",
    label: "Succeeded",
    kind: "ok",
    description:
      "A verified NuruPay event confirmed successful collection. WiFi access is confirmed separately by the controller.",
  },
  {
    value: "failed",
    label: "Failed",
    kind: "bad",
    description:
      "NuruPay reported that the collection failed. This payment cannot grant WiFi access.",
  },
  {
    value: "expired",
    label: "Expired",
    kind: "bad",
    description:
      "NuruPay reported that the collection window ended without a successful payment. This payment cannot grant WiFi access.",
  },
] as const;

export function transactionStatus(value: string) {
  return TRANSACTION_STATUSES.find((status) => status.value === value);
}
