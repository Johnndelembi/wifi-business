import { getOwnerContext, record, stringValue } from "@/lib/account/owner";
import { normalizeTanzaniaPhone } from "@/lib/auth/phone";
import { isPortalThemeId } from "@/lib/portal-themes";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const COLOUR = /^#[0-9a-f]{6}$/i;
const LOGO_POSITIONS = ["left", "center", "right", "hidden"] as const;
const TEXT_ALIGNMENTS = ["left", "center", "right"] as const;
const BUTTON_SHAPES = ["square", "soft", "pill"] as const;
const BUTTON_LAYOUTS = ["row", "stack"] as const;

function isOneOf<T extends string>(value: string | null, choices: readonly T[]): value is T {
  return value !== null && choices.includes(value as T);
}

function optionalColour(value: unknown): string | null | undefined {
  if (value === null) return null;
  const colour = stringValue(value);
  return colour !== null && COLOUR.test(colour) ? colour : undefined;
}

function buttonLabel(value: unknown): string | null {
  const label = stringValue(value);
  return label !== null && label.length >= 1 && label.length <= 48 ? label : null;
}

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
  const logoPosition = stringValue(body?.logoPosition);
  const textAlignment = stringValue(body?.textAlignment);
  const buttonShape = stringValue(body?.buttonShape);
  const buttonLayout = stringValue(body?.buttonLayout);
  const buttonTextColour = optionalColour(body?.buttonTextColour);
  const secondaryButtonColour = optionalColour(body?.secondaryButtonColour);
  const secondaryButtonTextColour = optionalColour(body?.secondaryButtonTextColour);
  const voucherTabLabel = buttonLabel(body?.voucherTabLabel);
  const buyTabLabel = buttonLabel(body?.buyTabLabel);
  const connectButtonLabel = buttonLabel(body?.connectButtonLabel);
  const payButtonLabel = buttonLabel(body?.payButtonLabel);
  const retryPaymentLabel = buttonLabel(body?.retryPaymentLabel);
  const newVoucherLabel = buttonLabel(body?.newVoucherLabel);
  const choosePackageLabel = buttonLabel(body?.choosePackageLabel);
  const chooseAnotherPackageLabel = buttonLabel(body?.chooseAnotherPackageLabel);
  const showVouchers = body?.showVouchers;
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
    !isOneOf(logoPosition, LOGO_POSITIONS) ||
    !isOneOf(textAlignment, TEXT_ALIGNMENTS) ||
    !isOneOf(buttonShape, BUTTON_SHAPES) ||
    !isOneOf(buttonLayout, BUTTON_LAYOUTS) ||
    buttonTextColour === undefined ||
    secondaryButtonColour === undefined ||
    secondaryButtonTextColour === undefined ||
    voucherTabLabel === null ||
    buyTabLabel === null ||
    connectButtonLabel === null ||
    payButtonLabel === null ||
    retryPaymentLabel === null ||
    newVoucherLabel === null ||
    choosePackageLabel === null ||
    chooseAnotherPackageLabel === null ||
    (body !== null && ("logoStoragePath" in body || "logo_storage_path" in body)) ||
    typeof showVouchers !== "boolean" ||
    typeof showPackages !== "boolean" ||
    (action !== "save" && action !== "publish" && action !== "unpublish")
  ) {
    return Response.json({ error: "Check the portal theme, text and colours." }, { status: 400 });
  }

  const beforePublish =
    action === "publish"
      ? await owner.supabase
          .from("portal_settings")
          .select("published_logo_storage_path")
          .eq("account_id", owner.accountId)
          .maybeSingle()
      : null;

  const portalArgs = {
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
    target_logo_position: logoPosition,
    target_text_alignment: textAlignment,
    target_button_shape: buttonShape,
    target_button_layout: buttonLayout,
    target_button_text_colour: buttonTextColour,
    target_secondary_button_colour: secondaryButtonColour,
    target_secondary_button_text_colour: secondaryButtonTextColour,
    target_voucher_tab_label: voucherTabLabel,
    target_buy_tab_label: buyTabLabel,
    target_connect_button_label: connectButtonLabel,
    target_pay_button_label: payButtonLabel,
    target_retry_payment_label: retryPaymentLabel,
    target_new_voucher_label: newVoucherLabel,
    target_choose_package_label: choosePackageLabel,
    target_choose_another_package_label: chooseAnotherPackageLabel,
  } as const;
  let { data, error } = await owner.supabase.rpc("save_owner_portal_v4", {
    ...portalArgs,
    target_show_vouchers: showVouchers,
  });
  if (error !== null && isMissingSchemaObject(error)) {
    if (!showVouchers && action !== "unpublish")
      return Response.json(
        {
          error:
            "Voucher choice settings are not installed yet. Apply the portal settings migration.",
        },
        { status: 503 },
      );
    ({ data, error } = await owner.supabase.rpc("save_owner_portal_v3", portalArgs));
  }
  if (error !== null && isMissingSchemaObject(error)) {
    return Response.json(
      { error: "Portal settings are not installed. Apply the owner workspace migration." },
      { status: 503 },
    );
  }
  if (error !== null || data !== true)
    return Response.json({ error: "Could not save portal settings." }, { status: 400 });

  // Immutable objects remain available while published. Remove a replaced object only
  // after the transaction has committed and neither snapshot refers to it.
  const previousPath = beforePublish?.data?.published_logo_storage_path;
  if (action === "publish" && previousPath?.startsWith(`${owner.accountId}/`)) {
    try {
      const admin = createAdminClient();
      const { data: current } = await admin
        .from("portal_settings")
        .select("logo_storage_path,published_logo_storage_path")
        .eq("account_id", owner.accountId)
        .single();
      if (
        current !== null &&
        current.logo_storage_path !== previousPath &&
        current.published_logo_storage_path !== previousPath
      ) {
        await admin.storage.from("portal-logos").remove([previousPath]);
      }
    } catch {
      // A storage cleanup failure must not make an already committed publish look unsaved.
    }
  }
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
