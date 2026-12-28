"use client";

import { type ReactNode, useRef, useState } from "react";
import { Panel, Table } from "@/components/ui/ui";
import { formatDataBytes } from "@/lib/account/device-usage";
import {
  type OverviewPeriod,
  type OverviewPeriodMetrics,
  parseOverviewPeriodMetrics,
} from "@/lib/account/overview-period-metrics";
import { formatDateTime, formatTzs } from "@/lib/money";

const periods: { id: OverviewPeriod; label: string }[] = [
  { id: "day", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

export function OverviewPeriodCards({
  initial,
  fallbackToday,
  children,
}: {
  initial: OverviewPeriodMetrics | null;
  fallbackToday: { revenue: number; voucher: number; mobile: number };
  children: ReactNode;
}) {
  const [period, setPeriod] = useState<OverviewPeriod>("day");
  const [cache, setCache] = useState<Partial<Record<OverviewPeriod, OverviewPeriodMetrics>>>(
    initial === null ? {} : { day: initial },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [totalUsers, setTotalUsers] = useState<number | null>(initial?.totalUsers ?? null);
  const sequence = useRef(0);

  async function selectPeriod(next: OverviewPeriod) {
    setPeriod(next);
    setError("");
    const requestId = ++sequence.current;
    setBusy(true);
    const response = await fetch(`/api/account/overview/period?period=${next}`, {
      cache: "no-store",
    }).catch(() => null);
    const body: unknown = response === null ? null : await response.json().catch(() => null);
    if (requestId !== sequence.current) return;
    const metrics = parseOverviewPeriodMetrics(body);
    if (response === null || !response.ok || metrics === null || metrics.period !== next) {
      setError("Could not load period totals. Try again.");
    } else {
      setCache((current) => ({ ...current, [next]: metrics }));
      setTotalUsers(metrics.totalUsers);
    }
    setBusy(false);
  }

  const metrics = cache[period];
  const needsDatabaseUpdate = initial === null && Object.keys(cache).length === 0;
  const revenue = metrics?.revenueTzs ?? (period === "day" ? fallbackToday.revenue : null);
  const voucher = metrics?.voucherRevenueTzs ?? (period === "day" ? fallbackToday.voucher : null);
  const mobile = metrics?.mobileRevenueTzs ?? (period === "day" ? fallbackToday.mobile : null);
  const traffic =
    metrics?.dataTrackedSince === null || metrics === undefined
      ? null
      : metrics.downloadBytes + metrics.uploadBytes;
  const partialTracking =
    metrics?.dataTrackedSince !== null &&
    metrics?.dataTrackedSince !== undefined &&
    Date.parse(metrics.dataTrackedSince) > Date.parse(metrics.periodStart);
  const incomeLabel =
    period === "day"
      ? "Today’s income"
      : period === "week"
        ? "This week’s income"
        : "This month’s income";
  const periodLabel = periods.find((choice) => choice.id === period)?.label ?? "Today";
  const agentRows = metrics?.agentVoucherIncome ?? null;
  const agentIncome = metrics?.agentVoucherIncomeTzs ?? null;

  return (
    <>
      <section className="figs owner-metrics" aria-label="Account summary">
        <div className="fig owner-revenue-fig">
          <span>{incomeLabel}</span>
          <strong aria-live="polite">{revenue === null ? "—" : formatTzs(revenue)}</strong>
          <small>
            {revenue === null || voucher === null || mobile === null
              ? busy
                ? "Loading revenue…"
                : "Period revenue unavailable"
              : `${formatTzs(voucher)} vouchers · ${formatTzs(mobile)} mobile money`}
          </small>
          {needsDatabaseUpdate ? (
            <small>New period totals need the pending database update.</small>
          ) : null}
          <fieldset className="period-switch">
            <legend className="sr-only">Revenue, data usage and agent income period</legend>
            {periods.map((choice) => (
              <button
                type="button"
                key={choice.id}
                className={period === choice.id ? "selected" : ""}
                aria-pressed={period === choice.id}
                onClick={() => void selectPeriod(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </fieldset>
          {error ? (
            <small className="form-error" role="alert">
              {error}
            </small>
          ) : null}
        </div>
        <div className="fig">
          <span>Total users</span>
          <strong aria-live="polite">
            {totalUsers === null ? "—" : new Intl.NumberFormat("en").format(totalUsers)}
          </strong>
          <small>Unique WiFi devices ever confirmed online</small>
        </div>
        <div className="fig">
          <span>Data usage</span>
          <strong aria-live="polite">
            {traffic === null || busy ? "—" : formatDataBytes(traffic)}
          </strong>
          <small>
            {metrics === undefined
              ? busy
                ? "Loading data usage…"
                : needsDatabaseUpdate
                  ? "Tracking starts after the database update and first controller reading"
                  : "Period data unavailable"
              : metrics.dataTrackedSince === null
                ? "Awaiting the first controller traffic reading"
                : partialTracking
                  ? `Tracking since ${formatDateTime(metrics.dataTrackedSince)}; earlier usage unavailable`
                  : "Controller-measured guest download + upload"}
          </small>
        </div>
        {children}
      </section>
      <Panel
        className="owner-agent-income"
        title="Agent voucher income"
        right={<span className="note">{periodLabel}</span>}
      >
        <div className="voucher-income-summary">
          <span>From assigned vouchers used {period === "day" ? "today" : `this ${period}`}</span>
          <strong aria-live="polite">{agentIncome === null ? "—" : formatTzs(agentIncome)}</strong>
        </div>
        <p className="note">
          Assigned codes count after WiFi access is confirmed. Unused codes, owner-held codes and
          online payments are excluded.
        </p>
        {agentRows === null ? (
          <p className="note">
            {busy
              ? "Loading agent income…"
              : metrics === undefined
                ? "Agent income is unavailable for this period. Try the filter again."
                : "Agent income needs the pending database update."}
          </p>
        ) : agentRows.length === 0 ? (
          <p>No voucher agents have been added yet.</p>
        ) : (
          <>
            {agentIncome === 0 ? (
              <p className="note">No assigned codes were used this period.</p>
            ) : null}
            <Table
              label={`Agent voucher income for ${periodLabel.toLowerCase()}`}
              cols={[["Agent"], ["Used vouchers", true], ["Income", true]]}
              rows={agentRows.map((agent) => ({
                key: agent.membershipId,
                cells: [
                  <span key="agent">
                    <b>{agent.name}</b>
                    {agent.status === "removed" ? (
                      <small className="sub block">Former agent</small>
                    ) : null}
                  </span>,
                  new Intl.NumberFormat("en").format(agent.usedVouchers),
                  <strong key="income">{formatTzs(agent.incomeTzs)}</strong>,
                ],
              }))}
            />
          </>
        )}
      </Panel>
    </>
  );
}
