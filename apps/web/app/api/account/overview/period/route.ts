import { parseOverviewPeriodMetrics } from "@/lib/account/overview-period-metrics";
import { getOwnerContext } from "@/lib/account/owner";

export async function GET(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const period = new URL(request.url).searchParams.get("period") ?? "day";
  if (period !== "day" && period !== "week" && period !== "month")
    return Response.json({ error: "Choose a valid overview period." }, { status: 400 });
  const { data, error } = await owner.supabase.rpc("owner_period_metrics", {
    target_period: period,
  });
  const metrics = parseOverviewPeriodMetrics(data);
  if (error || metrics === null)
    return Response.json(
      { error: "Period totals are unavailable. Install the overview metrics migration." },
      { status: 503 },
    );
  return Response.json(metrics, { headers: { "Cache-Control": "private, no-store" } });
}
