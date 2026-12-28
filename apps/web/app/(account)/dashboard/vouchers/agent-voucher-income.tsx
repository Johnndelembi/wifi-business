"use client";

import { useRef, useState } from "react";
import { Panel, Table } from "@/components/ui/ui";
import type { OverviewPeriod } from "@/lib/account/overview-period-metrics";
import { formatTzs } from "@/lib/money";
import { type AgentIncomeMetrics, parseAgentIncomeMetrics } from "@/lib/vouchers/agent-income";

const periods: { id: OverviewPeriod; label: string }[] = [
  { id: "day", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];
const dayFormatter = new Intl.DateTimeFormat("en-TZ", {
  timeZone: "Africa/Dar_es_Salaam",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatDay(day: string) {
  return dayFormatter.format(new Date(`${day}T12:00:00+03:00`));
}

export function AgentVoucherIncome({
  initial,
  initialError,
}: {
  initial: AgentIncomeMetrics | null;
  initialError: string;
}) {
  const [period, setPeriod] = useState<OverviewPeriod>("day");
  const [cache, setCache] = useState<Partial<Record<OverviewPeriod, AgentIncomeMetrics>>>(
    initial === null ? {} : { day: initial },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const sequence = useRef(0);

  async function selectPeriod(next: OverviewPeriod) {
    setPeriod(next);
    setError("");
    const requestId = ++sequence.current;
    setBusy(true);
    const response = await fetch(`/api/account/vouchers/income?period=${next}`, {
      cache: "no-store",
    }).catch(() => null);
    const body: unknown = response === null ? null : await response.json().catch(() => null);
    if (requestId !== sequence.current) return;
    const metrics = parseAgentIncomeMetrics(body);
    if (response === null || !response.ok || metrics === null || metrics.period !== next) {
      setError("Could not load your income for this period. Try again.");
    } else {
      setCache((current) => ({ ...current, [next]: metrics }));
    }
    setBusy(false);
  }

  const metrics = cache[period];
  const periodLabel = periods.find((choice) => choice.id === period)?.label ?? "Today";
  return (
    <Panel
      className="agent-income-panel"
      title="Your voucher income"
      right={<span className="note">{periodLabel}</span>}
    >
      <div className="voucher-income-summary">
        <span>Redeemed voucher value {period === "day" ? "today" : `this ${period}`}</span>
        <strong aria-live="polite">{metrics ? formatTzs(metrics.incomeTzs) : "—"}</strong>
      </div>
      <fieldset className="period-switch">
        <legend className="sr-only">Your income period</legend>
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
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {metrics ? (
        <Table
          label={`Your daily voucher income for ${periodLabel.toLowerCase()}`}
          cols={[["Day"], ["Used vouchers", true], ["Income", true]]}
          rows={metrics.days.map((day) => ({
            key: day.day,
            cells: [
              formatDay(day.day),
              new Intl.NumberFormat("en").format(day.usedVouchers),
              <strong key="income">{formatTzs(day.incomeTzs)}</strong>,
            ],
          }))}
        />
      ) : busy ? (
        <p>Loading daily income…</p>
      ) : null}
      <p className="note agent-income-note">
        A code counts when WiFi access is confirmed. This is voucher value, not a cash receipt.
      </p>
    </Panel>
  );
}
