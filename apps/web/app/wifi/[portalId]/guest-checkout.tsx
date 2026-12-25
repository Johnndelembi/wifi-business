"use client";

import { type CSSProperties, type FormEvent, useEffect, useState } from "react";
import { PortalBrand } from "@/components/portal/portal-brand";
import { Button, Field, Pill } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import type { GuestConnection } from "@/lib/network/guest-connection";
import { readableTextColour } from "@/lib/portal-colours";
import type { PortalThemeId } from "@/lib/portal-themes";
import type { Database } from "@/lib/supabase/database.types";
import { GuestVoucher } from "./guest-voucher";

type Package = Database["public"]["Tables"]["voucher_packages"]["Row"];
type GuestStatus =
  | "created"
  | "pending"
  | "succeeded"
  | "failed"
  | "expired"
  | "paid_waiting_for_controller"
  | "online"
  | "access_ended";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function statusMessage(status: GuestStatus) {
  if (status === "access_ended")
    return "Your package access has ended. Choose a new package or use a new voucher to reconnect.";
  if (status === "online") return "This device is online. Enjoy your connection.";
  if (status === "created")
    return "We are checking the payment request. Keep this page open while it starts.";
  if (status === "paid_waiting_for_controller")
    return "Payment received. Your device is waiting for the WiFi controller to confirm access.";
  if (status === "failed")
    return "The payment was not completed. You can choose a package and try again.";
  if (status === "expired") return "The payment request expired. You can start a new request.";
  return "Check your phone and approve the mobile-money request.";
}

