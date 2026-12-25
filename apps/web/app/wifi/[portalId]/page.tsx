import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { type GuestConnection, issueGuestConnection } from "@/lib/network/guest-connection";
import { OmadaApi } from "@/lib/network/omada-api";
import { resolveControllerPortalContext } from "@/lib/network/omada-portal-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { GuestCheckout } from "./guest-checkout";

export const dynamic = "force-dynamic";

export default async function GuestPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ portalId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [{ portalId }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(portalId))
    notFound();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return (
      <main className="public-portal-shell">
        <section className="public-portal-card">
          <h1>WiFi page unavailable</h1>
          <p>Please try again shortly.</p>
        </section>
      </main>
    );
  }

  const { data: account } = await admin
    .from("accounts")
    .select("id, name, status")
    .eq("public_portal_id", portalId)
    .maybeSingle();
  if (account === null || account.status !== "active") notFound();

  const { data: settings } = await admin
    .from("portal_settings")
    .select(
      "published_business_name, published_support_phone, published, published_welcome_title, published_welcome_message, published_background_colour, published_button_colour, published_show_packages",
    )
    .eq("account_id", account.id)
    .maybeSingle();
  if (
    settings === null ||
    !settings.published ||
    settings.published_welcome_title === null ||
    settings.published_welcome_message === null ||
    settings.published_background_colour === null ||
    settings.published_button_colour === null ||
    settings.published_show_packages === null
  ) {
    return (
      <main className="public-portal-shell">
        <section className="public-portal-card">
          <h1>WiFi page unavailable</h1>
          <p>This guest page is not published yet.</p>
        </section>
      </main>
    );
  }

  const packageResult = settings.published_show_packages
    ? await admin
        .from("voucher_packages")
        .select(
          "id, account_id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb, status, created_at, updated_at",
        )
        .eq("account_id", account.id)
        .eq("status", "active")
        .order("price_tzs", { ascending: true })
    : null;

  let connection: GuestConnection | null = null;
  try {
    const requestHeaders = await headers();
    const forwarded =
      process.env.VERCEL === "1"
        ? (requestHeaders.get("x-vercel-forwarded-for") ?? requestHeaders.get("x-forwarded-for"))
        : requestHeaders.get("x-forwarded-for");
    const peer = forwarded?.split(",")[0]?.trim() ?? null;
    const { data: aps } = await admin
      .from("access_points")
      .select("controller_site_id,controller_mac,ssid_name")
      .is("removed_at", null)
      .eq("account_id", account.id)
      .eq("status", "connected")
      .not("portal_applied_at", "is", null);
    const verified = (aps ?? []).flatMap((ap) =>
      ap.controller_site_id !== null && ap.controller_mac !== null
        ? [{ siteId: ap.controller_site_id, apMac: ap.controller_mac, ssidName: ap.ssid_name }]
        : [],
    );
    const api = new OmadaApi();
    const context = await resolveControllerPortalContext(query, peer, verified, (site) =>
      api.clients(site),
    );
    if (context !== null) connection = issueGuestConnection(portalId, context);
  } catch {
    /* Forms remain usable for browsing; activation still requires controller context. */
  }

  return (
    <GuestCheckout
      portalId={portalId}
      accountName={settings.published_business_name ?? account.name}
      supportPhone={settings.published_support_phone}
      title={settings.published_welcome_title}
      message={settings.published_welcome_message}
      backgroundColour={settings.published_background_colour}
      buttonColour={settings.published_button_colour}
      showPackages={settings.published_show_packages}
      packages={packageResult?.data ?? []}
      connection={connection}
    />
  );
}
