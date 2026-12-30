import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { type GuestConnection, issueGuestConnection } from "@/lib/network/guest-connection";
import { OmadaApi } from "@/lib/network/omada-api";
import {
  parseOmadaPortalHints,
  resolveControllerPortalContext,
} from "@/lib/network/omada-portal-context";
import { readableTextColour } from "@/lib/portal-colours";
import { isPortalThemeId, portalTheme } from "@/lib/portal-themes";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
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

  const publishedFields =
    "published_business_name, published_support_phone, published, published_welcome_title, published_welcome_message, published_background_colour, published_button_colour, published_show_packages, published_theme_id, published_brand_mark, published_eyebrow_text, published_announcement_text, published_footer_note, published_logo_storage_path, published_logo_position, published_text_alignment, published_button_shape, published_button_layout, published_button_text_colour, published_secondary_button_colour, published_secondary_button_text_colour, published_voucher_tab_label, published_buy_tab_label, published_connect_button_label, published_pay_button_label, published_retry_payment_label, published_new_voucher_label, published_choose_package_label, published_choose_another_package_label";
  const settingsResult = await admin
    .from("portal_settings")
    .select(`${publishedFields},published_show_vouchers`)
    .eq("account_id", account.id)
    .maybeSingle();
  let settings = settingsResult.data;
  if (isMissingSchemaObject(settingsResult.error)) {
    const legacy = await admin
      .from("portal_settings")
      .select(publishedFields)
      .eq("account_id", account.id)
      .maybeSingle();
    settings = legacy.data === null ? null : { ...legacy.data, published_show_vouchers: null };
  }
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
    const onVercel = process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined;
    const redirect = onVercel ? parseOmadaPortalHints(query) : null;
    if (!onVercel || redirect?.clientMac) {
      const requestHeaders = await headers();
      const peer = onVercel
        ? null
        : (requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
      let apQuery = admin
        .from("access_points")
        .select("controller_site_id,controller_mac,ssid_name")
        .is("removed_at", null)
        .eq("account_id", account.id)
        .eq("status", "connected")
        .not("portal_applied_at", "is", null);
      if (redirect?.siteId) apQuery = apQuery.eq("controller_site_id", redirect.siteId);
      if (redirect?.apMac) apQuery = apQuery.eq("controller_mac", redirect.apMac);
      if (redirect?.ssidName) apQuery = apQuery.eq("ssid_name", redirect.ssidName);
      const { data: aps } = await apQuery.limit(101);
      if (aps !== null && aps.length <= 100) {
        const verified = aps.flatMap((ap) =>
          ap.controller_site_id !== null && ap.controller_mac !== null
            ? [{ siteId: ap.controller_site_id, apMac: ap.controller_mac, ssidName: ap.ssid_name }]
            : [],
        );
        const api = new OmadaApi();
        const context = await resolveControllerPortalContext(query, peer, verified, (site) =>
          api.clients(site),
        );
        if (context !== null) connection = issueGuestConnection(portalId, context);
      }
    }
  } catch {
    /* Forms remain usable for browsing; activation still requires controller context. */
  }

  const themeId = isPortalThemeId(settings.published_theme_id)
    ? settings.published_theme_id
    : "hearth";
  const theme = portalTheme(themeId);
  const secondaryButtonColour = settings.published_secondary_button_colour ?? theme.secondary;
  return (
    <GuestCheckout
      portalId={portalId}
      accountName={settings.published_business_name ?? account.name}
      supportPhone={settings.published_support_phone}
      title={settings.published_welcome_title}
      message={settings.published_welcome_message}
      backgroundColour={settings.published_background_colour}
      buttonColour={settings.published_button_colour}
      buttonTextColour={
        settings.published_button_text_colour ??
        readableTextColour(settings.published_button_colour)
      }
      secondaryButtonColour={secondaryButtonColour}
      secondaryButtonTextColour={
        settings.published_secondary_button_text_colour ?? readableTextColour(secondaryButtonColour)
      }
      buttonLayout={settings.published_button_layout === "stack" ? "stack" : "row"}
      buttonShape={
        settings.published_button_shape === "square" || settings.published_button_shape === "pill"
          ? settings.published_button_shape
          : "soft"
      }
      textAlignment={
        settings.published_text_alignment === "center" ||
        settings.published_text_alignment === "right"
          ? settings.published_text_alignment
          : "left"
      }
      themeId={themeId}
      brandMark={settings.published_brand_mark ?? "WiFi"}
      logoUrl={settings.published_logo_storage_path ? `/api/public/portal-logo/${portalId}` : null}
      logoPosition={
        settings.published_logo_position === "center" ||
        settings.published_logo_position === "right" ||
        settings.published_logo_position === "hidden"
          ? settings.published_logo_position
          : "left"
      }
      eyebrowText={settings.published_eyebrow_text ?? "Connect with us"}
      announcementText={settings.published_announcement_text ?? ""}
      footerNote={settings.published_footer_note ?? ""}
      voucherTabLabel={settings.published_voucher_tab_label ?? "Use a voucher"}
      buyTabLabel={settings.published_buy_tab_label ?? "Buy a package"}
      connectButtonLabel={settings.published_connect_button_label ?? "Connect to WiFi"}
      payButtonLabel={settings.published_pay_button_label ?? "Pay"}
      retryPaymentLabel={settings.published_retry_payment_label ?? "Try another payment"}
      newVoucherLabel={settings.published_new_voucher_label ?? "Enter a new voucher"}
      choosePackageLabel={settings.published_choose_package_label ?? "Choose a package"}
      chooseAnotherPackageLabel={
        settings.published_choose_another_package_label ?? "Choose another package"
      }
      showVouchers={settings.published_show_vouchers !== false}
      showPackages={settings.published_show_packages}
      packages={packageResult?.data ?? []}
      connection={connection}
    />
  );
}
