"use client";

import { useEffect, useRef, useState } from "react";
import { FreeTimeOfferContent } from "@/components/portal/free-time-offer-content";
import { Pill } from "@/components/ui/ui";
import { formatDuration } from "@/lib/money";
import type { GuestConnection } from "@/lib/network/guest-connection";
import { DEFAULT_FREE_TIME_OFFER_COPY, parseFreeTimeOfferCopy } from "@/lib/portal-free-time";
import {
  newVoucherSessionToken,
  readVoucherSession,
  removeVoucherSession,
  saveVoucherSession,
} from "@/lib/vouchers/guest-session";

type Status = "access_pending" | "online" | "expired";
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function GuestFreeTime({
  portalId,
  connection,
  onClaimedChange,
  showVouchers,
  showPackages,
}: {
  portalId: string;
  connection: GuestConnection;
  onClaimedChange: (claimed: boolean) => void;
  showVouchers: boolean;
  showPackages: boolean;
}) {
  const storageKey = `hashinet:free-time:${portalId}:${connection.storageKey}`;
  const retryToken = useRef<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [copy, setCopy] = useState(DEFAULT_FREE_TIME_OFFER_COPY);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = readVoucherSession(storageKey);
    if (saved !== null) {
      retryToken.current = saved;
      setToken(saved);
      setStatus("access_pending");
      setDismissed(true);
      onClaimedChange(true);
    }
    setRestored(true);
  }, [storageKey, onClaimedChange]);

  useEffect(() => {
    if (!restored || token !== null || status !== null || dismissed) return;
    let active = true;
    void (async () => {
      const response = await fetch("/api/public/free-time/offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portalId, connectionTicket: connection.ticket }),
        cache: "no-store",
      }).catch(() => null);
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (
        active &&
        response?.ok &&
        body?.eligible === true &&
        typeof body.durationMinutes === "number"
      ) {
        setMinutes(body.durationMinutes);
        setCopy(parseFreeTimeOfferCopy(body.offerCopy) ?? DEFAULT_FREE_TIME_OFFER_COPY);
      }
    })();
    return () => {
      active = false;
    };
  }, [restored, token, status, dismissed, portalId, connection.ticket]);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    async function poll() {
      const response = await fetch("/api/public/free-time", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }).catch(() => null);
      if (!active) return;
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (
        response?.ok &&
        (body?.status === "access_pending" ||
          body?.status === "online" ||
          body?.status === "expired")
      ) {
        setStatus(body.status);
        if (typeof body.durationMinutes === "number") setMinutes(body.durationMinutes);
        if (typeof body.expiresAt === "string") setExpiresAt(body.expiresAt);
        if (body.status === "expired") {
          removeVoucherSession(storageKey);
          retryToken.current = null;
          setToken(null);
          onClaimedChange(false);
          return;
        }
      } else if (response?.status === 404) {
        removeVoucherSession(storageKey);
        retryToken.current = null;
        setToken(null);
        setStatus(null);
        setDismissed(false);
        onClaimedChange(false);
        return;
      }
      if (active) timer = setTimeout(() => void poll(), body?.status === "online" ? 10_000 : 2500);
    }
    void poll();
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [token, storageKey, onClaimedChange]);

  function dismiss() {
    setDismissed(true);
  }

  async function claim() {
    if (busy || minutes === null) return;
    setBusy(true);
    setError("");
    let secret: string;
    try {
      secret = retryToken.current ?? newVoucherSessionToken();
    } catch {
      setBusy(false);
      setError(
        "This browser could not prepare a secure connection. Open the WiFi sign-in page in your phone's browser.",
      );
      return;
    }
    retryToken.current = secret;
    saveVoucherSession(storageKey, secret);
    const response = await fetch("/api/public/free-time", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portalId, token: secret, connectionTicket: connection.ticket }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    setBusy(false);
    if (response === null || !response.ok) {
      if (response?.status === 409) {
        removeVoucherSession(storageKey);
        retryToken.current = null;
      }
      setError(
        typeof body?.error === "string" ? body.error : "Could not start free access. Try again.",
      );
      return;
    }
    setToken(secret);
    setStatus("access_pending");
    setDismissed(true);
    onClaimedChange(true);
  }

  return (
    <>
      {minutes !== null && !dismissed && status === null ? (
        <section className="public-free-time-offer" aria-labelledby="free-time-title">
          <FreeTimeOfferContent
            minutes={minutes}
            copy={copy}
            busy={busy}
            error={error}
            onClaim={() => void claim()}
            onDismiss={dismiss}
          />
        </section>
      ) : null}
      {status !== null ? (
        <section className="public-payment-state" role="status" aria-live="polite">
          <Pill kind={status === "online" ? "ok" : status === "expired" ? "neutral" : "wait"}>
            {status === "online" ? "Online" : status === "expired" ? "Expired" : "Connecting"}
          </Pill>
          <h2>
            {status === "online"
              ? "Free WiFi is active"
              : status === "expired"
                ? "Free time ended"
                : "Connecting to WiFi…"}
          </h2>
          <p>
            {status === "online"
              ? `${minutes === null ? "Free access" : formatDuration(minutes)} was granted to this device.`
              : status === "expired"
                ? showVouchers && showPackages
                  ? "Choose a package or voucher to reconnect."
                  : showVouchers
                    ? "Use a voucher to reconnect."
                    : showPackages
                      ? "Choose a package to reconnect."
                      : "Ask the WiFi owner about reconnecting."
                : "Your free time is reserved. Waiting for controller confirmation."}
          </p>
          {status === "online" && expiresAt ? (
            <p>
              Access ends{" "}
              {new Intl.DateTimeFormat("en-TZ", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Africa/Dar_es_Salaam",
              }).format(new Date(expiresAt))}
              .
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
