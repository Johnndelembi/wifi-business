export type OverviewPeriod = "day" | "week" | "month";

type AgentVoucherIncome = {
  membershipId: string;
  name: string;
  status: "active" | "removed";
  usedVouchers: number;
  incomeTzs: number;
};

export type OverviewPeriodMetrics = {
  period: OverviewPeriod;
  periodStart: string;
  revenueTzs: number;
  mobileRevenueTzs: number;
  voucherRevenueTzs: number;
  agentVoucherIncomeTzs: number | null;
  agentVoucherIncome: AgentVoucherIncome[] | null;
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
  if (row.agentVoucherIncomeTzs === undefined && row.agentVoucherIncome === undefined)
    return {
      ...row,
      agentVoucherIncomeTzs: null,
      agentVoucherIncome: null,
    } as OverviewPeriodMetrics;
  if (!nonnegativeInteger(row.agentVoucherIncomeTzs) || !Array.isArray(row.agentVoucherIncome))
    return null;
  const agents = row.agentVoucherIncome as unknown[];
  const memberships = new Set<string>();
  let agentTotal = 0;
  for (const value of agents) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const agent = value as Record<string, unknown>;
    if (
      typeof agent.membershipId !== "string" ||
      agent.membershipId === "" ||
      memberships.has(agent.membershipId) ||
      typeof agent.name !== "string" ||
      agent.name.trim() === "" ||
      (agent.status !== "active" && agent.status !== "removed") ||
      !nonnegativeInteger(agent.usedVouchers) ||
      !nonnegativeInteger(agent.incomeTzs) ||
      (agent.usedVouchers === 0 && agent.incomeTzs !== 0)
    )
      return null;
    memberships.add(agent.membershipId);
    agentTotal += agent.incomeTzs as number;
  }
  if (
    !Number.isSafeInteger(agentTotal) ||
    agentTotal !== row.agentVoucherIncomeTzs ||
    agentTotal > (row.voucherRevenueTzs as number)
  )
    return null;
  return row as OverviewPeriodMetrics;
}
