import { getOwnerContext, record, stringValue } from "@/lib/account/owner";
import { normalizeTanzaniaPhone } from "@/lib/auth/phone";
import { isPortalThemeId } from "@/lib/portal-themes";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const COLOUR = /^#[0-9a-f]{6}$/i;

export async function PATCH(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });

  const body = record(await request.json().catch(() => null));
  const businessName = stringValue(body?.businessName);
  const supportInput = stringValue(body?.supportPhone) ?? "";
  const supportPhone = supportInput === "" ? null : normalizeTanzaniaPhone(supportInput);
  const title = stringValue(body?.welcomeTitle);
  const message = stringValue(body?.welcomeMessage);
  const background = stringValue(body?.backgroundColour);
  const button = stringValue(body?.buttonColour);
  const themeId = stringValue(body?.themeId);
  const brandMark = stringValue(body?.brandMark);
  const eyebrowText = stringValue(body?.eyebrowText);
  const announcementText = stringValue(body?.announcementText);
  const footerNote = stringValue(body?.footerNote);
  const showPackages = body?.showPackages;
  const action = body?.action;
  if (
    businessName === null ||
    businessName.length < 2 ||
    businessName.length > 160 ||
    (supportInput !== "" && supportPhone === null) ||
    title === null ||
    title.length < 1 ||
    title.length > 70 ||
    message === null ||
    message.length > 280 ||
    background === null ||
    !COLOUR.test(background) ||
    button === null ||
    !COLOUR.test(button) ||
    !isPortalThemeId(themeId) ||
    brandMark === null ||
    brandMark.length < 1 ||
    brandMark.length > 8 ||
    eyebrowText === null ||
    eyebrowText.length > 48 ||
    announcementText === null ||
    announcementText.length > 120 ||
    footerNote === null ||
    footerNote.length > 160 ||
    typeof showPackages !== "boolean" ||
    (action !== "save" && action !== "publish" && action !== "unpublish")
  ) {
    return Response.json({ error: "Check the portal theme, text and colours." }, { status: 400 });
  }

  const { data, error } = await owner.supabase.rpc("save_owner_portal_v2", {
    target_account_id: owner.accountId,
    target_business_name: businessName,
    target_support_phone: supportPhone,
    target_welcome_title: title,
    target_welcome_message: message,
    target_background_colour: background,
    target_button_colour: button,
    target_show_packages: showPackages,
    target_action: action,
    target_theme_id: themeId,
    target_brand_mark: brandMark,
    target_eyebrow_text: eyebrowText,
    target_announcement_text: announcementText,
    target_footer_note: footerNote,
  });
  if (error !== null && isMissingSchemaObject(error)) {
    return Response.json(
      { error: "Portal settings are not installed. Apply the owner workspace migration." },
      { status: 503 },
    );
  }
  if (error !== null || data !== true)
    return Response.json({ error: "Could not save portal settings." }, { status: 400 });
  return Response.json({ saved: true });
}

export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("portal_settings")
    .select("*")
    .eq("account_id", owner.accountId)
    .single();
  if (error) return Response.json({ error: "Could not load portal settings." }, { status: 503 });
  return Response.json(
    { settings: data, portalId: owner.account.public_portal_id },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
