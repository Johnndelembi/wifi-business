"use client";
import { useEffect, useState } from "react";
import { Button, Panel, Pill, Table } from "@/components/ui/ui";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function text(value: unknown) {
  return typeof value === "string" ? value : "Not reported";
}
export function FirmwareManager({
  initial,
  initialError,
}: {
  initial: Record<string, unknown>[];
  initialError: boolean;
}) {
  const [devices, setDevices] = useState(initial),
    [message, setMessage] = useState(initialError ? "Could not load firmware status." : ""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const response = await fetch("/api/account/firmware", { cache: "no-store" }).catch(
        () => null,
      );
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (active && response?.ok && Array.isArray(body?.devices))
        setDevices(
          body.devices.flatMap((v) => {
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
  async function check() {
    setBusy(true);
    const response = await fetch("/api/account/firmware", { method: "POST" }).catch(() => null);
    setBusy(false);
    setMessage(
      response?.ok
        ? "Firmware checks queued. Results appear after the controller responds."
        : "Could not start firmware checks.",
    );
  }
  async function upgrade(id: string, target: string) {
    if (
      !window.confirm(`Install ${target}? This reboots the AP and briefly disconnects its guests.`)
    )
      return;
    setBusy(true);
    const response = await fetch(`/api/account/access-points/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "firmware_upgrade", targetVersion: target, confirmed: true }),
    }).catch(() => null);
    setBusy(false);
    setMessage(
      response?.ok
        ? "Upgrade request queued. Completion requires the AP to reconnect and report the new version."
        : "Could not queue this upgrade.",
    );
  }
  return (
    <Panel
      title="Official controller-reported firmware"
      right={
        <Button kind="primary" busy={busy} onClick={() => void check()}>
          Check for updates
        </Button>
      }
    >
      {message !== "" ? <p role="status">{message}</p> : null}
      {devices.length ? (
        <Table
          label="Access point firmware"
          cols={[["Device"], ["Hardware / region"], ["Installed"], ["Latest reported"], ["Action"]]}
          rows={devices.map((d) => ({
            key: text(d.id),
            cells: [
              <span key="name">
                <b>{text(d.name)}</b>
                <small className="sub block">{text(d.model)}</small>
              </span>,
              `${text(d.hardware_version)} · ${text(d.region)}`,
              text(d.firmware_version),
              text(d.latest_firmware_version),
              d.firmware_upgrade_target !== null &&
              typeof d.firmware_upgrade_target === "string" ? (
                <Pill key="pending" kind="wait">
                  Waiting for reconnect
                </Pill>
              ) : typeof d.latest_firmware_version === "string" &&
                d.latest_firmware_version !== d.firmware_version ? (
                <details key="upgrade">
                  <summary>Review update</summary>
                  <p>{text(d.firmware_release_notes)}</p>
                  <p>Verify power is stable. The AP will reboot.</p>
                  <Button
                    disabled={busy || d.status !== "connected"}
                    onClick={() => void upgrade(text(d.id), text(d.latest_firmware_version))}
                  >
                    Install {d.latest_firmware_version}
                  </Button>
                </details>
              ) : (
                <Pill key="status" kind="neutral">
                  {d.firmware_checked_at === null ? "Not checked" : "No update reported"}
                </Pill>
              ),
            ],
          }))}
        />
      ) : (
        <p>Add an access point before checking firmware.</p>
      )}
    </Panel>
  );
}
