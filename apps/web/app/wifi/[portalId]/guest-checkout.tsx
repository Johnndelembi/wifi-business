"use client";

import { type CSSProperties, type FormEvent, useEffect, useState } from "react";
import { PortalBrand } from "@/components/portal/portal-brand";
import { Button, Field, Pill } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import type { GuestConnection } from "@/lib/network/guest-connection";
import { activePortalChoice } from "@/lib/portal-choice";
import { highContrastTextColour } from "@/lib/portal-colours";
import type { PortalThemeId } from "@/lib/portal-themes";
import type { Database } from "@/lib/supabase/database.types";
import { GuestVoucher } from "./guest-voucher";
import { GuestFreeTime } from "./guest-free-time";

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
type DeviceLookupIssue =
  | "open_wifi_signin"
  | "network_unavailable"
  | "controller_unavailable"
  | "device_not_confirmed";
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function statusMessage(status: GuestStatus, showVouchers: boolean) {
  if (status === "access_ended")
    return showVouchers
      ? "Your package access has ended. Choose a new package or use a new voucher to reconnect."
      : "Your package access has ended. Choose a new package to reconnect.";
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
  buttonTextColour,
  secondaryButtonColour,
  secondaryButtonTextColour,
  buttonLayout,
  buttonShape,
  textAlignment,
  themeId,
  brandMark,
  logoUrl,
  logoPosition,
  eyebrowText,
  announcementText,
  footerNote,
  voucherTabLabel,
  buyTabLabel,
  connectButtonLabel,
  payButtonLabel,
  retryPaymentLabel,
  newVoucherLabel,
  choosePackageLabel,
  chooseAnotherPackageLabel,
  showVouchers,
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
  buttonTextColour: string;
  secondaryButtonColour: string;
  secondaryButtonTextColour: string;
  buttonLayout: "row" | "stack";
  buttonShape: "square" | "soft" | "pill";
  textAlignment: "left" | "center" | "right";
  themeId: PortalThemeId;
  brandMark: string;
  logoUrl: string | null;
  logoPosition: "left" | "center" | "right" | "hidden";
  eyebrowText: string;
  announcementText: string;
  footerNote: string;
  voucherTabLabel: string;
  buyTabLabel: string;
  connectButtonLabel: string;
  payButtonLabel: string;
  retryPaymentLabel: string;
  newVoucherLabel: string;
  choosePackageLabel: string;
  chooseAnotherPackageLabel: string;
  showVouchers: boolean;
  showPackages: boolean;
  packages: Package[];
  connection: GuestConnection | null;
}) {
  const [mode, setMode] = useState<"voucher" | "buy">("voucher");
  const [activeConnection, setActiveConnection] = useState(connection);
  const [deviceLookup, setDeviceLookup] = useState<"checking" | "ready" | "unavailable">(
    connection === null ? "checking" : "ready",
  );
  const [lookupIssue, setLookupIssue] = useState<DeviceLookupIssue | null>(null);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [selectedPackage, setSelectedPackage] = useState(packages[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<GuestStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [freeTimeClaimed, setFreeTimeClaimed] = useState(false);
  const [statusDetails, setStatusDetails] = useState<{
    amountTzs: number;
    packageName: string;
    durationMinutes: number;
  } | null>(null);
  const portalStyle = {
    "--portal-bg": backgroundColour,
    "--portal-accent": buttonColour,
    "--portal-accent-ink": buttonTextColour,
    "--portal-secondary": secondaryButtonColour,
    "--portal-secondary-ink": secondaryButtonTextColour,
    "--portal-device-retry-ink": highContrastTextColour(secondaryButtonColour),
    "--portal-free-claim-ink": highContrastTextColour(buttonColour),
  } as CSSProperties;

  useEffect(() => {
    if (activeConnection !== null) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let currentAbort: AbortController | null = null;
    const deadline = Date.now() + 15_000;
    const parameters = new URLSearchParams(window.location.search);
    parameters.set("portalId", portalId);
    parameters.set("_lookup", String(lookupAttempt));
    const findDevice = async () => {
      attempts += 1;
      const abort = new AbortController();
      currentAbort = abort;
      const timeout = setTimeout(() => abort.abort(), 8000);
      const response = await fetch(`/api/public/connection?${parameters.toString()}`, {
        cache: "no-store",
        signal: abort.signal,
      }).catch(() => null);
      clearTimeout(timeout);
      if (currentAbort === abort) currentAbort = null;
      if (!active) return;
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (!active) return;
      const found = record(body?.connection);
      if (
        response?.ok &&
        typeof found?.ticket === "string" &&
        typeof found.storageKey === "string"
      ) {
        setActiveConnection({ ticket: found.ticket, storageKey: found.storageKey });
        setDeviceLookup("ready");
        return;
      }
      const reason = body?.reason;
      const issue: DeviceLookupIssue =
        reason === "open_wifi_signin" ||
        reason === "network_unavailable" ||
        reason === "controller_unavailable" ||
        reason === "device_not_confirmed"
          ? reason
          : response?.status === 400
            ? "open_wifi_signin"
            : response?.status === 503 || response === null
              ? "controller_unavailable"
              : "device_not_confirmed";
      if (
        response?.status !== 400 &&
        response?.status !== 404 &&
        issue !== "network_unavailable" &&
        attempts < 6 &&
        Date.now() < deadline
      )
        timer = setTimeout(() => void findDevice(), 2000);
      else {
        setLookupIssue(issue);
        setDeviceLookup("unavailable");
      }
    };
    void findDevice();
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      currentAbort?.abort();
    };
  }, [activeConnection, lookupAttempt, portalId]);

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

  function retryDeviceLookup() {
    setLookupIssue(null);
    setDeviceLookup("checking");
    setLookupAttempt((attempt) => attempt + 1);
  }

  const packageActive = packages.find((item) => item.id === selectedPackage) ?? null;
  const deviceReady = deviceLookup === "ready" && activeConnection !== null;
  const activeMode = activePortalChoice(mode, showVouchers, showPackages);
  return (
    <main
      className="public-portal-shell"
      data-button-layout={buttonLayout}
      data-button-shape={buttonShape}
      data-logo-position={logoPosition}
      data-portal-theme={themeId}
      data-text-alignment={textAlignment}
      style={portalStyle}
    >
      <section className="public-portal-card" aria-labelledby="guest-portal-title">
        {deviceReady ? (
          <GuestFreeTime
            key={activeConnection.storageKey}
            portalId={portalId}
            connection={activeConnection}
            onClaimedChange={setFreeTimeClaimed}
            showVouchers={showVouchers}
            showPackages={showPackages}
          />
        ) : null}
        <PortalBrand
          accountName={accountName}
          announcementText={announcementText}
          brandMark={brandMark}
          eyebrowText={eyebrowText}
          logoPosition={logoPosition}
          logoUrl={logoUrl}
          message={message}
          title={title}
        />

        {deviceReady && !freeTimeClaimed && activeMode !== null ? (
          <fieldset className="portal-access-tabs" aria-label="Choose how to connect">
            {showVouchers ? (
              <Button aria-pressed={activeMode === "voucher"} onClick={() => setMode("voucher")}>
                {voucherTabLabel}
              </Button>
            ) : null}
            {showPackages ? (
              <Button aria-pressed={activeMode === "buy"} onClick={() => setMode("buy")}>
                {buyTabLabel}
              </Button>
            ) : null}
          </fieldset>
        ) : null}
        {!deviceReady ? (
          <>
            <p className="portal-device-status" role="status">
              {deviceLookup === "checking"
                ? "Checking this device with the WiFi controller…"
                : lookupIssue === "open_wifi_signin"
                  ? "This page is missing device details from the WiFi sign-in. Rejoin the guest WiFi and open its sign-in prompt again."
                  : lookupIssue === "network_unavailable"
                    ? "This guest WiFi is not ready yet. Ask the WiFi owner to check the access point."
                    : lookupIssue === "controller_unavailable"
                      ? "The WiFi controller could not complete the check. Try again shortly."
                      : "The WiFi controller has not confirmed this device yet. Stay on the guest WiFi and check again."}
            </p>
            <Button className="portal-device-retry" onClick={retryDeviceLookup}>
              Check device again
            </Button>
          </>
        ) : null}
        {deviceReady && !freeTimeClaimed && activeMode === null ? (
          <div className="public-payment-state" role="status">
            <p>
              Voucher and purchase options are unavailable right now. Ask the WiFi owner about
              access.
            </p>
          </div>
        ) : null}
        {deviceReady && !freeTimeClaimed && showVouchers ? (
          <div hidden={activeMode !== "voucher"}>
            <GuestVoucher
              portalId={portalId}
              connection={activeConnection}
              buttonColour={buttonColour}
              buttonTextColour={buttonTextColour}
              connectButtonLabel={connectButtonLabel}
              newVoucherLabel={newVoucherLabel}
            />
          </div>
        ) : null}
        {!deviceReady || freeTimeClaimed || activeMode !== "buy" ? null : packages.length === 0 ? (
          <div className="public-payment-state">
            <p>No packages are available right now. Please try again later.</p>
          </div>
        ) : (
          <form className="form guest-buy-form" onSubmit={(event) => void startPayment(event)}>
            <fieldset className="guest-packages" disabled={token !== null || busy}>
              <legend>{choosePackageLabel}</legend>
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
                ? choosePackageLabel
                : `${payButtonLabel} · ${formatTzs(packageActive.price_tzs)}`}
            </Button>
          </form>
        )}

        {deviceReady && activeMode === "buy" && status !== null ? (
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
            <p>{statusMessage(status, showVouchers)}</p>
            {statusDetails !== null ? (
              <p>
                {statusDetails.packageName} · {formatDuration(statusDetails.durationMinutes)} ·{" "}
                {formatTzs(statusDetails.amountTzs)}
              </p>
            ) : null}
            {status === "failed" || status === "expired" || status === "access_ended" ? (
              <Button className="portal-retry-button" onClick={retry}>
                {status === "access_ended" ? chooseAnotherPackageLabel : retryPaymentLabel}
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
      </section>
    </main>
  );
}
