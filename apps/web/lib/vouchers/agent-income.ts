import type { OverviewPeriod } from "@/lib/account/overview-period-metrics";

type AgentIncomeDay = { day: string; usedVouchers: number; incomeTzs: number };
export type AgentIncomeMetrics = {
  period: OverviewPeriod;
  periodStart: string;
  incomeTzs: number;
  usedVouchers: number;
  days: AgentIncomeDay[];
};

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseAgentIncomeMetrics(value: unknown): AgentIncomeMetrics | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    (row.period !== "day" && row.period !== "week" && row.period !== "month") ||
    typeof row.periodStart !== "string" ||
    !Number.isFinite(Date.parse(row.periodStart)) ||
    !nonnegativeInteger(row.incomeTzs) ||
    !nonnegativeInteger(row.usedVouchers) ||
    !Array.isArray(row.days) ||
    row.days.length < 1 ||
    row.days.length > (row.period === "day" ? 1 : row.period === "week" ? 7 : 31)
  )
    return null;
  let income = 0;
  let used = 0;
  let priorDay = "9999-12-31";
  for (const value of row.days) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const day = value as Record<string, unknown>;
    if (
      !validDay(day.day) ||
      day.day >= priorDay ||
      !nonnegativeInteger(day.incomeTzs) ||
      !nonnegativeInteger(day.usedVouchers) ||
      (day.usedVouchers === 0 && day.incomeTzs !== 0)
    )
      return null;
    priorDay = day.day;
    income += day.incomeTzs;
    used += day.usedVouchers;
  }
  if (
    !Number.isSafeInteger(income) ||
    !Number.isSafeInteger(used) ||
    income !== row.incomeTzs ||
    used !== row.usedVouchers
  )
    return null;
  return row as AgentIncomeMetrics;
}
