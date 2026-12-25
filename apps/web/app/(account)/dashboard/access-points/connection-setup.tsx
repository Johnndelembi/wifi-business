"use client";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Field } from "@/components/ui/ui";
import type { ManagedAccessPoint } from "@/lib/network/access-point-fields";

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function ConnectionSetup({
  item,
  changed,
}: {
  item: ManagedAccessPoint;
  changed: () => void;
}) {
  const [informUrl, setInformUrl] = useState<string | null>(null),
    [loadError, setLoadError] = useState("Preparing your controller address…"),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [copied, setCopied] = useState(false),
    [confirmed, setConfirmed] = useState(
      item.adoption_confirmed_at === null && item.inform_confirmed_at !== null,
    ),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [macAddress, setMacAddress] = useState(item.registered_mac ?? ""),
    [busy, setBusy] = useState(false);
  const reconnecting = item.adoption_confirmed_at !== null;
  const needsLogin =
    item.setup_state === "needs_credentials" ||
    (reconnecting && (item.readoption_requested_at === null || item.setup_state === "failed"));
  useEffect(() => {
    let active = true,
      loaded = false;
    async function load() {
      if (loaded) return;
      const response = await fetch(`/api/account/access-points/${item.id}`, {
        cache: "no-store",
      }).catch(() => null);
      const body = response === null ? null : object(await response.json().catch(() => null));
      if (!active) return;
      if (response?.ok && typeof body?.informUrl === "string") {
        setInformUrl(body.informUrl);
        setLoadError("");
        loaded = true;
      } else
        setLoadError(
          typeof body?.error === "string"
            ? body.error
            : typeof body?.message === "string"
              ? body.message
              : "The controller address is unavailable. Checking again shortly.",
        );
    }
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [item.id]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (informUrl === null || !confirmed) return;
    if ((username !== "" || password !== "") && (username.trim() === "" || password === "")) {
      setError("Enter both the AP admin username and password.");
      return;
    }
    setBusy(true);
    if (macAddress.trim() !== "" && macAddress !== item.registered_mac) {
      const update = await fetch(`/api/account/access-points/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: item.name, ssidName: item.ssid_name, macAddress }),
      }).catch(() => null);
      if (!update?.ok) {
        const body = update === null ? null : object(await update.json().catch(() => null));
        setError(
          typeof body?.error === "string"
            ? body.error
            : "Could not save this MAC address. Try again.",
        );
        setBusy(false);
        return;
      }
    }
    const response = await fetch(`/api/account/access-points/${item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "onboard",
        informConfigured: true,
        ...(reconnecting ? { reconnectConfirmed: true } : {}),
        ...(username !== "" && password !== ""
          ? { deviceUsername: username, devicePassword: password }
          : {}),
      }),
    }).catch(() => null);
    const body = response === null ? null : object(await response.json().catch(() => null));
    setPassword("");
    setBusy(false);
    if (!response?.ok)
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not check the AP connection. Try again.",
      );
    else {
      setMessage("Connection check queued. AP status updates automatically.");
      changed();
    }
  }

  return (
    <details className="ap-connect" open>
      <summary>{reconnecting ? "Reconnect access point" : "Connect access point"}</summary>
      <ol>
        <li>
          Open the AP’s management page. Sign in with its admin login, or create one if this is its
          first setup.
        </li>
        <li>
          Open <b>System → Controller Settings → Controller Inform URL</b>.
        </li>
        <li>Paste the address below and save. Keep the AP powered on with internet access.</li>
      </ol>
      {informUrl === null ? (
        <p className="note" role="status">
          {loadError}
        </p>
      ) : (
        <>
          <Field
            id={`inform-${item.id}`}
            label="Controller Inform URL"
            hint="Copy the complete address into your AP. It belongs to your HashiNet account."
          >
            <input
              className="input mono"
              id={`inform-${item.id}`}
              value={informUrl}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </Field>
          <Button
            onClick={() => {
              void navigator.clipboard
                .writeText(informUrl)
                .then(() => setCopied(true))
                .catch(() => setError("Select the address above and copy it manually."));
            }}
          >
            {copied ? "Copied" : "Copy address"}
          </Button>
        </>
      )}
      <form className="form" onSubmit={(event) => void connect(event)}>
        {item.registered_mac === null ? (
          <Field
            id={`connect-mac-${item.id}`}
            label="Sticker MAC address (optional)"
            hint="Some APs do not report a serial until adopted. Add the sticker MAC if HashiNet cannot identify yours."
          >
            <input
              className="input mono"
              id={`connect-mac-${item.id}`}
              value={macAddress}
              maxLength={17}
              autoComplete="off"
              onChange={(event) => setMacAddress(event.target.value)}
            />
          </Field>
        ) : null}
        {needsLogin || item.setup_state === "failed" ? (
          <>
            <p className="note">
              To authenticate adoption, enter the same admin login you use on the AP’s management
              page. HashiNet encrypts it and removes it after adoption is confirmed.
            </p>
            <Field id={`ap-user-${item.id}`} label="AP admin username">
              <input
                className="input"
                id={`ap-user-${item.id}`}
                value={username}
                autoComplete="off"
                maxLength={64}
                required={needsLogin}
                onChange={(event) => setUsername(event.target.value)}
              />
            </Field>
            <Field id={`ap-password-${item.id}`} label="AP admin password">
              <input
                className="input"
                id={`ap-password-${item.id}`}
                type="password"
                value={password}
                autoComplete="new-password"
                maxLength={64}
                required={needsLogin}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
          </>
        ) : null}
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            required
          />{" "}
          {reconnecting
            ? "I saved this Controller Inform URL on my AP and authorize reconnecting it to this account."
            : "I saved this Controller Inform URL on my AP."}
        </label>
        <Button kind="primary" type="submit" busy={busy} disabled={informUrl === null}>
          {needsLogin
            ? reconnecting
              ? "Authenticate and reconnect"
              : "Authenticate and connect"
            : item.adoption_started_at === null
              ? "Check connection"
              : "Retry connection"}
        </Button>
        {error !== "" ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {message !== "" ? <p role="status">{message}</p> : null}
      </form>
    </details>
  );
}
