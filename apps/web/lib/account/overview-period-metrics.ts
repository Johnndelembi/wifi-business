export type OverviewPeriod = "day" | "week" | "month";

export type OverviewPeriodMetrics = {
  period: OverviewPeriod;
  periodStart: string;
  revenueTzs: number;
  mobileRevenueTzs: number;
  voucherRevenueTzs: number;
  totalUsers: number;
  downloadBytes: number;
  uploadBytes: number;
  dataTrackedSince: string | null;
};

function nonnegativeInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseOverviewPeriodMetrics(value: unknown): OverviewPeriodMetrics | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    !["day", "week", "month"].includes(String(row.period)) ||
    typeof row.periodStart !== "string" ||
    !Number.isFinite(Date.parse(row.periodStart)) ||
    (row.dataTrackedSince !== null &&
      (typeof row.dataTrackedSince !== "string" ||
        !Number.isFinite(Date.parse(row.dataTrackedSince)))) ||
    !nonnegativeInteger(row.revenueTzs) ||
    !nonnegativeInteger(row.mobileRevenueTzs) ||
    !nonnegativeInteger(row.voucherRevenueTzs) ||
    !nonnegativeInteger(row.totalUsers) ||
    !nonnegativeInteger(row.downloadBytes) ||
    !nonnegativeInteger(row.uploadBytes) ||
    !Number.isSafeInteger((row.downloadBytes as number) + (row.uploadBytes as number)) ||
    row.revenueTzs !== (row.mobileRevenueTzs as number) + (row.voucherRevenueTzs as number)
  )
    return null;
  return row as OverviewPeriodMetrics;
}
