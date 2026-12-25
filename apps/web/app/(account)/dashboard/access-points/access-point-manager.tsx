"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, Field, Panel, Pill } from "@/components/ui/ui";
import type { ManagedAccessPoint } from "@/lib/network/access-point-fields";
import { ConnectionSetup } from "./connection-setup";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function ap(value: unknown): value is ManagedAccessPoint {
  const row = record(value);
  if (row === null) return false;
  for (const key of ["id", "name", "serial_number", "ssid_name", "model", "created_at"])
    if (typeof row[key] !== "string") return false;
  for (const key of [
    "registered_mac",
    "inform_confirmed_at",
    "adoption_started_at",
    "adoption_confirmed_at",
    "readoption_requested_at",
    "serial_verified_at",
    "hardware_version",
    "firmware_version",
    "region",
    "portal_applied_at",
    "last_seen_at",
    "provisioning_error",
  ])
    if (row[key] !== null && typeof row[key] !== "string") return false;
  if (
    ![
      "awaiting_inform",
      "searching",
      "needs_mac",
      "needs_credentials",
      "adopting",
      "adopted",
      "failed",
    ].includes(String(row.setup_state))
  )
    return false;
  return ["registered", "connected", "offline", "needs_attention"].includes(String(row.status));
}
function DeviceEdit({ item, changed }: { item: ManagedAccessPoint; changed: () => void }) {
  const [name, setName] = useState(item.name),
    [ssid, setSsid] = useState(item.ssid_name),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const response = await fetch(`/api/account/access-points/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ssidName: ssid }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) setError("Could not save device settings.");
    else {
      setError("");
      changed();
    }
  }
  return (
    <details>
      <summary>Device details</summary>
      <p>
        Serial: <span className="mono">{item.serial_number}</span>
      </p>
      <p>
        MAC: <span className="mono">{item.registered_mac ?? "Not provided"}</span>
      </p>
      <p>
        Serial source:{" "}
        {item.serial_verified_at === null ? "Provided by owner" : "Confirmed by controller"}
      </p>
      <p>Hardware: {item.hardware_version ?? "Waiting for controller"}</p>
      <p>Firmware: {item.firmware_version ?? "Waiting for controller"}</p>
      <form className="form" onSubmit={(e) => void save(e)}>
        <Field id={`name-${item.id}`} label="Access point name">
          <input
            className="input"
            id={`name-${item.id}`}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </Field>
        <Field id={`ssid-${item.id}`} label="Guest WiFi name">
          <input
            className="input"
            id={`ssid-${item.id}`}
            value={ssid}
            maxLength={32}
            onChange={(e) => setSsid(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" busy={busy}>
          Save WiFi settings
        </Button>
        {error !== "" ? <p className="form-error">{error}</p> : null}
      </form>
    </details>
  );
}
function RemoveAccessPoint({
  item,
  disabled,
  begin,
  settled,
  removed,
}: {
  item: ManagedAccessPoint;
  disabled: boolean;
  begin: () => boolean;
  settled: () => void;
  removed: () => void;
}) {
  const [confirming, setConfirming] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const controls = useRef<HTMLDivElement>(null),
    wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming || wasConfirming.current)
      controls.current?.querySelector<HTMLButtonElement>("button")?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  async function remove() {
    if (!begin()) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/account/access-points/${item.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    settled();
    if (!response?.ok || body?.removed !== true) {
      setBusy(false);
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not remove this access point. Check your connection and retry.",
      );
      return;
    }
    removed();
  }
  return (
    <div ref={controls}>
      {confirming ? (
        <section aria-labelledby={`remove-title-${item.id}`}>
          <p id={`remove-title-${item.id}`}>
            <strong>Remove {item.name}?</strong>
          </p>
          <p className="note">
            It will leave your active access point list and stop accepting new activations. HashiNet
            will request an access cutoff for existing guests.
          </p>
          <p className="note">
            Your transaction and voucher history will stay. The access point will not be
            factory-reset.
          </p>
          <div className="form-actions">
            <Button disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button kind="danger" busy={busy} disabled={disabled} onClick={() => void remove()}>
              {busy ? "Removing…" : "Remove access point"}
            </Button>
          </div>
          {error !== "" ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </section>
      ) : (
        <div className="form-actions">
          <Button
            kind="danger"
            disabled={disabled}
            aria-label={`Remove access point ${item.name}`}
            onClick={() => {
              setError("");
              setConfirming(true);
            }}
          >
            Remove access point
          </Button>
        </div>
      )}
    </div>
  );
}
export function AccessPointManager({
  initialAccessPoints,
  listError,
  controllerHost,
}: {
  initialAccessPoints: ManagedAccessPoint[];
  listError: boolean;
  controllerHost: string | null;
}) {
  const [items, setItems] = useState(initialAccessPoints),
    [name, setName] = useState("Outdoor WiFi"),
    [ssidName, setSsid] = useState("HashiNet Guest");
  const [serialNumber, setSerial] = useState(""),
    [macAddress, setMac] = useState(""),
    [error, setError] = useState(listError ? "Could not load saved access points." : ""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [operations, setOperations] = useState<Record<string, unknown>[]>([]),
    [removalMessage, setRemovalMessage] = useState(""),
    [mutationBusy, setMutationBusy] = useState(false);
  const removedIds = useRef(new Set<string>()),
    listRevision = useRef(0),
    mutating = useRef(false);
  const router = useRouter();
  function beginMutation() {
    if (mutating.current) return false;
    mutating.current = true;
    setMutationBusy(true);
    return true;
  }
  function endMutation() {
    mutating.current = false;
    setMutationBusy(false);
  }
  useEffect(() => {
    let active = true,
      refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      const revision = listRevision.current;
      const response = await fetch("/api/account/access-points", { cache: "no-store" }).catch(
        () => null,
      );
      const body = response === null ? null : record(await response.json().catch(() => null));
      refreshing = false;
      if (!active || !response?.ok || revision !== listRevision.current) return;
      if (Array.isArray(body?.accessPoints))
        setItems(body.accessPoints.filter(ap).filter((item) => !removedIds.current.has(item.id)));
      if (Array.isArray(body?.operations))
        setOperations(
          body.operations.flatMap((v) => {
            const row = record(v);
            return row === null ? [] : [row];
          }),
        );
    }
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function register(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!beginMutation()) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/access-points", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ssidName, serialNumber, macAddress }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    endMutation();
    setBusy(false);
    setMac("");
    if (!response?.ok) {
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not reach the server. Retry the registration.",
      );
      return;
    }
    const saved = body?.accessPoint;
    if (ap(saved)) {
      listRevision.current += 1;
      removedIds.current.delete(saved.id);
      setItems((previous) => [saved, ...previous.filter((p) => p.id !== saved.id)]);
    }
    setSerial("");
    setMessage(
      "Registration saved. Copy its Controller Inform URL into the AP, save, then check the connection below.",
    );
    router.refresh();
  }
  async function action(item: ManagedAccessPoint) {
    setError("");
    const response = await fetch(`/api/account/access-points/${item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync" }),
    }).catch(() => null);
    if (!response?.ok) setError("Could not start controller setup.");
    else setMessage("Controller setup queued. Status updates automatically.");
  }
  return (
    <div className="owner-grid access-point-layout">
      <Panel title="Add an Omada access point">
        <form id="add-access-point" className="form" onSubmit={(e) => void register(e)}>
          <Field id="ap-name" label="Access point name">
            <input
              className="input"
              id="ap-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </Field>
          <Field
            id="ap-serial-number"
            label="Serial number"
            hint="Copy the S/N from the AP sticker."
          >
            <input
              className="input mono"
              id="ap-serial-number"
              autoComplete="off"
              value={serialNumber}
              maxLength={64}
              onChange={(e) => setSerial(e.target.value)}
              required
            />
          </Field>
          <Field
            id="ap-mac-address"
            label="Sticker MAC address (optional)"
            hint="Copy the MAC from the sticker. It helps identify APs that do not report their serial during discovery."
          >
            <input
              className="input mono"
              id="ap-mac-address"
              autoComplete="off"
              value={macAddress}
              maxLength={17}
              onChange={(event) => setMac(event.target.value)}
            />
          </Field>
          <Field id="ap-ssid" label="Guest WiFi name">
            <input
              className="input"
              id="ap-ssid"
              value={ssidName}
              maxLength={32}
              onChange={(e) => setSsid(e.target.value)}
              required
            />
          </Field>
          {controllerHost === null ? (
            <p className="note">
              HashiNet’s controller address is not ready. You can save registration; contact support
              before connecting the AP.
            </p>
          ) : null}
          <Button busy={busy} disabled={mutationBusy} kind="primary" type="submit">
            Add access point
          </Button>
          {error !== "" ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          {message !== "" ? <p role="status">{message}</p> : null}
        </form>
      </Panel>
      <Panel title="Your access points">
        {removalMessage !== "" ? <p role="status">{removalMessage}</p> : null}
        {items.length === 0 ? (
          <p>No access points registered yet.</p>
        ) : (
          items.map((item) => {
            const latest = operations.find((o) => o.access_point_id === item.id);
            const op = latest?.status === "succeeded" ? null : latest;
            return (
              <section className="ap-device-card" key={item.id}>
                <div className="portal-status-line">
                  <span>
                    <b>{item.name}</b>
                    <small>
                      {item.model} · {item.ssid_name}
                    </small>
                  </span>
                  <Pill
                    kind={
                      item.status === "connected"
                        ? "ok"
                        : item.status === "needs_attention"
                          ? "bad"
                          : "wait"
                    }
                  >
                    {item.status === "needs_attention"
                      ? "Needs attention"
                      : item.setup_state === "needs_credentials"
                        ? "AP login needed"
                        : item.setup_state === "needs_mac"
                          ? "Identification needed"
                          : item.setup_state === "adopting"
                            ? "Adopting"
                            : item.status === "registered"
                              ? "Waiting for setup"
                              : item.status}
                  </Pill>
                </div>
                <p>
                  Guest portal:{" "}
                  {item.portal_applied_at !== null ? "Controller configured" : "Setup pending"}
                </p>
                {typeof op?.message === "string" && op.message !== item.provisioning_error ? (
                  <p className="note">{op.message}</p>
                ) : null}
                {item.provisioning_error !== null ? (
                  <p className="form-error">{item.provisioning_error}</p>
                ) : null}
                {item.adoption_confirmed_at === null ||
                item.readoption_requested_at !== null ||
                item.setup_state === "needs_credentials" ||
                item.setup_state === "awaiting_inform" ? (
                  <ConnectionSetup item={item} changed={() => router.refresh()} />
                ) : null}
                <div className="form-actions">
                  {item.adoption_confirmed_at !== null ? (
                    <Button onClick={() => void action(item)}>Refresh status</Button>
                  ) : null}
                  <Link className="link" href="/dashboard/firmware">
                    Firmware
                  </Link>
                </div>
                <DeviceEdit item={item} changed={() => router.refresh()} />
                <RemoveAccessPoint
                  item={item}
                  disabled={mutationBusy}
                  begin={beginMutation}
                  settled={endMutation}
                  removed={() => {
                    listRevision.current += 1;
                    removedIds.current.add(item.id);
                    setItems((previous) => previous.filter((value) => value.id !== item.id));
                    setRemovalMessage(`${item.name} removed from your active access points.`);
                  }}
                />
              </section>
            );
          })
        )}
      </Panel>
    </div>
  );
}
