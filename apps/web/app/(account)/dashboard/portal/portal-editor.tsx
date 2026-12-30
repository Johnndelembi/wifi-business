"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from "react";
import { PortalBrand } from "@/components/portal/portal-brand";
import { FreeTimeOfferContent } from "@/components/portal/free-time-offer-content";
import { Button, Field, Panel, Pill, useToast } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import { activePortalChoice } from "@/lib/portal-choice";
import { highContrastTextColour, readableTextColour } from "@/lib/portal-colours";
import type { FreeTimeDraft } from "@/lib/portal-free-time";
import {
  isPortalThemeId,
  PORTAL_THEMES,
  type PortalThemeId,
  portalTheme,
} from "@/lib/portal-themes";
import type { Database } from "@/lib/supabase/database.types";

type Settings = Database["public"]["Tables"]["portal_settings"]["Row"];
type Package = Database["public"]["Tables"]["voucher_packages"]["Row"];

async function responseError(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return "Could not save the captive portal. Try again.";
}

export function PortalEditor({
  initialSettings,
  freeTime,
  packages,
  publicUrl,
}: {
  initialSettings: Settings;
  freeTime: FreeTimeDraft;
  packages: Package[];
  publicUrl: string;
}) {
  const [businessName, setBusinessName] = useState(initialSettings.business_name ?? "My WiFi");
  const [supportPhone, setSupportPhone] = useState(initialSettings.support_phone ?? "");
  const [title, setTitle] = useState(initialSettings.welcome_title);
  const [message, setMessage] = useState(initialSettings.welcome_message);
  const [background, setBackground] = useState(initialSettings.background_colour);
  const [button, setButton] = useState(initialSettings.button_colour);
  const voucherChoiceInstalled = typeof initialSettings.show_vouchers === "boolean";
  const [showVouchers, setShowVouchers] = useState(initialSettings.show_vouchers ?? true);
  const [showPackages, setShowPackages] = useState(initialSettings.show_packages);
  const [themeId, setThemeId] = useState<PortalThemeId>(
    isPortalThemeId(initialSettings.theme_id) ? initialSettings.theme_id : "hearth",
  );
  const [brandMark, setBrandMark] = useState(initialSettings.brand_mark);
  const [eyebrowText, setEyebrowText] = useState(initialSettings.eyebrow_text);
  const [announcementText, setAnnouncementText] = useState(initialSettings.announcement_text);
  const [footerNote, setFooterNote] = useState(initialSettings.footer_note);
  const [logoPresent, setLogoPresent] = useState(Boolean(initialSettings.logo_storage_path));
  const [logoUrl, setLogoUrl] = useState<string | null>(
    initialSettings.logo_storage_path ? "/api/account/portal/logo" : null,
  );
  const [logoPosition, setLogoPosition] = useState(initialSettings.logo_position ?? "left");
  const [textAlignment, setTextAlignment] = useState(initialSettings.text_alignment ?? "left");
  const [buttonShape, setButtonShape] = useState(initialSettings.button_shape ?? "soft");
  const [buttonLayout, setButtonLayout] = useState(initialSettings.button_layout ?? "row");
  const [buttonTextColour, setButtonTextColour] = useState(
    initialSettings.button_text_colour ?? readableTextColour(initialSettings.button_colour),
  );
  const [secondaryButtonColour, setSecondaryButtonColour] = useState(
    initialSettings.secondary_button_colour ?? portalTheme(themeId).secondary,
  );
  const [secondaryButtonTextColour, setSecondaryButtonTextColour] = useState(
    initialSettings.secondary_button_text_colour ?? portalTheme(themeId).secondaryInk,
  );
  const [voucherTabLabel, setVoucherTabLabel] = useState(
    initialSettings.voucher_tab_label ?? "Use a voucher",
  );
  const [buyTabLabel, setBuyTabLabel] = useState(initialSettings.buy_tab_label ?? "Buy a package");
  const [connectButtonLabel, setConnectButtonLabel] = useState(
    initialSettings.connect_button_label ?? "Connect to WiFi",
  );
  const [payButtonLabel, setPayButtonLabel] = useState(initialSettings.pay_button_label ?? "Pay");
  const [retryPaymentLabel, setRetryPaymentLabel] = useState(
    initialSettings.retry_payment_label ?? "Try another payment",
  );
  const [newVoucherLabel, setNewVoucherLabel] = useState(
    initialSettings.new_voucher_label ?? "Enter a new voucher",
  );
  const [choosePackageLabel, setChoosePackageLabel] = useState(
    initialSettings.choose_package_label ?? "Choose a package",
  );
  const [chooseAnotherPackageLabel, setChooseAnotherPackageLabel] = useState(
    initialSettings.choose_another_package_label ?? "Choose another package",
  );
  const [previewMode, setPreviewMode] = useState<"voucher" | "buy">("voucher");
  const [previewOfferOpen, setPreviewOfferOpen] = useState(freeTime.enabled);
  const [previewOfferClaimed, setPreviewOfferClaimed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const previewOfferButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    setPreviewOfferOpen(freeTime.enabled);
    setPreviewOfferClaimed(false);
  }, [freeTime.enabled]);

  function closeOfferPreview() {
    setPreviewOfferOpen(false);
    setPreviewOfferClaimed(false);
    previewOfferButton.current?.focus();
  }

  async function save(action: "save" | "publish" | "unpublish") {
    if (busy || logoBusy || (action !== "unpublish" && !formRef.current?.reportValidity())) return;
    setBusy(true);
    setError("");
    // Hiding a live page must still work if the owner has an incomplete unsaved edit in the form.
    const values =
      action === "unpublish"
        ? {
            businessName: initialSettings.business_name ?? "My WiFi",
            supportPhone: initialSettings.support_phone ?? "",
            welcomeTitle: initialSettings.welcome_title,
            welcomeMessage: initialSettings.welcome_message,
            backgroundColour: initialSettings.background_colour,
            buttonColour: initialSettings.button_colour,
            showVouchers: initialSettings.show_vouchers ?? true,
            showPackages: initialSettings.show_packages,
            themeId: initialSettings.theme_id,
            brandMark: initialSettings.brand_mark,
            eyebrowText: initialSettings.eyebrow_text,
            announcementText: initialSettings.announcement_text,
            footerNote: initialSettings.footer_note,
            logoPosition: initialSettings.logo_position,
            textAlignment: initialSettings.text_alignment,
            buttonShape: initialSettings.button_shape,
            buttonLayout: initialSettings.button_layout,
            buttonTextColour: initialSettings.button_text_colour,
            secondaryButtonColour: initialSettings.secondary_button_colour,
            secondaryButtonTextColour: initialSettings.secondary_button_text_colour,
            voucherTabLabel: initialSettings.voucher_tab_label,
            buyTabLabel: initialSettings.buy_tab_label,
            connectButtonLabel: initialSettings.connect_button_label,
            payButtonLabel: initialSettings.pay_button_label,
            retryPaymentLabel: initialSettings.retry_payment_label,
            newVoucherLabel: initialSettings.new_voucher_label,
            choosePackageLabel: initialSettings.choose_package_label,
            chooseAnotherPackageLabel: initialSettings.choose_another_package_label,
          }
        : {
            businessName,
            supportPhone,
            welcomeTitle: title,
            welcomeMessage: message,
            backgroundColour: background,
            buttonColour: button,
            showVouchers,
            showPackages,
            themeId,
            brandMark,
            eyebrowText,
            announcementText,
            footerNote,
            logoPosition,
            textAlignment,
            buttonShape,
            buttonLayout,
            buttonTextColour,
            secondaryButtonColour,
            secondaryButtonTextColour,
            voucherTabLabel,
            buyTabLabel,
            connectButtonLabel,
            payButtonLabel,
            retryPaymentLabel,
            newVoucherLabel,
            choosePackageLabel,
            chooseAnotherPackageLabel,
          };
    const response = await fetch("/api/account/portal", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, action }),
    }).catch(() => null);
    setBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null
          ? "The server could not be reached. Try again."
          : await responseError(response),
      );
      return;
    }
    toast(
      action === "publish"
        ? "Captive portal published."
        : action === "unpublish"
          ? "Captive portal hidden from guests."
          : "Draft saved.",
    );
    router.refresh();
  }

  function selectTheme(id: PortalThemeId) {
    const theme = portalTheme(id);
    setThemeId(id);
    setBackground(theme.background);
    setButton(theme.button);
    setButtonTextColour(readableTextColour(theme.button));
    setSecondaryButtonColour(theme.secondary);
    setSecondaryButtonTextColour(theme.secondaryInk);
    setLogoPosition(theme.logoPosition);
    setTextAlignment(theme.textAlignment);
    setButtonShape(theme.buttonShape);
    setButtonLayout(theme.buttonLayout);
  }

  async function uploadLogo(file: File | null) {
    if (file === null) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 500_000) {
      setError("Choose a PNG, JPEG or WebP logo smaller than 500 KB.");
      return;
    }
    setLogoBusy(true);
    setError("");
    const data = new FormData();
    data.append("logo", file);
    const response = await fetch("/api/account/portal/logo", { method: "POST", body: data }).catch(
      () => null,
    );
    setLogoBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null ? "The server could not be reached." : await responseError(response),
      );
      return;
    }
    const body: { previewUrl?: string } = await response.json().catch(() => ({}));
    setLogoPresent(true);
    setLogoUrl(body.previewUrl ?? `/api/account/portal/logo?v=${Date.now()}`);
    toast("Logo uploaded to your draft. Publish to show it to guests.");
    router.refresh();
  }

  async function removeLogo() {
    if (logoBusy || !logoPresent) return;
    setLogoBusy(true);
    setError("");
    const response = await fetch("/api/account/portal/logo", { method: "DELETE" }).catch(
      () => null,
    );
    setLogoBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null ? "The server could not be reached." : await responseError(response),
      );
      return;
    }
    setLogoPresent(false);
    setLogoUrl(null);
    toast("Logo removed from your draft. Publish to update the guest page.");
    router.refresh();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast("Portal link copied.");
    } catch {
      setError("Your browser could not copy the link. Select and copy it below.");
    }
  }

  const previewMinutes =
    Number.isInteger(freeTime.durationMinutes) &&
    freeTime.durationMinutes >= 1 &&
    freeTime.durationMinutes <= 10080
      ? freeTime.durationMinutes
      : 30;
  const previewStyle = {
    "--portal-bg": background,
    "--portal-accent": button,
    "--portal-accent-ink": buttonTextColour,
    "--portal-secondary": secondaryButtonColour,
    "--portal-secondary-ink": secondaryButtonTextColour,
    "--portal-device-retry-ink": highContrastTextColour(secondaryButtonColour),
    "--portal-free-claim-ink": highContrastTextColour(button),
  } as CSSProperties;
  const previewPackages = packages.filter((item) => item.status === "active").slice(0, 2);
  const activePreviewMode = activePortalChoice(previewMode, showVouchers, showPackages);
  return (
    <div className="owner-grid">
      <Panel className="wide" title="Guest page and publishing">
        <div className="portal-status-line">
          <span>
            <b>
              {initialSettings.published ? "A version is published" : "No version is published"}
            </b>
            <small>
              {initialSettings.published
                ? "Draft edits stay private until you publish again."
                : "Guests will not see this page until you publish it."}
            </small>
          </span>
          <Pill kind={initialSettings.published ? "ok" : "wait"}>
            {initialSettings.published ? "Published" : "Draft"}
          </Pill>
        </div>
        <div className="portal-link-line">
          <label htmlFor="portal-public-link">Public portal link</label>
          <div className="portal-link-controls">
            <input className="input mono" id="portal-public-link" readOnly value={publicUrl} />
            <Button onClick={() => void copyLink()}>Copy link</Button>
            {initialSettings.published ? (
              <a className="btn secondary" href={publicUrl} rel="noreferrer" target="_blank">
                Open live page
              </a>
            ) : null}
          </div>
        </div>
      </Panel>

      <Panel className="wide" title="Design your captive portal">
        <p className="muted portal-editor-intro">
          Start with a theme, make the words yours, then check the phone preview. Guests see edits
          only after you publish them.
        </p>
        <div className="portal-editor">
          <form
            className="form portal-form"
            ref={formRef}
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void save("save");
            }}
          >
            <fieldset className="portal-theme-fieldset">
              <legend>Choose a theme</legend>
              <p className="muted">
                Choosing a theme loads its layout and colours. Fine-tune them below.
              </p>
              <div className="portal-theme-grid">
                {PORTAL_THEMES.map((theme) => (
                  <label
                    className="portal-theme-choice"
                    data-portal-theme={theme.id}
                    key={theme.id}
                  >
                    <input
                      checked={themeId === theme.id}
                      name="portal-theme"
                      onChange={() => selectTheme(theme.id)}
                      type="radio"
                      value={theme.id}
                    />
                    <span aria-hidden="true" className="portal-theme-art">
                      <span className="portal-theme-art-mark">
                        {logoUrl ? (
                          <Image alt="" height={28} src={logoUrl} unoptimized width={42} />
                        ) : (
                          brandMark
                        )}
                      </span>
                      <span className="portal-theme-art-title">Your WiFi. Your way.</span>
                      <span className="portal-theme-art-button" />
                    </span>
                    <span className="portal-theme-meta">
                      <strong>{theme.name}</strong>
                      <small>{theme.description}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="portal-editor-section">
              <h3>Brand and welcome</h3>
            </div>
            <Field id="portal-business" label="Business name">
              <input
                className="input"
                id="portal-business"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                minLength={2}
                maxLength={160}
                required
              />
            </Field>
            <Field
              id="portal-mark"
              label="Short brand mark"
              hint="Shown when no logo is uploaded. Up to 8 characters."
            >
              <input
                className="input"
                id="portal-mark"
                maxLength={8}
                onChange={(event) => setBrandMark(event.target.value)}
                required
                value={brandMark}
              />
            </Field>
            <Field
              id="portal-logo"
              label="Your logo (optional)"
              hint="PNG, JPEG or WebP, up to 500 KB. Uploading changes the draft; publish to update the live page."
            >
              <input
                accept="image/png,image/jpeg,image/webp"
                className="input"
                disabled={logoBusy || busy}
                id="portal-logo"
                onChange={(event) => {
                  void uploadLogo(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
                type="file"
              />
            </Field>
            {logoPresent ? (
              <div className="portal-logo-actions">
                {logoUrl ? (
                  <Image
                    alt="Current draft logo"
                    height={76}
                    src={logoUrl}
                    unoptimized
                    width={160}
                  />
                ) : null}
                <Button busy={logoBusy} onClick={() => void removeLogo()}>
                  Remove logo
                </Button>
              </div>
            ) : null}
            <div className="portal-control-pair">
              <Field id="portal-logo-position" label="Logo position">
                <select
                  className="input"
                  id="portal-logo-position"
                  onChange={(event) => setLogoPosition(event.target.value as typeof logoPosition)}
                  value={logoPosition}
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                  <option value="hidden">Hide logo and brand mark</option>
                </select>
              </Field>
              <Field id="portal-text-alignment" label="Text alignment">
                <select
                  className="input"
                  id="portal-text-alignment"
                  onChange={(event) => setTextAlignment(event.target.value as typeof textAlignment)}
                  value={textAlignment}
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </Field>
            </div>
            <Field id="portal-eyebrow" label="Small line above the welcome">
              <input
                className="input"
                id="portal-eyebrow"
                maxLength={48}
                onChange={(event) => setEyebrowText(event.target.value)}
                value={eyebrowText}
              />
            </Field>
            <Field id="portal-title" label="Welcome heading">
              <input
                className="input"
                id="portal-title"
                maxLength={70}
                onChange={(event) => setTitle(event.target.value)}
                required
                value={title}
              />
            </Field>
            <Field
              id="portal-message"
              label="Welcome message"
              hint="Up to 280 characters. Plain text only."
            >
              <textarea
                className="input"
                id="portal-message"
                maxLength={280}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                value={message}
              />
            </Field>
            <Field
              id="portal-announcement"
              label="Announcement (optional)"
              hint="A short highlight for guests, such as a holiday greeting."
            >
              <input
                className="input"
                id="portal-announcement"
                maxLength={120}
                onChange={(event) => setAnnouncementText(event.target.value)}
                value={announcementText}
              />
            </Field>
            <div className="portal-editor-section">
              <h3>Buttons and actions</h3>
              <p className="muted">Edit the words, arrangement and colour of guest actions.</p>
            </div>
            <fieldset className="portal-choice-switches">
              <legend className="sr-only">Guest access choices</legend>
              <label className="portal-choice-switch">
                <input
                  aria-checked={showVouchers}
                  checked={showVouchers}
                  disabled={!voucherChoiceInstalled}
                  onChange={(event) => setShowVouchers(event.target.checked)}
                  role="switch"
                  type="checkbox"
                />
                <span>
                  <strong>Show voucher choice</strong>
                  <small>Let guests enter a voucher code.</small>
                </span>
              </label>
              <label className="portal-choice-switch">
                <input
                  aria-checked={showPackages}
                  checked={showPackages}
                  onChange={(event) => setShowPackages(event.target.checked)}
                  role="switch"
                  type="checkbox"
                />
                <span>
                  <strong>Show buy choice</strong>
                  <small>Let guests buy an active package.</small>
                </span>
              </label>
            </fieldset>
            {!voucherChoiceInstalled ? (
              <p className="muted">
                The voucher switch becomes available after the portal settings migration is
                installed.
              </p>
            ) : null}
            {!showVouchers && !showPackages ? (
              <p className="muted">Guests will see no voucher or buy choice after you publish.</p>
            ) : null}
            <div className="portal-control-pair">
              <Field id="portal-button-layout" label="Access choices">
                <select
                  className="input"
                  id="portal-button-layout"
                  onChange={(event) => setButtonLayout(event.target.value as typeof buttonLayout)}
                  value={buttonLayout}
                >
                  <option value="row">Side by side</option>
                  <option value="stack">One above another</option>
                </select>
              </Field>
              <Field id="portal-button-shape" label="Button shape">
                <select
                  className="input"
                  id="portal-button-shape"
                  onChange={(event) => setButtonShape(event.target.value as typeof buttonShape)}
                  value={buttonShape}
                >
                  <option value="square">Square</option>
                  <option value="soft">Soft corners</option>
                  <option value="pill">Pill</option>
                </select>
              </Field>
            </div>
            <div className="portal-control-pair">
              <Field id="portal-voucher-tab-label" label="Voucher choice text">
                <input
                  className="input"
                  id="portal-voucher-tab-label"
                  maxLength={48}
                  onChange={(event) => setVoucherTabLabel(event.target.value)}
                  required
                  value={voucherTabLabel}
                />
              </Field>
              <Field id="portal-buy-tab-label" label="Buy choice text">
                <input
                  className="input"
                  id="portal-buy-tab-label"
                  maxLength={48}
                  onChange={(event) => setBuyTabLabel(event.target.value)}
                  required
                  value={buyTabLabel}
                />
              </Field>
              <Field id="portal-connect-label" label="Connect button text">
                <input
                  className="input"
                  id="portal-connect-label"
                  maxLength={48}
                  onChange={(event) => setConnectButtonLabel(event.target.value)}
                  required
                  value={connectButtonLabel}
                />
              </Field>
              <Field id="portal-new-voucher-label" label="New voucher button text">
                <input
                  className="input"
                  id="portal-new-voucher-label"
                  maxLength={48}
                  onChange={(event) => setNewVoucherLabel(event.target.value)}
                  required
                  value={newVoucherLabel}
                />
              </Field>
              <Field id="portal-pay-label" label="Payment button text">
                <input
                  className="input"
                  id="portal-pay-label"
                  maxLength={48}
                  onChange={(event) => setPayButtonLabel(event.target.value)}
                  required
                  value={payButtonLabel}
                />
              </Field>
              <Field id="portal-retry-label" label="Retry payment button text">
                <input
                  className="input"
                  id="portal-retry-label"
                  maxLength={48}
                  onChange={(event) => setRetryPaymentLabel(event.target.value)}
                  required
                  value={retryPaymentLabel}
                />
              </Field>
              <Field id="portal-package-label" label="Package section heading">
                <input
                  className="input"
                  id="portal-package-label"
                  maxLength={48}
                  onChange={(event) => setChoosePackageLabel(event.target.value)}
                  required
                  value={choosePackageLabel}
                />
              </Field>
              <Field id="portal-another-package-label" label="New package button text">
                <input
                  className="input"
                  id="portal-another-package-label"
                  maxLength={48}
                  onChange={(event) => setChooseAnotherPackageLabel(event.target.value)}
                  required
                  value={chooseAnotherPackageLabel}
                />
              </Field>
            </div>
            <div className="portal-editor-section">
              <h3>Details and colours</h3>
            </div>
            <Field id="portal-support" label="Support mobile number (optional)">
              <input
                className="input"
                id="portal-support"
                type="tel"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
              />
            </Field>
            <Field id="portal-footnote" label="Footer note (optional)">
              <input
                className="input"
                id="portal-footnote"
                maxLength={160}
                onChange={(event) => setFooterNote(event.target.value)}
                value={footerNote}
              />
            </Field>
            <div className="portal-colour-fields">
              <Field id="portal-background" label="Page colour">
                <input
                  className="input portal-colour"
                  id="portal-background"
                  onChange={(event) => setBackground(event.target.value)}
                  type="color"
                  value={background}
                />
              </Field>
              <Field id="portal-button" label="Primary button colour">
                <input
                  className="input portal-colour"
                  id="portal-button"
                  onChange={(event) => {
                    setButton(event.target.value);
                    setButtonTextColour(readableTextColour(event.target.value));
                  }}
                  type="color"
                  value={button}
                />
              </Field>
              <Field id="portal-button-text" label="Primary button text">
                <input
                  className="input portal-colour"
                  id="portal-button-text"
                  onChange={(event) => setButtonTextColour(event.target.value)}
                  type="color"
                  value={buttonTextColour}
                />
              </Field>
              <Field id="portal-secondary-button" label="Secondary button colour">
                <input
                  className="input portal-colour"
                  id="portal-secondary-button"
                  onChange={(event) => {
                    setSecondaryButtonColour(event.target.value);
                    setSecondaryButtonTextColour(readableTextColour(event.target.value));
                  }}
                  type="color"
                  value={secondaryButtonColour}
                />
              </Field>
              <Field id="portal-secondary-button-text" label="Secondary button text">
                <input
                  className="input portal-colour"
                  id="portal-secondary-button-text"
                  onChange={(event) => setSecondaryButtonTextColour(event.target.value)}
                  type="color"
                  value={secondaryButtonTextColour}
                />
              </Field>
            </div>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="form-actions">
              <Button busy={busy || logoBusy} kind="primary" type="submit">
                Save draft
              </Button>
              <Button busy={busy || logoBusy} onClick={() => void save("publish")}>
                {initialSettings.published ? "Publish changes" : "Publish page"}
              </Button>
              {initialSettings.published ? (
                <Button busy={busy || logoBusy} onClick={() => void save("unpublish")}>
                  Hide from guests
                </Button>
              ) : null}
            </div>
          </form>

          <aside className="portal-preview-wrap" aria-label="Guest page phone preview">
            <div className="portal-preview-heading">
              <h2>Phone preview</h2>
              <small>Your draft updates as you edit.</small>
            </div>
            <button
              className="portal-preview-offer-toggle"
              type="button"
              ref={previewOfferButton}
              aria-pressed={previewOfferOpen}
              onClick={() => {
                setPreviewOfferOpen(!previewOfferOpen);
                setPreviewOfferClaimed(false);
              }}
            >
              {previewOfferOpen ? "Hide free-time offer" : "Show free-time offer"}
            </button>
            <div className="portal-phone">
              <div className="portal-phone-chrome">Guest WiFi</div>
              <div
                className="public-portal-shell portal-preview-stage"
                data-button-layout={buttonLayout}
                data-button-shape={buttonShape}
                data-logo-position={logoPosition}
                data-portal-theme={themeId}
                data-text-alignment={textAlignment}
                style={previewStyle}
              >
                <div className="public-portal-card">
                  {previewOfferOpen ? (
                    <section
                      className="public-free-time-offer portal-preview-free-time-offer"
                      aria-labelledby="free-time-title"
                    >
                      <FreeTimeOfferContent
                        minutes={previewMinutes}
                        copy={freeTime.copy}
                        busy={false}
                        error=""
                        onClaim={() => {
                          setPreviewOfferOpen(false);
                          setPreviewOfferClaimed(true);
                        }}
                        onDismiss={closeOfferPreview}
                      />
                    </section>
                  ) : null}
                  {previewOfferClaimed ? (
                    <section
                      className="public-payment-state portal-preview-free-time-status"
                      role="status"
                    >
                      <Pill kind="wait">Connecting</Pill>
                      <h2>Connecting to WiFi…</h2>
                      <p>Your free time is reserved. Waiting for controller confirmation.</p>
                    </section>
                  ) : null}
                  <PortalBrand
                    accountName={businessName}
                    announcementText={announcementText}
                    brandMark={brandMark}
                    eyebrowText={eyebrowText}
                    logoPosition={logoPosition}
                    logoUrl={logoUrl}
                    message={message}
                    preview
                    title={title || "Welcome to the WiFi"}
                  />
                  {!previewOfferClaimed && activePreviewMode !== null ? (
                    <fieldset className="portal-preview-tabs">
                      <legend className="sr-only">Preview access method</legend>
                      {showVouchers ? (
                        <button
                          aria-pressed={activePreviewMode === "voucher"}
                          onClick={() => setPreviewMode("voucher")}
                          type="button"
                        >
                          {voucherTabLabel}
                        </button>
                      ) : null}
                      {showPackages ? (
                        <button
                          aria-pressed={activePreviewMode === "buy"}
                          onClick={() => setPreviewMode("buy")}
                          type="button"
                        >
                          {buyTabLabel}
                        </button>
                      ) : null}
                    </fieldset>
                  ) : null}
                  {!previewOfferClaimed && activePreviewMode === null ? (
                    <div className="public-payment-state" role="status">
                      <p>
                        Voucher and purchase options are unavailable right now. Ask the WiFi owner
                        about access.
                      </p>
                    </div>
                  ) : activePreviewMode === "voucher" && !previewOfferClaimed ? (
                    <div className="portal-preview-transaction">
                      <span>Six-digit voucher code</span>
                      <span className="portal-preview-input">000000</span>
                      <small>One code connects one device, once.</small>
                      <span className="portal-preview-cta">{connectButtonLabel}</span>
                    </div>
                  ) : activePreviewMode === "buy" && !previewOfferClaimed ? (
                    <div className="portal-preview-transaction">
                      <span>{choosePackageLabel}</span>
                      {previewPackages.length ? (
                        previewPackages.map((item) => (
                          <span className="portal-preview-package" key={item.id}>
                            <b>
                              {item.name} · {formatDuration(item.duration_minutes)}
                            </b>
                            <b>{formatTzs(item.price_tzs)}</b>
                          </span>
                        ))
                      ) : (
                        <small>No active packages yet.</small>
                      )}
                      <span className="portal-preview-cta">
                        {payButtonLabel}
                        {previewPackages[0] ? ` · ${formatTzs(previewPackages[0].price_tzs)}` : ""}
                      </span>
                    </div>
                  ) : null}
                  {supportPhone ? (
                    <p className="portal-support">Need help? {supportPhone}</p>
                  ) : null}
                  {footerNote ? <p className="portal-footer-note">{footerNote}</p> : null}
                </div>
              </div>
            </div>
            <p className="portal-preview-caption">
              Preview only. Claim shows the connecting step without granting access. Guests can
              dismiss the offer or continue below after device identification.
            </p>
          </aside>
        </div>
      </Panel>
    </div>
  );
}
