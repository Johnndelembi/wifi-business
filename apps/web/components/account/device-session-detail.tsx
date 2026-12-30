"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Button, Pill } from "@/components/ui/ui";
import { formatByteCount, formatDataBytes, formatDataCap } from "@/lib/account/device-usage";
import { deviceVisitBuckets } from "@/lib/account/device-visit-chart";
import { formatDateTime, formatDuration } from "@/lib/money";

type Row = Record<string, unknown>;
type Detail = { session: Row; context: Row; starts: string[]; historyAvailable: boolean };
type Usage = {
  usage: { downloadBytes: number; uploadBytes: number } | null;
  deviceName: string | null;
  dataCapMb: number | null;
  checkedAt: string;
};

function record(value: unknown): Row | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Row)
    : null;
}
function text(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : "—";
}
function date(value: unknown) {
  return typeof value === "string" ? formatDateTime(value) : "—";
}
function status(row: Row) {
  if (row.state === "access_pending") return "Waiting for controller";
  if (row.state === "revocation_pending") return "Unauthenticating";
  if (row.state === "unauthenticated") return "Unauthenticated";
  if (row.state === "expired") return "Expired";
  if (row.state === "online") {
    if (row.connection_state === "online") return "Online";
    if (row.connection_state === "offline") return "Offline";
    return "Status unknown";
  }
  return text(row.state);
}
function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function DeviceSessionDetail({
  sessionId,
  onClose,
  onChanged,
}: {
  sessionId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [closing, setClosing] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [period, setPeriod] = useState<7 | 30>(7);
  const [loading, setLoading] = useState(true);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      const response = await fetch(`/api/account/sessions/${encodeURIComponent(sessionId)}`, {
        cache: "no-store",
        signal,
      }).catch(() => null);
      if (signal?.aborted) return;
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (signal?.aborted) return;
      const session = record(body?.session),
        context = record(body?.context);
      if (response === null || !response.ok || session === null || context === null) {
        setError(typeof body?.error === "string" ? body.error : "Could not load device details.");
      } else {
        setDetail({
          session,
          context,
          starts: Array.isArray(body?.starts)
            ? body.starts.filter((value): value is string => typeof value === "string")
            : [],
          historyAvailable: body?.historyAvailable !== false,
        });
      }
      setLoading(false);
    },
    [sessionId],
  );

  const loadUsage = useCallback(
    async (signal?: AbortSignal) => {
      setUsageLoading(true);
      setUsageError("");
      const response = await fetch(
        `/api/account/device-usage?sessionId=${encodeURIComponent(sessionId)}`,
        {
          cache: "no-store",
          signal,
        },
      ).catch(() => null);
      if (signal?.aborted) return;
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (signal?.aborted) return;
      const reading = body?.usage === null ? null : record(body?.usage);
      const deviceName = body?.deviceName;
      const dataCapMb = body?.dataCapMb;
      if (
        response === null ||
        !response.ok ||
        (reading !== null &&
          (!Number.isSafeInteger(reading.downloadBytes) ||
            !Number.isSafeInteger(reading.uploadBytes) ||
            (reading.downloadBytes as number) < 0 ||
            (reading.uploadBytes as number) < 0)) ||
        (dataCapMb !== null && (!Number.isSafeInteger(dataCapMb) || (dataCapMb as number) <= 0)) ||
        (deviceName !== null && (typeof deviceName !== "string" || deviceName.length > 100)) ||
        typeof body?.checkedAt !== "string"
      ) {
        setUsageError(typeof body?.error === "string" ? body.error : "Could not load data usage.");
      } else {
        setUsage({
          usage:
            reading === null
              ? null
              : {
                  downloadBytes: reading.downloadBytes as number,
                  uploadBytes: reading.uploadBytes as number,
                },
          deviceName: deviceName as string | null,
          dataCapMb: dataCapMb as number | null,
          checkedAt: body.checkedAt as string,
        });
      }
      setUsageLoading(false);
    },
    [sessionId],
  );

  useEffect(() => {
    const element = dialog.current;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    const controller = new AbortController();
    void load(controller.signal);
    void loadUsage(controller.signal);
    return () => {
      controller.abort();
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
      element?.close();
      if (previousFocus.current?.isConnected) previousFocus.current.focus();
    };
  }, [load, loadUsage]);

  function close() {
    if (closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(
      onClose,
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240,
    );
  }
  async function unauthenticate() {
    if (
      actionBusy ||
      !window.confirm(
        "Stop this device’s internet access? A used voucher stays used. The device will need a new package or voucher to connect again.",
      )
    )
      return;
    setActionBusy(true);
    setActionMessage("");
    const response = await fetch(
      `/api/account/sessions/${encodeURIComponent(sessionId)}/unauthenticate`,
      { method: "POST" },
    ).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    if (response === null || !response.ok) {
      setActionMessage(
        typeof body?.error === "string" ? body.error : "Could not stop this device’s access.",
      );
    } else {
      setActionMessage("Controller cutoff requested. The status will update after confirmation.");
      await load();
      void loadUsage();
      onChanged();
    }
    setActionBusy(false);
  }

  const row = detail?.session ?? null,
    context = detail?.context ?? null;
  const buckets = deviceVisitBuckets(detail?.starts ?? [], period);
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const band =
    context?.omada_radio_id === 0 ? "2.4 GHz" : context?.omada_radio_id === 1 ? "5 GHz" : "—";
  const method =
    row?.access_method === "voucher"
      ? "Voucher"
      : row?.access_method === "binding"
        ? "Owner binding"
        : row?.access_method === "free_time"
          ? "Free time"
          : "Mobile money";
  const minutesRemaining =
    typeof row?.access_expires_at === "string"
      ? Math.ceil((new Date(row.access_expires_at).getTime() - Date.now()) / 60_000)
      : null;
  const remaining =
    minutesRemaining === null
      ? "Starts after activation"
      : minutesRemaining <= 0
        ? "Expired"
        : formatDuration(minutesRemaining);
  const canRevoke =
    row !== null && row.controller_cutoff_confirmed_at === null && row.state !== "checkout";
  return (
    <dialog
      ref={dialog}
      className={`device-detail-dialog${closing ? " closing" : ""}`}
      aria-labelledby="device-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="device-detail-panel">
        <div className="device-detail-header">
          <div>
            <p className="note">Device session</p>
            <h2 id="device-detail-title" className="mono">
              {text(row?.device_reference)}
            </h2>
            {row ? (
              <Pill
                kind={
                  row.state === "online" && row.connection_state === "online" ? "ok" : "neutral"
                }
              >
                {status(row)}
              </Pill>
            ) : null}
          </div>
          <Button onClick={close} aria-label="Close device details">
            Close
          </Button>
        </div>

        {loading && row === null ? <p role="status">Loading device details…</p> : null}
        {error ? (
          <p className="form-error" role="alert">
            {error} <Button onClick={() => void load()}>Try again</Button>
          </p>
        ) : null}
        {row && context ? (
          <>
            <section className="device-detail-section" aria-labelledby="device-connection-heading">
              <h3 id="device-connection-heading">Connection</h3>
              <dl className="device-detail-facts">
                <Field
                  label="Device name"
                  value={
                    usage?.deviceName ??
                    (usageError
                      ? "Unavailable"
                      : usageLoading
                        ? "Checking controller…"
                        : "Not reported by controller")
                  }
                />
                <Field label="IP address at activation" value={text(context.omada_client_ip)} />
                <Field label="WiFi frequency at activation" value={band} />
                <Field label="Access point" value={text(row.access_point_name)} />
                <Field
                  label="Access point address"
                  value={<span className="mono">{text(row.access_point_reference)}</span>}
                />
                <Field label="WiFi name" value={text(row.omada_ssid_name)} />
                <Field label="Controller site" value={text(row.omada_site_id)} />
                <Field
                  label="Signal"
                  value={typeof row.signal_dbm === "number" ? `${row.signal_dbm} dBm` : "—"}
                />
                <Field label="Last seen" value={date(row.last_seen_at)} />
                <Field label="Controller checked" value={date(row.connection_checked_at)} />
              </dl>
            </section>

            <section className="device-detail-section" aria-labelledby="device-usage-heading">
              <div className="device-detail-section-head">
                <div>
                  <h3 id="device-usage-heading">Data used</h3>
                  <p className="note">Download and upload on the current WiFi connection.</p>
                </div>
                <Button busy={usageLoading} onClick={() => void loadUsage()}>
                  Refresh usage
                </Button>
              </div>
              {usage?.usage ? (
                <>
                  <p className="device-usage-total">
                    {formatDataBytes(usage.usage.downloadBytes + usage.usage.uploadBytes)}
                  </p>
                  <dl className="device-detail-facts device-usage-directions">
                    <Field
                      label="Downloaded"
                      value={
                        <>
                          {formatDataBytes(usage.usage.downloadBytes)}
                          <span className="device-usage-bytes">
                            {formatByteCount(usage.usage.downloadBytes)}
                          </span>
                        </>
                      }
                    />
                    <Field
                      label="Uploaded"
                      value={
                        <>
                          {formatDataBytes(usage.usage.uploadBytes)}
                          <span className="device-usage-bytes">
                            {formatByteCount(usage.usage.uploadBytes)}
                          </span>
                        </>
                      }
                    />
                  </dl>
                  <p className="note">Controller reading: {date(usage.checkedAt)}</p>
                </>
              ) : usageLoading && usage === null ? (
                <p className="note" role="status">
                  Checking data usage…
                </p>
              ) : usage !== null ? (
                <p className="note">
                  Current usage is unavailable. The device may be disconnected or the controller may
                  be unreachable.
                </p>
              ) : null}
              {usage !== null ? (
                <p className="device-usage-cap">
                  {usage.dataCapMb === null
                    ? "No data cap set"
                    : `Package data cap: ${formatDataCap(usage.dataCapMb)}`}
                </p>
              ) : null}
              {usageError ? (
                <p className="form-error" role="alert">
                  {usageError}
                </p>
              ) : null}
            </section>

            <section className="device-detail-section" aria-labelledby="device-visits-heading">
              <div className="device-detail-section-head">
                <div>
                  <h3 id="device-visits-heading">WiFi visits</h3>
                  <p className="note">Controller-confirmed access starts for this device.</p>
                </div>
                <fieldset className="device-chart-switch">
                  <legend className="sr-only">Visit period</legend>
                  <button
                    type="button"
                    className={period === 7 ? "selected" : ""}
                    aria-pressed={period === 7}
                    onClick={() => setPeriod(7)}
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    className={period === 30 ? "selected" : ""}
                    aria-pressed={period === 30}
                    onClick={() => setPeriod(30)}
                  >
                    Month
                  </button>
                </fieldset>
              </div>
              {row.device_reference === null ? (
                <p className="note">Visit history appears after device identification.</p>
              ) : detail?.historyAvailable ? (
                <>
                  <p className="device-chart-total">
                    <strong>{total}</strong> {total === 1 ? "visit" : "visits"} in the last{" "}
                    {period === 7 ? "7" : "30"} days
                  </p>
                  <div
                    className="device-visit-chart"
                    role="img"
                    aria-label={`${total} confirmed access starts over the last ${period} days`}
                  >
                    {buckets.map((bucket) => (
                      <div
                        key={bucket.day}
                        className="device-visit-bar"
                        title={`${bucket.day}: ${bucket.count} ${bucket.count === 1 ? "visit" : "visits"}`}
                      >
                        <span
                          style={{
                            height: `${Math.max(2, Math.round((bucket.count / max) * 100))}%`,
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="device-chart-range">
                    <span>{buckets[0]?.day}</span>
                    <span>{buckets.at(-1)?.day}</span>
                  </div>
                  <ul className="sr-only" aria-label="Visits by day">
                    {buckets.map((bucket) => (
                      <li key={bucket.day}>
                        {bucket.day}: {bucket.count} {bucket.count === 1 ? "visit" : "visits"}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="note">Visit chart unavailable for this device's large history.</p>
              )}
            </section>

            <section className="device-detail-section" aria-labelledby="device-access-heading">
              <h3 id="device-access-heading">Access and package</h3>
              <dl className="device-detail-facts">
                <Field label="Package" value={text(row.package_name)} />
                <Field label="Access method" value={method} />
                <Field
                  label="Package duration"
                  value={
                    typeof row.duration_minutes === "number"
                      ? formatDuration(row.duration_minutes)
                      : "—"
                  }
                />
                <Field label="Time remaining" value={remaining} />
                <Field label="Session created" value={date(row.created_at)} />
                <Field label="Access activated" value={date(row.controller_confirmed_at)} />
                <Field label="Access expires" value={date(row.access_expires_at)} />
                <Field label="Cutoff requested" value={date(row.revocation_requested_at)} />
                <Field label="Cutoff confirmed" value={date(row.controller_cutoff_confirmed_at)} />
                <Field label="Controller revoked" value={date(row.controller_revoked_at)} />
              </dl>
              {typeof row.revocation_error === "string" ? (
                <p className="form-error" role="alert">
                  {row.revocation_error}
                </p>
              ) : null}
              {canRevoke ? (
                <Button kind="danger" busy={actionBusy} onClick={() => void unauthenticate()}>
                  {row.revocation_requested_at === null ? "Unauthenticate" : "Retry cutoff"}
                </Button>
              ) : null}
              {actionMessage ? (
                <p className="note" role="status">
                  {actionMessage}
                </p>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </dialog>
  );
}
