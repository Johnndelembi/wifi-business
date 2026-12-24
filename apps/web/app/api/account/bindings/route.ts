import { getOwnerContext, record, stringValue } from "@/lib/account/owner";
import { bindingDevice } from "@/lib/network/device-binding";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("account_device_bindings")
    .select("*")
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error)
    return Response.json(
      { error: "Could not load device bindings. Check the database migration." },
      { status: 503 },
    );
  return Response.json(
    { bindings: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const body = record(await request.json().catch(() => null));
  const device = bindingDevice(body),
    ap = stringValue(body?.accessPointId),
    pkg = stringValue(body?.packageId);
  if (device === null || ap === null || pkg === null || !UUID.test(ap) || !UUID.test(pkg))
    return Response.json(
      { error: "Enter a valid MAC address, IPv4 address, package and access point." },
      { status: 400 },
    );
  const { data, error } = await owner.supabase.rpc("save_device_binding", {
    target_access_point_id: ap,
    target_package_id: pkg,
    target_mac: device.mac,
    target_ip: device.ip,
  });
  if (error)
    return Response.json(
      { error: "Could not save the binding. Choose a package and access point from your account." },
      { status: 409 },
    );
  return Response.json({ id: data }, { status: 201 });
}
