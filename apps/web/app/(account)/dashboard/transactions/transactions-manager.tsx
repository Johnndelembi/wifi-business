"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Field, Pill, Table } from "@/components/ui/ui";
import { formatDateTime, formatTzs } from "@/lib/money";
import type { Database } from "@/lib/supabase/database.types";

type Transaction = Database["public"]["Views"]["account_transactions"]["Row"];
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function rows(value: unknown): Transaction[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is Transaction => {
    const r = record(v);
    return (
      r !== null &&
      typeof r.id === "string" &&
      typeof r.account_id === "string" &&
      r.transaction_type === "payment" &&
      typeof r.amount_tzs === "number" &&
      typeof r.provider_fee_tzs === "number" &&
      typeof r.status === "string" &&
      typeof r.created_at === "string" &&
      typeof r.description === "string" &&
      (r.counterparty === null || typeof r.counterparty === "string") &&
      (r.reference === null || typeof r.reference === "string")
    );
  });
}
function cell(value: string) {
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function TransactionsManager({
  initialRows,
  initialHasMore,
}: {
  initialRows: Transaction[];
  initialHasMore: boolean;
}) {
  const [items, setItems] = useState(initialRows),
    [more, setMore] = useState(initialHasMore),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestVersion = useRef(0);
  function params(offset: number) {
    return new URLSearchParams({ offset: String(offset), search, status, from, to });
  }
  useEffect(() => {
    const version = ++requestVersion.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      const p = new URLSearchParams({ offset: "0", search, status, from, to });
      const response = await fetch(`/api/account/transactions?${p}`, { cache: "no-store" }).catch(
        () => null,
      );
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (version !== requestVersion.current) return;
      setBusy(false);
      if (!response?.ok) {
        setError(typeof body?.error === "string" ? body.error : "Could not filter transactions.");
        return;
      }
      setError("");
      setItems(rows(body?.rows));
      setMore(body?.hasMore === true);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, status, from, to]);
  async function loadMore() {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/account/transactions?${params(items.length)}`, {
      cache: "no-store",
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    setBusy(false);
    if (!response?.ok) {
      setError("Could not load more transactions.");
      return;
    }
    setItems((current) => [...current, ...rows(body?.rows)]);
    setMore(body?.hasMore === true);
  }
  async function exportAll() {
    setBusy(true);
    setError("");
    let result: Transaction[] = [],
      hasMore = true;
    while (hasMore) {
      const response = await fetch(`/api/account/transactions?${params(result.length)}`, {
        cache: "no-store",
      }).catch(() => null);
      const body = response === null ? null : record(await response.json().catch(() => null));
      if (!response?.ok) {
        setError("Could not export the transaction range.");
        setBusy(false);
        return;
      }
      const next = rows(body?.rows);
      result.push(...next);
      hasMore = body?.hasMore === true && next.length > 0;
    }
    const csv = [
      ["date", "description", "amount_tzs", "fee_tzs", "status", "mobile_number", "reference"],
      ...result.map((r) => [
        r.created_at,
        r.description,
        String(r.amount_tzs),
        String(r.provider_fee_tzs),
        r.status,
        r.counterparty ?? "",
        r.reference ?? "",
      ]),
    ]
      .map((line) => line.map(cell).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "hashinet-transactions.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBusy(false);
  }
  return (
    <>
      <div className="owner-form-grid transaction-filters">
        <Field id="transaction-search" label="Search payments">
          <input
            className="input"
            id="transaction-search"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Reference, package or mobile number"
          />
        </Field>
        <Field id="transaction-status" label="Status">
          <select
            className="input"
            id="transaction-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {["created", "pending", "succeeded", "failed", "expired"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field id="transaction-from" label="From (Dar es Salaam)">
          <input
            className="input"
            id="transaction-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field id="transaction-to" label="To (Dar es Salaam)">
          <input
            className="input"
            id="transaction-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      </div>
      <div className="form-actions">
        <Button busy={busy} onClick={() => void exportAll()}>
          Export matching transactions
        </Button>
      </div>
      {error !== "" ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {items.length ? (
        <Table
          label="Account transactions"
          cols={[
            ["Payment"],
            ["Package"],
            ["Mobile number"],
            ["Amount", true],
            ["Fee", true],
            ["Status"],
          ]}
          rows={items.map((r) => ({
            key: r.id,
            cells: [
              <span key="ref">
                {r.reference}
                <small className="sub block">{formatDateTime(r.created_at)}</small>
              </span>,
              r.description,
              r.counterparty ?? "—",
              formatTzs(r.amount_tzs),
              formatTzs(r.provider_fee_tzs),
              <Pill
                key="status"
                kind={
                  r.status === "succeeded"
                    ? "ok"
                    : r.status === "failed" || r.status === "expired"
                      ? "bad"
                      : "wait"
                }
              >
                {r.status}
              </Pill>,
            ],
          }))}
        />
      ) : (
        <p>No transactions match these filters.</p>
      )}
      {more ? (
        <div className="form-actions">
          <Button busy={busy} onClick={() => void loadMore()}>
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );
}