export function GuestCheckout({
  portalId,
  supportPhone,
  accountName,
  title,
  message,
  backgroundColour,
  buttonColour,
  themeId,
  brandMark,
  eyebrowText,
  announcementText,
  footerNote,
  showPackages,
  packages,
  connection,
}: {
  portalId: string;
  supportPhone: string | null;
  accountName: string;
  title: string;
  message: string;
  backgroundColour: string;
  buttonColour: string;
  themeId: PortalThemeId;
  brandMark: string;
  eyebrowText: string;
  announcementText: string;
  footerNote: string;
  showPackages: boolean;
  packages: Package[];
  connection: GuestConnection | null;
}) {
  const [mode, setMode] = useState<"voucher" | "buy">("voucher");
  const [activeConnection, setActiveConnection] = useState(connection);
  const [deviceLookup, setDeviceLookup] = useState<"checking" | "ready" | "unavailable">(
    connection === null ? "checking" : "ready",
  );
  const [selectedPackage, setSelectedPackage] = useState(packages[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<GuestStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusDetails, setStatusDetails] = useState<{
    amountTzs: number;
    packageName: string;
    durationMinutes: number;
  } | null>(null);
  const buttonTextColour = readableTextColour(buttonColour);
  const portalStyle = {
    "--portal-bg": backgroundColour,
    "--portal-accent": buttonColour,
    "--portal-accent-ink": buttonTextColour,
  } as CSSProperties;

  useEffect(() => {
    if (activeConnection !== null) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const deadline = Date.now() + 35_000;
    const parameters = new URLSearchParams(window.location.search);
    parameters.set("portalId", portalId);
    const findDevice = async () => {
      attempts += 1;
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 8000);
      const response = await fetch(`/api/public/connection?${parameters.toString()}`, {
        cache: "no-store",
        signal: abort.signal,
      }).catch(() => null);
      clearTimeout(timeout);
      if (!active) return;
      const body = response?.ok ? record(await response.json().catch(() => null)) : null;
      if (!active) return;
      const found = record(body?.connection);
      if (typeof found?.ticket === "string" && typeof found.storageKey === "string") {
        setActiveConnection({ ticket: found.ticket, storageKey: found.storageKey });
        setDeviceLookup("ready");
        return;
      }
      if (
        response?.status !== 400 &&
        response?.status !== 404 &&
        attempts < 15 &&
        Date.now() < deadline
      )
        timer = setTimeout(() => void findDevice(), 2000);
      else setDeviceLookup("unavailable");
    };
    void findDevice();
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [activeConnection, portalId]);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      const response = await fetch("/api/public/checkout", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }).catch(() => null);
      if (response?.ok) {
        const value = record(await response.json().catch(() => null));
        const nextStatus = value?.status;
        if (
          nextStatus === "created" ||
          nextStatus === "pending" ||
          nextStatus === "succeeded" ||
          nextStatus === "failed" ||
          nextStatus === "expired" ||
          nextStatus === "paid_waiting_for_controller" ||
          nextStatus === "online" ||
          nextStatus === "access_ended"
        ) {
          if (active) {
            setStatus(nextStatus);
            if (
              typeof value?.amountTzs === "number" &&
              typeof value.packageName === "string" &&
              typeof value.durationMinutes === "number"
            ) {
              setStatusDetails({
                amountTzs: value.amountTzs,
                packageName: value.packageName,
                durationMinutes: value.durationMinutes,
              });
            }
            if (
              nextStatus === "access_ended" ||
              nextStatus === "failed" ||
              nextStatus === "expired"
            )
              return;
          }
        }
      }
      if (active) timer = setTimeout(() => void poll(), 2500);
    };
    void poll();
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [token]);

  async function startPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeConnection === null) {
      setError("This device is still being identified. Keep this WiFi sign-in page open.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch("/api/public/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        portalId,
        packageId: selectedPackage,
        phone,
        connectionTicket: activeConnection.ticket,
      }),
    }).catch(() => null);
    setBusy(false);
    if (response === null) {
      setError(
        "The payment request could not reach the server. Check your connection and try again.",
      );
      return;
    }
    const body = record(await response.json().catch(() => null));
    if (!response.ok || typeof body?.token !== "string") {
      setError(
        typeof body?.error === "string" ? body.error : "The payment request could not start.",
      );
      return;
    }
    setToken(body.token);
    setStatus(body.status === "created" ? "created" : "pending");
  }

  function retry() {
    setToken(null);
    setStatus(null);
    setStatusDetails(null);
    setError("");
  }

  const packageActive = packages.find((item) => item.id === selectedPackage) ?? null;
  return (
    <main className="public-portal-shell" data-portal-theme={themeId} style={portalStyle}>
      <section className="public-portal-card" aria-labelledby="guest-portal-title">
        <PortalBrand
          accountName={accountName}
          announcementText={announcementText}
          brandMark={brandMark}
          eyebrowText={eyebrowText}
          message={message}
          title={title}
        />

        <fieldset className="portal-access-tabs" aria-label="Choose how to connect">
          <Button aria-pressed={mode === "voucher"} onClick={() => setMode("voucher")}>
            Use a voucher
          </Button>
          {showPackages ? (
            <Button aria-pressed={mode === "buy"} onClick={() => setMode("buy")}>
              Buy a package
            </Button>
          ) : null}
        </fieldset>
        {deviceLookup === "checking" ? (
          <p className="portal-device-status" role="status">
            Identifying this device on the guest WiFi…
          </p>
        ) : deviceLookup === "unavailable" ? (
          <p className="portal-device-status" role="status">
            This device did not appear in the WiFi controller yet. Stay on the guest WiFi and reopen
            its sign-in page.
          </p>
        ) : null}
        <div hidden={mode !== "voucher"}>
          <GuestVoucher
            portalId={portalId}
            connection={activeConnection}
            buttonColour={buttonColour}
          />
        </div>
        {mode !== "buy" ? null : !showPackages ? (
          <div className="public-payment-state">
            <p>Ask the WiFi owner for a voucher to connect.</p>
          </div>
        ) : packages.length === 0 ? (
          <div className="public-payment-state">
            <p>No packages are available right now. Please try again later.</p>
          </div>
        ) : (
          <form className="form guest-buy-form" onSubmit={(event) => void startPayment(event)}>
            <fieldset className="guest-packages" disabled={token !== null || busy}>
              <legend>Choose a package</legend>
              {packages.map((item) => (
                <label className="public-package-choice" key={item.id}>
                  <input
                    checked={selectedPackage === item.id}
                    name="package"
                    onChange={() => setSelectedPackage(item.id)}
                    type="radio"
                    value={item.id}
                  />
                  <span>
                    <b>
                      {item.name} · {formatDuration(item.duration_minutes)}
                    </b>
                    <b>{formatTzs(item.price_tzs)}</b>
                  </span>
                </label>
              ))}
            </fieldset>
            <Field
              id="guest-mobile-number"
              label="Mobile number"
              hint="Enter the number you want to pay with."
            >
              <input
                autoComplete="tel"
                className="input"
                disabled={token !== null || busy}
                id="guest-mobile-number"
                onChange={(event) => setPhone(event.target.value)}
                required
                type="tel"
                value={phone}
              />
            </Field>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button
              busy={busy}
              className="guest-pay-button"
              disabled={token !== null || activeConnection === null}
              kind="primary"
              style={{ backgroundColor: buttonColour, color: buttonTextColour }}
              type="submit"
            >
              {packageActive === null
                ? "Choose a package"
                : `Pay ${formatTzs(packageActive.price_tzs)}`}
            </Button>
          </form>
        )}

        {mode === "buy" && status !== null ? (
          <div className="public-payment-state" aria-live="polite" role="status">
            <div className="guest-status-title">
              <b>
                {status === "online"
                  ? "Connected"
                  : status === "access_ended"
                    ? "Access ended"
                    : status === "paid_waiting_for_controller"
                      ? "Payment confirmed"
                      : status === "created"
                        ? "Starting payment"
                        : status === "failed" || status === "expired"
                          ? "Payment not completed"
                          : "Waiting for approval"}
              </b>
              <Pill
                kind={
                  status === "online"
                    ? "ok"
                    : status === "failed" || status === "expired"
                      ? "bad"
                      : status === "paid_waiting_for_controller"
                        ? "wait"
                        : "neutral"
                }
              >
                {status === "paid_waiting_for_controller"
                  ? "Waiting for WiFi"
                  : status === "access_ended"
                    ? "Access ended"
                    : status}
              </Pill>
            </div>
            <p>{statusMessage(status)}</p>
            {statusDetails !== null ? (
              <p>
                {statusDetails.packageName} · {formatDuration(statusDetails.durationMinutes)} ·{" "}
                {formatTzs(statusDetails.amountTzs)}
              </p>
            ) : null}
            {status === "failed" || status === "expired" || status === "access_ended" ? (
              <Button onClick={retry}>
                {status === "access_ended" ? "Choose another package" : "Try another payment"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {supportPhone !== null ? (
          <p className="portal-support">
            Need help? <a href={`tel:${supportPhone}`}>{supportPhone}</a>
          </p>
        ) : null}
        {footerNote ? <p className="portal-footer-note">{footerNote}</p> : null}
        <p className="guest-brand">WiFi access by HashiNet</p>
      </section>
    </main>
  );
}
