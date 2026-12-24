"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, Field, Panel, Pill, useToast } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import { readableTextColour } from "@/lib/portal-colours";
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();

  async function save(action: "save" | "publish" | "unpublish") {
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/portal", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessName,
        supportPhone,
        welcomeTitle: title,
        welcomeMessage: message,
        backgroundColour: background,
        buttonColour: button,
        showPackages,
        action,
      }),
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

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast("Portal link copied.");
    } catch {
      setError("Your browser could not copy the link. Select and copy it below.");
    }
  }

  const buttonTextColour = readableTextColour(button);
  const previewPackages = packages.filter((item) => item.status === "active").slice(0, 3);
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
          </div>
        </div>
      </Panel>

      <Panel className="wide" title="Edit the guest page">
        <div className="portal-editor">
          <form
            className="form portal-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void save("save");
            }}
          >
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
            <Field id="portal-support" label="Support mobile number (optional)">
              <input
                className="input"
                id="portal-support"
                type="tel"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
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
              <span>Show active packages on the guest page</span>
            </label>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="form-actions">
              <Button busy={busy} kind="primary" onClick={() => void save("save")}>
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

          <aside className="portal-preview-wrap" aria-label="Live guest page preview">
            <h2>Phone preview</h2>
            <div className="portal-preview" style={{ backgroundColor: background }}>
              <div className="portal-preview-card">
                <small>{businessName}</small>
                <h3>{title || "Welcome to the WiFi"}</h3>
                <p>{message || "Choose a package to get online."}</p>
                <label className="label" htmlFor="preview-voucher-code">
                  Six-digit voucher code
                </label>
                <input
                  className="input voucher-code-input"
                  id="preview-voucher-code"
                  placeholder="000000"
                  readOnly
                  aria-label="Voucher code preview"
                />
                <p className="note">One code connects one device, once.</p>
                {showPackages && previewPackages.length > 0 ? (
                  <div className="portal-preview-packages">
                    {previewPackages.map((item) => (
                      <div className="portal-preview-package" key={item.id}>
                        <span>
                          {item.name} · {formatDuration(item.duration_minutes)}
                        </span>
                        <b>{formatTzs(item.price_tzs)}</b>
                      </div>
                    ))}
                  </div>
                ) : null}
                <button
                  className="portal-preview-button"
                  style={{ backgroundColor: button, color: buttonTextColour }}
                  type="button"
                >
                  Connect to WiFi
                </button>
              </div>
            </div>
          </aside>
        </div>
      </Panel>
    </div>
  );
}
