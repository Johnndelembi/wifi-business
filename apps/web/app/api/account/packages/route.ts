import { getMemberContext } from "@/lib/account/member";
import { getOwnerContext, integerValue, record, stringValue } from "@/lib/account/owner";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

export async function GET() {
  const member = await getMemberContext();
  if (member === null)
    return Response.json({ error: "Sign in to view packages." }, { status: 403 });
  const { data, error } = await member.supabase
    .from("voucher_packages")
    .select("*")
    .eq("account_id", member.accountId)
    .order("price_tzs");
  if (error) return Response.json({ error: "Could not load packages." }, { status: 503 });
  return Response.json(
    { packages: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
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
    deviceLimit > 20
  ) {
    return Response.json(
      { error: "Enter a name, a price from TZS 100, a duration and 1–20 devices." },
      { status: 400 },
    );
  }

  const { data, error } = await owner.supabase
    .from("voucher_packages")
    .insert({
      account_id: owner.accountId,
      name,
      price_tzs: price,
      duration_minutes: minutes,
      device_limit: deviceLimit,
      speed_limit_mbps: speed,
      data_limit_mb: dataLimit,
    })
    .select(
      "id, account_id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb, status, created_at, updated_at",
    )
    .single();
  if (error !== null && isMissingSchemaObject(error)) {
    return Response.json(
      { error: "Package storage is not installed. Apply the owner workspace migration." },
      { status: 503 },
    );
  }
  if (error !== null || data === null) {
    return Response.json({ error: "Could not save this package." }, { status: 400 });
  }
  return Response.json({ package: data }, { status: 201 });
}
