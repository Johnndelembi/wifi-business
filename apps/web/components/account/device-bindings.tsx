"use client";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Button, Field, Panel, Pill, Table } from "@/components/ui/ui";
import { formatDateTime, formatDuration, formatTzs } from "@/lib/money";

type Row = Record<string, unknown>;
function record(v: unknown): Row | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Row) : null;
}
function text(v: unknown) {
  return typeof v === "string" ? v : "—";
}
export function DeviceBindings({
  initial,
  packages,
  accessPoints,
  initialError,
}: {
  initial: Row[];
  packages: { id: string; name: string; duration_minutes: number; price_tzs: number }[];
  accessPoints: { id: string; name: string; ssid_name: string }[];
  initialError: string;
}) {
  const [rows, setRows] = useState(initial),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false);
  const [mac, setMac] = useState(""),
    [ip, setIp] = useState(""),
    [pkg, setPkg] = useState(packages[0]?.id ?? ""),
    [ap, setAp] = useState(accessPoints[0]?.id ?? "");
  const load = useCallback(async () => {
    const response = await fetch("/api/account/bindings", { cache: "no-store" }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    if (response?.ok && Array.isArray(body?.bindings))
      setRows(
        body.bindings.flatMap((v) => {
          const row = record(v);
          return row === null ? [] : [row];
        }),
      );
  }, []);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15_000);
    return () => clearInterval(timer);
  }, [load]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/bindings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mac, ip, packageId: pkg, accessPointId: ap }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    if (!response?.ok) {
      setError(typeof body?.error === "string" ? body.error : "Could not save this binding.");
      setBusy(false);
      return;
    }
    setMac("");
    setIp("");
    await load();
    setBusy(false);
  }
  async function action(id: string, activate: boolean) {
    if (
      !window.confirm(
        activate
          ? "Authorize this package for this device without collecting a payment?"
          : "Stop this device’s internet access?",
      )
    )
      return;
    setBusy(true);
    setError("");
    const url = activate
      ? `/api/account/bindings/${encodeURIComponent(id)}/activate`
      : `/api/account/sessions/${encodeURIComponent(id)}/unauthenticate`;
    const response = await fetch(url, { method: "POST" }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    if (!response?.ok)
      setError(typeof body?.error === "string" ? body.error : "The action could not complete.");
    await load();
    setBusy(false);
  }
  return (
    <>
      <Panel title="Add a device binding">
        <form className="form" onSubmit={(e) => void save(e)}>
          <Field id="binding-mac" label="MAC address">
            <input
              className="input"
              id="binding-mac"
              value={mac}
              onChange={(e) => setMac(e.target.value)}
              placeholder="10:00:00:00:00:01"
              required
              maxLength={17}
            />
          </Field>
          <Field id="binding-ip" label="IP address">
            <input
              className="input"
              id="binding-ip"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              placeholder="192.0.2.1"
              required
              maxLength={15}
            />
          </Field>
          <Field id="binding-package" label="Package">
            <select
              className="input"
              id="binding-package"
              value={pkg}
              onChange={(e) => setPkg(e.target.value)}
              required
            >
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {formatDuration(p.duration_minutes)} · {formatTzs(p.price_tzs)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="binding-ap" label="Access point">
            <select
              className="input"
              id="binding-ap"
              value={ap}
              onChange={(e) => setAp(e.target.value)}
              required
            >
              {accessPoints.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.ssid_name}
                </option>
              ))}
            </select>
          </Field>
          <p className="note">
            Saving details does not grant access. Choose Authorize package below to grant this
            device access without payment. Bindings do not count as sales.
          </p>
          <Button type="submit" kind="primary" busy={busy} disabled={pkg === "" || ap === ""}>
            Save binding
          </Button>
        </form>
      </Panel>
      {error !== "" ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <Panel
        title="Your device bindings"
        right={
          <Button busy={busy} onClick={() => void load()}>
            Refresh
          </Button>
        }
      >
        {rows.length ? (
          <Table
            label="Device bindings"
            cols={[["Device"], ["Package"], ["Access point"], ["Status"], ["Expires"], ["Action"]]}
            rows={rows.map((row) => ({
              key: text(row.id),
              cells: [
                <span key="device" className="mono">
                  {text(row.device_mac)}
                  <small className="sub block">{text(row.device_ip)}</small>
                </span>,
                text(row.package_name_snapshot),
                text(row.access_point_name),
                <Pill
                  key="state"
                  kind={
                    row.session_state === "online" && row.connection_state === "online"
                      ? "ok"
                      : row.device_session_id === null
                        ? "neutral"
                        : "wait"
                  }
                >
                  {row.device_session_id === null
                    ? "Saved"
                    : row.session_state === "online"
                      ? row.connection_state === "online"
                        ? "Online"
                        : row.connection_state === "offline"
                          ? "Offline"
                          : "Status unknown"
                      : row.session_state === "access_pending"
                        ? "Waiting for device"
                        : text(row.session_state)}
                </Pill>,
                typeof row.access_expires_at === "string"
                  ? formatDateTime(row.access_expires_at)
                  : "Starts on activation",
                row.device_session_id === null || row.session_state === "access_pending" ? (
                  <Button
                    key="activate"
                    disabled={busy}
                    onClick={() => void action(text(row.id), true)}
                  >
                    {row.device_session_id === null ? "Authorize package" : "Retry activation"}
                  </Button>
                ) : row.session_state === "online" ? (
                  <Button
                    key="stop"
                    disabled={busy}
                    onClick={() => void action(text(row.device_session_id), false)}
                  >
                    Unauthenticate
                  </Button>
                ) : (
                  "—"
                ),
              ],
            }))}
          />
        ) : (
          <p>No device bindings yet.</p>
        )}
      </Panel>
    </>
  );
}
