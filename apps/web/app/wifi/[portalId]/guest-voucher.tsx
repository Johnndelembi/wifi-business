"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, Field, Pill } from "@/components/ui/ui";
import { formatDuration } from "@/lib/money";
import type { GuestConnection } from "@/lib/network/guest-connection";
import {
  newVoucherSessionToken,
  readVoucherSession,
  removeVoucherSession,
  saveVoucherSession,
} from "@/lib/vouchers/guest-session";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function GuestVoucher({
  portalId,
  connection,
  buttonColour,
  buttonTextColour,
  connectButtonLabel,
  newVoucherLabel,
}: {
  portalId: string;
  connection: GuestConnection | null;
  buttonColour: string;
  buttonTextColour: string;
  connectButtonLabel: string;
  newVoucherLabel: string;
}) {
  const [code, setCode] = useState(""),
    [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<"access_pending" | "online" | "expired" | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [name, setName] = useState(""),
    [minutes, setMinutes] = useState(0);
  const [expiresAt, setExpiresAt] = useState<number | null>(null),
    [remaining, setRemaining] = useState(0);
  const retryToken = useRef<string | null>(null);
  const storageKey = `hashinet:voucher:${portalId}:${connection?.storageKey ?? "unconnected"}`;

  useEffect(() => {
    const saved = readVoucherSession(storageKey);
    if (saved !== null) {
      retryToken.current = saved;
      setToken(saved);
      setStatus("access_pending");
    }
  }, [storageKey]);
  useEffect(() => {
    if (token === null) return;
    let active = true,
      timer: ReturnType<typeof setTimeout> | null = null;
    async function poll() {
      const response = await fetch("/api/public/vouchers", {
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
        if (typeof body.packageName === "string") setName(body.packageName);
        if (typeof body.durationMinutes === "number") setMinutes(body.durationMinutes);
        if (typeof body.expiresAt === "string") setExpiresAt(new Date(body.expiresAt).getTime());
        if (body.status === "expired") return;
      } else if (response?.status === 404) {
        removeVoucherSession(storageKey);
        retryToken.current = null;
        setToken(null);
        setStatus(null);
        return;
      }
      if (active) timer = setTimeout(() => void poll(), body?.status === "online" ? 10_000 : 2500);
    }
    void poll();
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [token, storageKey]);
  useEffect(() => {
    if (status !== "online" || expiresAt === null) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) setStatus("expired");
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [status, expiresAt]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (connection === null) {
      setError("Refresh this WiFi sign-in page to identify your device before connecting.");
      return;
    }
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
    const response = await fetch("/api/public/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portalId, code, token: secret, connectionTicket: connection.ticket }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    setBusy(false);
    if (response === null || !response.ok) {
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not reach the server. Try this code again.",
      );
      return;
    }
    setCode("");
    setStatus("access_pending");
    setToken(secret);
  }
  function startAgain() {
    removeVoucherSession(storageKey);
    retryToken.current = null;
    setToken(null);
    setStatus(null);
    setExpiresAt(null);
    setError("");
  }
  if (status !== null)
    return (
      <section className="public-payment-state" role="status" aria-live="polite">
        <Pill kind={status === "online" ? "ok" : status === "expired" ? "neutral" : "wait"}>
          {status === "online" ? "Online" : status === "expired" ? "Expired" : "Connecting"}
        </Pill>
        <h2>
          {status === "online"
            ? "You’re connected"
            : status === "expired"
              ? "Your access has ended"
              : "Connecting to WiFi…"}
        </h2>
        <p>
          {status === "access_pending"
            ? "Your voucher is accepted. Waiting for the WiFi controller to connect this device."
            : status === "expired"
              ? "This code has been used. Enter a new voucher to reconnect."
              : `${name} · ${formatDuration(minutes)}`}
        </p>
        {status === "online" && expiresAt !== null ? (
          <p>
            {Math.floor(remaining / 60)} min {remaining % 60} sec remaining
          </p>
        ) : null}
        {status === "expired" ? (
          <Button className="voucher-retry-button" onClick={startAgain}>
            {newVoucherLabel}
          </Button>
        ) : null}
      </section>
    );
  return (
    <form className="form" onSubmit={(event) => void connect(event)}>
      <Field
        id="guest-voucher-code"
        label="Six-digit voucher code"
        hint="One code connects one device, once."
      >
        <input
          className="input voucher-code-input"
          id="guest-voucher-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
          required
        />
      </Field>
      {error !== "" ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        busy={busy}
        className="voucher-connect-button"
        kind="primary"
        disabled={connection === null}
        type="submit"
        style={{ backgroundColor: buttonColour, color: buttonTextColour }}
      >
        {connectButtonLabel}
      </Button>
    </form>
  );
}
