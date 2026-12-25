"use client";

import { useRouter } from "next/navigation";
import { type CSSProperties, type FormEvent, useRef, useState } from "react";
import { PortalBrand } from "@/components/portal/portal-brand";
import { Button, Field, Panel, Pill, useToast } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import { readableTextColour } from "@/lib/portal-colours";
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
  packages,
  publicUrl,
}: {
  initialSettings: Settings;
  packages: Package[];
  publicUrl: string;
}) {
  const [businessName, setBusinessName] = useState(initialSettings.business_name ?? "My WiFi");
  const [supportPhone, setSupportPhone] = useState(initialSettings.support_phone ?? "");
  const [title, setTitle] = useState(initialSettings.welcome_title);
  const [message, setMessage] = useState(initialSettings.welcome_message);
  const [background, setBackground] = useState(initialSettings.background_colour);
  const [button, setButton] = useState(initialSettings.button_colour);
  const [showPackages, setShowPackages] = useState(initialSettings.show_packages);
  const [themeId, setThemeId] = useState<PortalThemeId>(
    isPortalThemeId(initialSettings.theme_id) ? initialSettings.theme_id : "hearth",
  );
  const [brandMark, setBrandMark] = useState(initialSettings.brand_mark);
  const [eyebrowText, setEyebrowText] = useState(initialSettings.eyebrow_text);
  const [announcementText, setAnnouncementText] = useState(initialSettings.announcement_text);
  const [footerNote, setFooterNote] = useState(initialSettings.footer_note);
  const [previewMode, setPreviewMode] = useState<"voucher" | "buy">("voucher");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const toast = useToast();

  async function save(action: "save" | "publish" | "unpublish") {
    if (busy || (action !== "unpublish" && !formRef.current?.reportValidity())) return;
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
            showPackages: initialSettings.show_packages,
            themeId: initialSettings.theme_id,
            brandMark: initialSettings.brand_mark,
            eyebrowText: initialSettings.eyebrow_text,
            announcementText: initialSettings.announcement_text,
            footerNote: initialSettings.footer_note,
          }
        : {
            businessName,
            supportPhone,
            welcomeTitle: title,
            welcomeMessage: message,
            backgroundColour: background,
            buttonColour: button,
            showPackages,
            themeId,
            brandMark,
            eyebrowText,
            announcementText,
            footerNote,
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
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast("Portal link copied.");
    } catch {
      setError("Your browser could not copy the link. Select and copy it below.");
    }
  }

  const buttonTextColour = readableTextColour(button);
  const previewStyle = {
    "--portal-bg": background,
    "--portal-accent": button,
    "--portal-accent-ink": buttonTextColour,
  } as CSSProperties;
  const previewPackages = packages.filter((item) => item.status === "active").slice(0, 2);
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
              <p className="muted">Choosing a theme loads its colours. Fine-tune them below.</p>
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
                      <span className="portal-theme-art-mark">WiFi</span>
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
              hint="Up to 8 characters, such as your initials."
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
              <Field id="portal-button" label="Button colour">
                <input
                  className="input portal-colour"
                  id="portal-button"
                  onChange={(event) => setButton(event.target.value)}
                  type="color"
                  value={button}
                />
              </Field>
            </div>
            <label className="check portal-check">
              <input
                checked={showPackages}
                onChange={(event) => setShowPackages(event.target.checked)}
                type="checkbox"
              />
              <span>Let guests buy packages on this page</span>
            </label>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="form-actions">
              <Button busy={busy} kind="primary" type="submit">
                Save draft
              </Button>
              <Button busy={busy} onClick={() => void save("publish")}>
                {initialSettings.published ? "Publish changes" : "Publish page"}
              </Button>
              {initialSettings.published ? (
                <Button busy={busy} onClick={() => void save("unpublish")}>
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
            <div className="portal-phone">
              <div className="portal-phone-chrome">Guest WiFi</div>
              <div
                className="public-portal-shell portal-preview-stage"
                data-portal-theme={themeId}
                style={previewStyle}
              >
                <div className="public-portal-card">
                  <PortalBrand
                    accountName={businessName}
                    announcementText={announcementText}
                    brandMark={brandMark}
                    eyebrowText={eyebrowText}
                    message={message}
                    preview
                    title={title || "Welcome to the WiFi"}
                  />
                  <fieldset className="portal-preview-tabs">
                    <legend className="sr-only">Preview access method</legend>
                    <button
                      aria-pressed={previewMode === "voucher"}
                      onClick={() => setPreviewMode("voucher")}
                      type="button"
                    >
                      Use a voucher
                    </button>
                    {showPackages ? (
                      <button
                        aria-pressed={previewMode === "buy"}
                        onClick={() => setPreviewMode("buy")}
                        type="button"
                      >
                        Buy a package
                      </button>
                    ) : null}
                  </fieldset>
                  {previewMode === "voucher" || !showPackages ? (
                    <div className="portal-preview-transaction">
                      <span>Six-digit voucher code</span>
                      <span className="portal-preview-input">000000</span>
                      <small>One code connects one device, once.</small>
                      <span className="portal-preview-cta">Connect to WiFi</span>
                    </div>
                  ) : (
                    <div className="portal-preview-transaction">
                      <span>Choose a package</span>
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
                      <span className="portal-preview-cta">Pay with mobile money</span>
                    </div>
                  )}
                  {supportPhone ? (
                    <p className="portal-support">Need help? {supportPhone}</p>
                  ) : null}
                  {footerNote ? <p className="portal-footer-note">{footerNote}</p> : null}
                  <p className="guest-brand">WiFi access by HashiNet</p>
                </div>
              </div>
            </div>
            <p className="portal-preview-caption">
              Preview only. Test payments and vouchers on the published page.
            </p>
          </aside>
        </div>
      </Panel>
    </div>
  );
}
