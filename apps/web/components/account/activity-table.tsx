"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button, Panel, Pill, Table } from "@/components/ui/ui";
import { formatDateTime, formatDuration, formatTzs } from "@/lib/money";

type Row = Record<string, unknown>;
function record(value: unknown): Row | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Row)
    : null;
}
function text(value: unknown) {
  return typeof value === "string" ? value : "—";
}
function number(value: unknown) {
  return typeof value === "number" ? value : 0;
}

export function ActivityTable({
  kind,
  initial,
  initialError,
  initialHasMore,
}: {
  kind: "sessions" | "guests";
  initial: Row[];
  initialError: string;
  initialHasMore: boolean;
}) {
  const [rows, setRows] = useState(initial),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState(""),
    [appliedFilter, setAppliedFilter] = useState(""),
    [offset, setOffset] = useState(0),
    [hasMore, setHasMore] = useState(initialHasMore),
    [refreshing, setRefreshing] = useState(false);
  const requestSequence = useRef(0),
    manualBusy = useRef(false);
  const load = useCallback(
    async (next: number, queryFilter: string, background = false) => {
      if (background && manualBusy.current) return;
      const sequence = ++requestSequence.current;
      if (!background) {
        manualBusy.current = true;
        setBusy(true);
        setError("");
      }
      const params = new URLSearchParams({
        offset: String(next),
        [kind === "guests" ? "search" : "status"]: queryFilter,
      });
      const response = await fetch(`/api/account/${kind}?${params}`, { cache: "no-store" }).catch(
        () => null,
      );
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (sequence !== requestSequence.current) return;
      if (!background) {
        manualBusy.current = false;
        setBusy(false);
      }
      if (response === null || !response.ok || !Array.isArray(body?.rows)) {
        setError(typeof body?.error === "string" ? body.error : "Could not load account data.");
        return;
      }
      setRows(
        body.rows.flatMap((v) => {
          const r = record(v);
          return r === null ? [] : [r];
        }),
      );
      setHasMore(body.hasMore === true);
      setOffset(next);
      setAppliedFilter(queryFilter);
      setRefreshing(body.refreshing === true);
      setError("");
    },
    [kind],
  );
  useEffect(() => {
    if (kind !== "sessions") return;
    const timer = setInterval(
      () => {
        if (document.visibilityState === "visible") void load(offset, appliedFilter, true);
      },
      refreshing ? 2000 : 15_000,
    );
    return () => clearInterval(timer);
  }, [kind, offset, appliedFilter, refreshing, load]);

  async function refresh() {
    if (kind === "guests") {
      await load(offset, appliedFilter);
      return;
    }
    if (manualBusy.current) return;
    manualBusy.current = true;
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/sessions", { method: "POST" }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    manualBusy.current = false;
    if (response === null || !response.ok) {
      setBusy(false);
      setError(
        typeof body?.error === "string" ? body.error : "Could not refresh device connections.",
      );
      return;
    }
    setRefreshing(number(body?.queued) > 0);
    await load(offset, appliedFilter);
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(0, filter);
  }
  async function unauthenticate(id: string) {
    if (
      manualBusy.current ||
      !window.confirm(
        "Stop this device’s internet access? A used voucher stays used. The device will need a new package or voucher to connect again.",
      )
    )
      return;
    manualBusy.current = true;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/account/sessions/${encodeURIComponent(id)}/unauthenticate`, {
      method: "POST",
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    manualBusy.current = false;
    if (response === null || !response.ok) {
      setBusy(false);
      setError(
        typeof body?.error === "string" ? body.error : "Could not stop this device’s access.",
      );
      return;
    }
    await load(offset, appliedFilter);
  }
  const columns: [string, true?][] =
    kind === "sessions"
      ? [
          ["Device"],
          ["Package"],
          ["Access point"],
          ["Signal"],
          ["Access activated"],
          ["Time remaining"],
          ["Access method"],
          ["Connection"],
          ["Action"],
        ]
      : [["Device"], ["Visits", true], ["Mobile number"], ["Total paid", true], ["Last visit"]];
  const items = rows.map((row) => ({
    key: text(row.id ?? row.device_reference),
    cells:
      kind === "sessions"
        ? [
            <span className="mono" key="device">
              {text(row.device_reference)}
              <small className="sub block">
                {typeof row.last_seen_at === "string"
                  ? `Last seen ${formatDateTime(row.last_seen_at)}`
                  : "No presence observation yet"}
              </small>
            </span>,
            text(row.package_name),
            text(row.access_point_name),
            typeof row.signal_dbm === "number" ? (
              <strong key="signal">{row.signal_dbm} dBm</strong>
            ) : (
              "—"
            ),
            typeof row.controller_confirmed_at === "string"
              ? formatDateTime(row.controller_confirmed_at)
              : "Not activated",
            typeof row.access_expires_at === "string"
              ? formatDuration(
                  Math.max(
                    0,
                    Math.ceil((new Date(row.access_expires_at).getTime() - Date.now()) / 60000),
                  ),
                )
              : "Starts after activation",
            row.access_method === "voucher"
              ? "Voucher"
              : row.access_method === "binding"
                ? "Owner binding"
                : "Mobile money",
            <span key="status">
              <Pill
                kind={
                  row.state === "online" && row.connection_state === "online"
                    ? "ok"
                    : row.state === "access_pending" ||
                        (row.state === "online" && row.connection_state === "unknown")
                      ? "wait"
                      : "neutral"
                }
              >
                {row.state === "access_pending"
                  ? "Waiting for controller"
                  : row.state === "revocation_pending"
                    ? "Unauthenticating"
                    : row.state === "unauthenticated"
                      ? "Unauthenticated"
                      : row.state === "expired"
                        ? "Expired"
                        : row.state === "online"
                          ? row.connection_state === "online"
                            ? "Online"
                            : row.connection_state === "offline"
                              ? "Offline"
                              : "Status unknown"
                          : text(row.state)}
              </Pill>
              <small className="sub block">
                {typeof row.connection_checked_at === "string"
                  ? `Checked ${formatDateTime(row.connection_checked_at)}`
                  : "Awaiting observation"}
              </small>
              {row.state === "expired" && row.controller_cutoff_confirmed_at === null ? (
                <small className="sub block">
                  {typeof row.revocation_error === "string"
                    ? row.revocation_error
                    : "Controller cutoff pending"}
                </small>
              ) : null}
            </span>,
            typeof row.id === "string" &&
            row.controller_cutoff_confirmed_at === null &&
            row.state !== "checkout" ? (
              <Button
                key="unauthenticate"
                disabled={busy}
                onClick={() => void unauthenticate(row.id as string)}
              >
                {row.revocation_requested_at === null ? "Unauthenticate" : "Retry cutoff"}
              </Button>
            ) : (
              "—"
            ),
          ]
        : [
            text(row.device_reference),
            String(number(row.visits)),
            text(row.mobile_number),
            formatTzs(number(row.total_paid_tzs)),
            formatDateTime(text(row.last_visit_at)),
          ],
  }));
  return (
    <Panel
      title={kind === "sessions" ? "Device sessions" : "Guest history"}
      right={
        <Button busy={busy} onClick={() => void refresh()}>
          Refresh
        </Button>
      }
    >
      <form className="form-actions" onSubmit={apply}>
        {kind === "guests" ? (
          <input
            className="input"
            aria-label="Search guest mobile number or device address"
            placeholder="Mobile number or device address"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        ) : (
          <select
            className="input"
            aria-label="Session status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All sessions</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="unknown">Status unknown</option>
            <option value="authorized">All authorized devices</option>
            <option value="access_pending">Waiting for controller</option>
            <option value="expired">Expired</option>
            <option value="revocation_pending">Unauthenticating</option>
            <option value="unauthenticated">Unauthenticated</option>
            <option value="checkout">Checkout</option>
          </select>
        )}
        <Button type="submit" disabled={busy}>
          Apply filter
        </Button>
      </form>
      {kind === "sessions" ? (
        <p className="note">
          {refreshing
            ? "Checking connections with the controller…"
            : "Updates automatically. Signal is shown only for a recently observed online device."}
        </p>
      ) : null}
      {error !== "" ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {rows.length ? (
        <Table
          label={kind === "sessions" ? "Device sessions" : "Regular guests"}
          cols={columns}
          rows={items}
        />
      ) : (
        <p>No {kind === "sessions" ? "device sessions" : "confirmed guest visits"} yet.</p>
      )}
      <div className="form-actions">
        <Button
          disabled={busy || offset === 0}
          onClick={() => void load(Math.max(0, offset - 50), appliedFilter)}
        >
          Previous
        </Button>
        <Button disabled={busy || !hasMore} onClick={() => void load(offset + 50, appliedFilter)}>
          Next
        </Button>
      </div>
    </Panel>
  );
}
