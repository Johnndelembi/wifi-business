"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button, Panel, Pill, Table } from "@/components/ui/ui";
import { formatDateTime, formatDuration, formatTzs } from "@/lib/money";
import { DeviceSessionDetail } from "./device-session-detail";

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
function timeRemaining(value: unknown) {
  if (typeof value !== "string") return "Starts after activation";
  const minutes = Math.ceil((new Date(value).getTime() - Date.now()) / 60_000);
  return minutes <= 0 ? "Expired" : formatDuration(minutes);
}

export function ActivityTable({
  kind,
  initial,
  initialError,
  initialHasMore,
  initialTotal = 0,
}: {
  kind: "sessions" | "guests";
  initial: Row[];
  initialError: string;
  initialHasMore: boolean;
  initialTotal?: number;
}) {
  const pageSize = kind === "sessions" ? 10 : 50;
  const [rows, setRows] = useState(initial),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState(""),
    [appliedFilter, setAppliedFilter] = useState(""),
    [offset, setOffset] = useState(0),
    [hasMore, setHasMore] = useState(initialHasMore),
    [total, setTotal] = useState(initialTotal),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [refreshing, setRefreshing] = useState(false);
  const requestSequence = useRef(0),
    manualBusy = useRef(false);
  const load = useCallback(
    async function loadPage(next: number, queryFilter: string, background = false) {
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
      if (response === null || !response.ok || !Array.isArray(body?.rows)) {
        if (!background) {
          manualBusy.current = false;
          setBusy(false);
        }
        setError(typeof body?.error === "string" ? body.error : "Could not load account data.");
        return;
      }
      if (
        kind === "sessions" &&
        next > 0 &&
        body.rows.length === 0 &&
        typeof body.total === "number" &&
        body.total <= next
      ) {
        const lastPageOffset = Math.max(0, Math.ceil(body.total / 10) - 1) * 10;
        if (lastPageOffset < next) {
          void loadPage(lastPageOffset, queryFilter, background);
          return;
        }
      }
      if (!background) {
        manualBusy.current = false;
        setBusy(false);
      }
      setRows(
        body.rows.flatMap((v) => {
          const r = record(v);
          return r === null ? [] : [r];
        }),
      );
      setHasMore(body.hasMore === true);
      if (typeof body.total === "number") setTotal(body.total);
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
    const onVisible = () => {
      if (document.visibilityState === "visible") void load(offset, appliedFilter, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    const nextExpiry = rows.reduce((earliest, row) => {
      const expiresAt = row.access_expires_at;
      if (typeof expiresAt !== "string") return earliest;
      const timestamp = Date.parse(expiresAt);
      return Number.isFinite(timestamp) ? Math.min(earliest, timestamp) : earliest;
    }, Number.POSITIVE_INFINITY);
    const expiryTimer = Number.isFinite(nextExpiry)
      ? setTimeout(
          () => {
            const now = Date.now();
            setRows((current) => {
              const visible = current.filter((row) => {
                if (row.state === "expired") return false;
                if (typeof row.access_expires_at !== "string") return true;
                const deadline = Date.parse(row.access_expires_at);
                return !Number.isFinite(deadline) || deadline > now;
              });
              return visible.length === current.length ? current : visible;
            });
            if (document.visibilityState === "visible") void load(offset, appliedFilter, true);
          },
          Math.max(50, Math.min(2_147_483_647, nextExpiry - Date.now() + 50)),
        )
      : null;
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (expiryTimer !== null) clearTimeout(expiryTimer);
    };
  }, [kind, offset, appliedFilter, refreshing, rows, load]);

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
  const columns: [string, true?][] =
    kind === "sessions"
      ? [["Device"], ["Package"], ["Connection"], ["Time remaining"], [""]]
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
            </span>,
            timeRemaining(row.access_expires_at),
            typeof row.id === "string" ? (
              <Button key="details" onClick={() => setSelectedId(row.id as string)}>
                View details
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
            <option value="">All current sessions</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="unknown">Status unknown</option>
            <option value="authorized">All authorized devices</option>
            <option value="access_pending">Waiting for controller</option>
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
        <p>No {kind === "sessions" ? "current device sessions" : "confirmed guest visits"} yet.</p>
      )}
      <nav className="device-list-pagination" aria-label="Pagination">
        <Button
          disabled={busy || offset === 0}
          onClick={() => void load(Math.max(0, offset - pageSize), appliedFilter)}
        >
          Previous
        </Button>
        {kind === "sessions" ? (
          <>
            <span className="note" aria-live="polite">
              Page {Math.floor(offset / pageSize) + 1} of {Math.max(1, Math.ceil(total / pageSize))}
            </span>
            <div className="device-page-numbers">
              {Array.from(
                new Set([
                  1,
                  Math.max(1, Math.ceil(total / pageSize)),
                  Math.floor(offset / pageSize),
                  Math.floor(offset / pageSize) + 1,
                  Math.floor(offset / pageSize) + 2,
                ]),
              )
                .filter((page) => page >= 1 && page <= Math.max(1, Math.ceil(total / pageSize)))
                .sort((a, b) => a - b)
                .flatMap((page, index, pages) => [
                  ...(index > 0 && page - (pages[index - 1] ?? page) > 1
                    ? [
                        <span key={`gap-${page}`} aria-hidden="true">
                          …
                        </span>,
                      ]
                    : []),
                  <button
                    key={page}
                    type="button"
                    className={page === Math.floor(offset / pageSize) + 1 ? "selected" : ""}
                    aria-label={`Page ${page}`}
                    aria-current={page === Math.floor(offset / pageSize) + 1 ? "page" : undefined}
                    disabled={busy}
                    onClick={() => void load((page - 1) * pageSize, appliedFilter)}
                  >
                    {page}
                  </button>,
                ])}
            </div>
          </>
        ) : null}
        <Button
          disabled={busy || !hasMore}
          onClick={() => void load(offset + pageSize, appliedFilter)}
        >
          Next
        </Button>
      </nav>
      {selectedId !== null ? (
        <DeviceSessionDetail
          sessionId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={() => void load(offset, appliedFilter)}
        />
      ) : null}
    </Panel>
  );
}
