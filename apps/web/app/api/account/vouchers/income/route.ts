import { getMemberContext } from "@/lib/account/member";
import { parseAgentIncomeMetrics } from "@/lib/vouchers/agent-income";

const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const member = await getMemberContext();
  if (member?.role !== "voucher_agent")
    return Response.json(
      { error: "Sign in as a voucher agent to view your income." },
      { status: 403, headers: PRIVATE },
    );
  const period = new URL(request.url).searchParams.get("period") ?? "day";
  if (period !== "day" && period !== "week" && period !== "month")
    return Response.json(
      { error: "Choose Today, Week or Month." },
      { status: 400, headers: PRIVATE },
    );
  const { data, error } = await member.supabase.rpc("agent_voucher_income", {
    target_period: period,
  });
  const metrics = parseAgentIncomeMetrics(data);
  if (error || metrics === null)
    return Response.json(
      { error: "Your income is unavailable. Check the database update and try again." },
      { status: 503, headers: PRIVATE },
    );
  return Response.json(metrics, { headers: PRIVATE });
}
