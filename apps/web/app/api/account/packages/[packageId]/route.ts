import { getOwnerContext, integerValue, record, stringValue } from "@/lib/account/owner";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: { params: Promise<{ packageId: string }> }) {
  const { packageId } = await context.params;
  if (!UUID.test(packageId)) return Response.json({ error: "Package not found." }, { status: 404 });

  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });

  const body = record(await request.json().catch(() => null));
  const name = stringValue(body?.name);
  const price = integerValue(body?.priceTzs);
  const minutes = integerValue(body?.durationMinutes);
  const deviceLimit = integerValue(body?.deviceLimit);
  const speed = integerValue(body?.speedLimitMbps),
    dataLimit = integerValue(body?.dataLimitMb);
  const invalidSpeed =
    body?.speedLimitMbps !== null && (speed === null || speed < 1 || speed > 10_000);
  const invalidData =
    body?.dataLimitMb !== null &&
    (dataLimit === null || dataLimit < 1 || dataLimit > 1_000_000_000);
  const status = body?.status;
  if (
    invalidSpeed ||
    invalidData ||
    name === null ||
    name.length < 2 ||
    name.length > 60 ||
    price === null ||
    price < 100 ||
    price > 5_000_000 ||
    minutes === null ||
    minutes < 1 ||
    minutes > 525_600 ||
    deviceLimit === null ||
    deviceLimit < 1 ||
    deviceLimit > 20 ||
    (status !== "active" && status !== "paused")
  ) {
    return Response.json({ error: "Check the package details and try again." }, { status: 400 });
  }

  const { data, error } = await owner.supabase
    .from("voucher_packages")
    .update({
      name,
      price_tzs: price,
      duration_minutes: minutes,
      device_limit: deviceLimit,
      speed_limit_mbps: speed,
      data_limit_mb: dataLimit,
      status,
    })
    .eq("id", packageId)
    .eq("account_id", owner.accountId)
    .select(
      "id, account_id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb, status, created_at, updated_at",
    )
    .maybeSingle();
  if (error || data === null)
    return Response.json({ error: "Could not update this package." }, { status: 404 });
  return Response.json({ package: data });
}
