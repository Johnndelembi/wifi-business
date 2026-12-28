"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { Button, Field, Panel, Pill, Table, useToast } from "@/components/ui/ui";
import { formatDateTime, formatDuration, formatTzs } from "@/lib/money";
import type { VoucherDateType } from "@/lib/vouchers/date-filter";
import type { Voucher } from "@/lib/vouchers/inventory";
import type { TransferAgent } from "@/lib/vouchers/transfer-agents";

type Package = { id: string; name: string; duration_minutes: number; price_tzs: number };
type TransferEvent = {
  id: string;
  fromName: string | null;
  toName: string;
  transferredAt: string;
};
type InventoryFilters = {
  code: string;
  status: string;
  dateType: VoucherDateType;
  from: string;
  to: string;
};
const emptyFilters: InventoryFilters = {
  code: "",
  status: "",
  dateType: "created",
  from: "",
  to: "",
};

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Some local HTTP browsers block the modern clipboard API; try selection copying below.
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    field.remove();
  }
  return copied;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function transferEvents(value: unknown): TransferEvent[] | null {
  if (!Array.isArray(value)) return null;
  const events: TransferEvent[] = [];
  for (const item of value) {
    const event = record(item);
    if (
      event === null ||
      typeof event.id !== "string" ||
      (event.fromName !== null && typeof event.fromName !== "string") ||
      typeof event.toName !== "string" ||
      typeof event.transferredAt !== "string"
    )
      return null;
    events.push({
      id: event.id,
      fromName: event.fromName,
      toName: event.toName,
      transferredAt: event.transferredAt,
    });
  }
  return events;
}
function vouchers(value: unknown): Voucher[] | null {
  if (!Array.isArray(value)) return null;
  const result: Voucher[] = [];
  for (const item of value) {
    const v = record(item);
    if (
      v === null ||
      typeof v.id !== "string" ||
      typeof v.code !== "string" ||
      !/^[0-9]{6}$/.test(v.code) ||
      typeof v.batchId !== "string" ||
      typeof v.packageName !== "string" ||
      typeof v.durationMinutes !== "number" ||
      typeof v.priceTzs !== "number" ||
      (v.status !== "unused" &&
        v.status !== "redeeming" &&
        v.status !== "used" &&
        v.status !== "void") ||
      typeof v.issuedBy !== "string" ||
      (v.assignedMembershipId !== null && typeof v.assignedMembershipId !== "string") ||
      (v.assignedToName !== null && typeof v.assignedToName !== "string") ||
      (v.assignedAt !== null && typeof v.assignedAt !== "string") ||
      typeof v.transferable !== "boolean" ||
      typeof v.deletable !== "boolean" ||
      typeof v.createdAt !== "string" ||
      (v.usedAt !== null && typeof v.usedAt !== "string") ||
      (v.deviceSessionId !== null && typeof v.deviceSessionId !== "string") ||
      (v.voidedAt !== null && typeof v.voidedAt !== "string")
    )
      return null;
    result.push({
      id: v.id,
      code: v.code,
      batchId: v.batchId,
      packageName: v.packageName,
      durationMinutes: v.durationMinutes,
      priceTzs: v.priceTzs,
      status: v.status,
      issuedBy: v.issuedBy,
      assignedMembershipId: v.assignedMembershipId,
      assignedToName: v.assignedToName,
      assignedAt: v.assignedAt,
      transferable: v.transferable,
      deletable: v.deletable,
      createdAt: v.createdAt,
      usedAt: v.usedAt,
      deviceSessionId: v.deviceSessionId,
      voidedAt: v.voidedAt,
    });
  }
  return result;
}

export function VoucherWorkspace({
  mode,
  packages,
  initial,
  initialError,
  initialHasMore,
  owner,
  agents,
  agentsError,
}: {
  mode: "create" | "inventory";
  packages: Package[];
  initial: Voucher[];
  initialError: string;
  initialHasMore: boolean;
  owner: boolean;
  agents: TransferAgent[];
  agentsError: boolean;
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial),
    [generated, setGenerated] = useState<Voucher[]>([]);
  const [packageId, setPackageId] = useState(packages[0]?.id ?? ""),
    [quantity, setQuantity] = useState("1");
  const [status, setStatus] = useState(""),
    [code, setCode] = useState("");
  const [dateType, setDateType] = useState<VoucherDateType>("created"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [dateFiltersOpen, setDateFiltersOpen] = useState(false);
  const [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0),
    [hasMore, setHasMore] = useState(initialHasMore);
  const [targetAgentId, setTargetAgentId] = useState(agents[0]?.membershipId ?? "");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [historyVoucher, setHistoryVoucher] = useState<{ id: string; code: string } | null>(null);
  const [history, setHistory] = useState<TransferEvent[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const requestId = useRef<string | null>(null);
  const appliedFilters = useRef<InventoryFilters>(emptyFilters);
  const historyRequest = useRef(0);
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    requestId.current ??= crypto.randomUUID();
    const response = await fetch("/api/account/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packageId, quantity: Number(quantity), requestId: requestId.current }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    const result = vouchers(body?.vouchers);
    setBusy(false);
    if (response === null || !response.ok || result === null) {
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not generate vouchers. Retry the same batch.",
      );
      return;
    }
    setGenerated(result);
    requestId.current = null;
  }
  async function load(nextOffset: number, filters = appliedFilters.current) {
    if (filters.from !== "" && filters.to !== "" && filters.from > filters.to) {
      setError("The From day must be on or before the Through day.");
      return null;
    }
    setBusy(true);
    setError("");
    const params = new URLSearchParams({
      offset: String(nextOffset),
      status: filters.status,
      dateType: filters.dateType,
      from: filters.from,
      to: filters.to,
    });
    const response = await (filters.code === ""
      ? fetch(`/api/account/vouchers?${params}`, { cache: "no-store" })
      : fetch("/api/account/vouchers/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offset: nextOffset, ...filters }),
          cache: "no-store",
        })
    ).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    const result = vouchers(body?.vouchers);
    setBusy(false);
    if (response === null || !response.ok || result === null) {
      setError(typeof body?.error === "string" ? body.error : "Could not load vouchers.");
      return null;
    }
    setItems(result);
    setOffset(nextOffset);
    setHasMore(body?.hasMore === true);
    setSelectedIds(new Set());
    setHistoryVoucher(null);
    appliedFilters.current = { ...filters };
    return result;
  }
  async function transfer(ids: string[]) {
    if (busy || targetAgentId === "" || ids.length === 0) {
      setError("Select unused owner-issued vouchers and an active agent.");
      return false;
    }
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/vouchers/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentMembershipId: targetAgentId, voucherIds: ids }),
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    setBusy(false);
    if (response === null || !response.ok || body?.transferred !== ids.length) {
      setError(typeof body?.error === "string" ? body.error : "Could not transfer these vouchers.");
      return false;
    }
    return true;
  }
  async function transferGenerated() {
    const ids = generated.map((voucher) => voucher.id);
    if (!(await transfer(ids))) return;
    const agentName = agents.find((agent) => agent.membershipId === targetAgentId)?.name ?? "Agent";
    setGenerated((current) =>
      current.map((voucher) => ({
        ...voucher,
        assignedMembershipId: targetAgentId,
        assignedToName: agentName,
        assignedAt: new Date().toISOString(),
      })),
    );
    toast(`${ids.length} ${ids.length === 1 ? "voucher" : "vouchers"} assigned to ${agentName}.`);
  }
  async function transferSelected() {
    const ids = [...selectedIds];
    if (!(await transfer(ids))) return;
    const agentName = agents.find((agent) => agent.membershipId === targetAgentId)?.name ?? "Agent";
    toast(`${ids.length} ${ids.length === 1 ? "voucher" : "vouchers"} assigned to ${agentName}.`);
    await load(offset);
  }
  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  async function showHistory(voucher: Voucher) {
    if (historyVoucher?.id === voucher.id) {
      setHistoryVoucher(null);
      return;
    }
    setHistoryVoucher({ id: voucher.id, code: voucher.code });
    setHistory([]);
    setHistoryError("");
    setHistoryBusy(true);
    const requestId = ++historyRequest.current;
    const response = await fetch(`/api/account/vouchers/${voucher.id}/transfers`, {
      cache: "no-store",
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    if (requestId !== historyRequest.current) return;
    const events = transferEvents(body?.events);
    setHistoryBusy(false);
    if (response === null || !response.ok || events === null) {
      setHistoryError(
        typeof body?.error === "string" ? body.error : "Could not load transfer history.",
      );
    } else {
      setHistory(events);
    }
  }
  async function deleteVoucher(id: string) {
    if (
      busy ||
      !window.confirm(
        "Delete this unused voucher? Its code will stop working everywhere. This cannot be undone.",
      )
    )
      return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/account/vouchers/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => null);
    const body = response === null ? null : record(await response.json().catch(() => null));
    setBusy(false);
    if (response === null || !response.ok) {
      setError(typeof body?.error === "string" ? body.error : "Could not delete this voucher.");
      return;
    }
    const refreshed = await load(offset);
    if (refreshed?.length === 0 && offset > 0) await load(Math.max(0, offset - 50));
  }
  async function copyCodes() {
    if (await copyText(generated.map((v) => v.code).join("\n")).catch(() => false)) {
      setError("");
      toast("Voucher codes copied.");
    } else {
      setError("Select the codes to copy, or print this batch.");
    }
  }
  async function copyVoucher(code: string) {
    if (await copyText(code).catch(() => false)) {
      setError("");
      toast("Voucher code copied.");
    } else {
      setError("Could not copy automatically. Select the six-digit code and copy it.");
    }
  }
  if (mode === "create") {
    const selectedPackage = packages.find((p) => p.id === packageId);
    const count = Number(quantity);
    const validCount = Number.isInteger(count) && count >= 1 && count <= 50;
    const result = generated[0];
    const changeQuantity = (difference: number) => {
      const current = validCount ? count : 1;
      setQuantity(String(Math.max(1, Math.min(50, current + difference))));
      requestId.current = null;
    };
    return (
      <div className="voucher-create-page">
        {result ? (
          <Panel
            className="voucher-result-panel"
            title={`${generated.length} ${generated.length === 1 ? "voucher" : "vouchers"} ready`}
            right={
              <button
                className="link"
                type="button"
                onClick={() => {
                  setGenerated([]);
                  setError("");
                }}
              >
                Create another batch
              </button>
            }
          >
            <div className="voucher-result-summary">
              <strong>{result.packageName}</strong>
              <span>{formatDuration(result.durationMinutes)} per code</span>
              <b>{formatTzs(result.priceTzs)} each</b>
            </div>
            <div className="form-actions voucher-result-actions">
              <Button kind="primary" onClick={() => void copyCodes()}>
                {generated.length === 1 ? "Copy code" : "Copy all codes"}
              </Button>
              <Button onClick={() => window.print()}>Print codes</Button>
            </div>
            {agentsError ? (
              <p className="form-error" role="alert">
                Could not load voucher agents. Refresh to transfer this batch.
              </p>
            ) : agents.length === 0 ? (
              <p className="voucher-result-assignment">
                <Link className="link" href="/dashboard/agents">
                  Add an agent
                </Link>{" "}
                to transfer these codes.
              </p>
            ) : (
              <div className="voucher-transfer-controls voucher-result-transfer">
                <Field
                  id="generated-transfer-agent"
                  label={
                    result.assignedToName ? "Reassign batch to agent" : "Assign batch to agent"
                  }
                >
                  <select
                    className="input"
                    id="generated-transfer-agent"
                    value={targetAgentId}
                    onChange={(event) => setTargetAgentId(event.target.value)}
                  >
                    {agents.map((agent) => (
                      <option key={agent.membershipId} value={agent.membershipId}>
                        {agent.name} {agent.email ? `· ${agent.email}` : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button busy={busy} onClick={() => void transferGenerated()}>
                  {result.assignedToName ? "Reassign batch" : "Transfer batch"}
                </Button>
              </div>
            )}
            {result.assignedToName ? (
              <p className="voucher-result-assignment">
                Assigned to <strong>{result.assignedToName}</strong>
              </p>
            ) : null}
            {error !== "" ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="voucher-print-grid">
              {generated.map((v) => (
                <div className="voucher-print-ticket" key={v.id}>
                  <strong>{v.code}</strong>
                  <small>
                    {v.packageName} · {formatDuration(v.durationMinutes)} · {formatTzs(v.priceTzs)}
                  </small>
                </div>
              ))}
            </div>
          </Panel>
        ) : (
          <Panel className="voucher-create-panel" title="New batch">
            {packages.length === 0 ? (
              <div className="voucher-create-empty">
                {error !== "" ? (
                  <>
                    <p className="form-error" role="alert">
                      {error}
                    </p>
                    <Button onClick={() => window.location.reload()}>Try again</Button>
                  </>
                ) : (
                  <>
                    <p>Create a package before making voucher codes.</p>
                    <Link className="btn primary" href="/dashboard/packages">
                      Go to packages
                    </Link>
                  </>
                )}
              </div>
            ) : (
              <form className="voucher-create-form" onSubmit={(event) => void generate(event)}>
                <fieldset className="voucher-package-picker" disabled={busy}>
                  <legend>Package</legend>
                  <div className="voucher-package-grid">
                    {packages.map((p) => (
                      <label className="voucher-package-choice" key={p.id}>
                        <input
                          name="packageId"
                          type="radio"
                          checked={packageId === p.id}
                          value={p.id}
                          onChange={() => {
                            setPackageId(p.id);
                            requestId.current = null;
                          }}
                          required
                        />
                        <span>
                          <strong>{p.name}</strong>
                          <small>{formatDuration(p.duration_minutes)} per code</small>
                          <b>{formatTzs(p.price_tzs)}</b>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="voucher-create-review">
                  <Field id="voucher-quantity" label="Number of codes" hint="1 to 50 per batch">
                    <div className="voucher-quantity-control">
                      <button
                        aria-label="Decrease quantity"
                        type="button"
                        disabled={busy || (validCount && count <= 1)}
                        onClick={() => changeQuantity(-1)}
                      >
                        −
                      </button>
                      <input
                        className="input"
                        id="voucher-quantity"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="50"
                        step="1"
                        value={quantity}
                        onChange={(event) => {
                          setQuantity(event.target.value);
                          requestId.current = null;
                        }}
                        disabled={busy}
                        required
                      />
                      <button
                        aria-label="Increase quantity"
                        type="button"
                        disabled={busy || (validCount && count >= 50)}
                        onClick={() => changeQuantity(1)}
                      >
                        +
                      </button>
                    </div>
                  </Field>
                  <div className="voucher-batch-value" aria-live="polite">
                    <span>Batch face value</span>
                    <strong>
                      {selectedPackage && validCount
                        ? formatTzs(selectedPackage.price_tzs * count)
                        : "—"}
                    </strong>
                    <small>
                      {selectedPackage && validCount
                        ? `${count} × ${formatTzs(selectedPackage.price_tzs)} per code`
                        : "Choose a package and quantity"}
                    </small>
                  </div>
                </div>
                {error !== "" ? (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <Button
                  className="voucher-generate-button"
                  busy={busy}
                  disabled={!selectedPackage || !validCount}
                  kind="primary"
                  type="submit"
                >
                  {validCount
                    ? `Generate ${count} ${count === 1 ? "voucher" : "vouchers"}`
                    : "Generate vouchers"}
                </Button>
              </form>
            )}
          </Panel>
        )}
      </div>
    );
  }
  return (
    <Panel title="Voucher inventory" right={<Button onClick={() => window.print()}>Print</Button>}>
      <form
        className="voucher-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load(0, { code, status, dateType, from, to });
        }}
      >
        <div className="voucher-filter-fields">
          <Field id="voucher-search-code" label="Code">
            <input
              className="input"
              id="voucher-search-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="Six-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ""))}
            />
          </Field>
          <Field id="voucher-filter-status" label="Status">
            <select
              className="input"
              id="voucher-filter-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="unused">Unused</option>
              <option value="redeeming">Connecting</option>
              <option value="used">Used</option>
              <option value="void">Deleted</option>
            </select>
          </Field>
          <button
            className="voucher-date-filter-toggle"
            type="button"
            aria-controls="voucher-date-fields"
            aria-expanded={dateFiltersOpen}
            data-active={dateType !== "created" || from !== "" || to !== ""}
            onClick={() => setDateFiltersOpen((open) => !open)}
          >
            Dates{dateType !== "created" || from !== "" || to !== "" ? " · Set" : ""}
          </button>
          <div
            className="voucher-filter-date-fields"
            id="voucher-date-fields"
            data-open={dateFiltersOpen}
          >
            <Field id="voucher-date-type" label="Calendar date">
              <select
                className="input"
                id="voucher-date-type"
                value={dateType}
                onChange={(e) => setDateType(e.target.value as VoucherDateType)}
              >
                <option value="created">Created date</option>
                <option value="used">Used date</option>
              </select>
            </Field>
            <Field id="voucher-date-from" label="From day">
              <input
                className="input"
                id="voucher-date-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field id="voucher-date-to" label="Through day">
              <input
                className="input"
                id="voucher-date-to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
        </div>
        <div className="form-actions">
          <Button busy={busy} type="submit">
            Apply filters
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setCode("");
              setStatus("");
              setDateType("created");
              setFrom("");
              setTo("");
              setDateFiltersOpen(false);
              void load(0, emptyFilters);
            }}
          >
            Clear filters
          </Button>
        </div>
      </form>
      {error !== "" ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p>
          {owner ? (
            <>
              No vouchers match. <Link href="/dashboard/vouchers/create">Create vouchers</Link>
            </>
          ) : (
            "No vouchers have been transferred to you, or none match these filters."
          )}
        </p>
      ) : (
        <>
          {owner && items.some((voucher) => voucher.transferable) ? (
            agentsError ? (
              <p className="form-error" role="alert">
                Could not load voucher agents. Refresh to transfer codes.
              </p>
            ) : agents.length === 0 ? (
              <p className="note">
                <Link href="/dashboard/agents">Add an agent</Link> to transfer unused owner-issued
                vouchers.
              </p>
            ) : (
              <div className="voucher-transfer-controls voucher-inventory-transfer">
                <Field id="inventory-transfer-agent" label="Transfer selected vouchers to">
                  <select
                    className="input"
                    id="inventory-transfer-agent"
                    value={targetAgentId}
                    onChange={(event) => setTargetAgentId(event.target.value)}
                  >
                    {agents.map((agent) => (
                      <option key={agent.membershipId} value={agent.membershipId}>
                        {agent.name} {agent.email ? `· ${agent.email}` : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button
                  busy={busy}
                  disabled={selectedIds.size === 0}
                  onClick={() => void transferSelected()}
                >
                  Transfer {selectedIds.size} selected
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    const eligible = items
                      .filter((voucher) => voucher.transferable)
                      .map((voucher) => voucher.id);
                    setSelectedIds(
                      selectedIds.size === eligible.length ? new Set() : new Set(eligible),
                    );
                  }}
                >
                  {selectedIds.size === items.filter((voucher) => voucher.transferable).length
                    ? "Clear selection"
                    : "Select all on page"}
                </Button>
                <small className="note">
                  Only unused owner-issued vouchers can be transferred.
                </small>
              </div>
            )
          ) : null}
          <Table
            label="Voucher inventory"
            cols={[
              ["Code"],
              ["Package"],
              ["Price", true],
              ["Issued by"],
              ...(owner ? [["Held by"] as [string]] : []),
              ["Created"],
              ["Use status"],
            ]}
            rows={items.map((v) => ({
              key: v.id,
              className:
                v.status === "unused"
                  ? "voucher-row-unused"
                  : v.status === "used"
                    ? "voucher-row-used"
                    : undefined,
              cells: [
                <span className="voucher-code-actions" key="code">
                  {owner && v.transferable && agents.length > 0 ? (
                    <input
                      type="checkbox"
                      aria-label={`Select voucher ${v.code} for transfer`}
                      checked={selectedIds.has(v.id)}
                      disabled={busy}
                      onChange={() => toggleSelected(v.id)}
                    />
                  ) : null}
                  <strong className="voucher-code">{v.code}</strong>
                  {v.status === "unused" ? (
                    <Button disabled={busy} onClick={() => void copyVoucher(v.code)}>
                      Copy code
                    </Button>
                  ) : null}
                  {v.deletable ? (
                    <Button kind="danger" disabled={busy} onClick={() => void deleteVoucher(v.id)}>
                      Delete
                    </Button>
                  ) : null}
                </span>,
                <span key="package">
                  {v.packageName}
                  <small className="sub block">{formatDuration(v.durationMinutes)}</small>
                </span>,
                <strong className="voucher-price" key="price">
                  {formatTzs(v.priceTzs)}
                </strong>,
                v.issuedBy,
                ...(owner
                  ? [
                      <span key="holder">
                        {v.assignedToName ?? "Owner inventory"}
                        {v.assignedAt ? (
                          <small className="sub block">Since {formatDateTime(v.assignedAt)}</small>
                        ) : null}
                        {v.assignedMembershipId ? (
                          <Button disabled={busy} onClick={() => void showHistory(v)}>
                            Transfer history
                          </Button>
                        ) : null}
                      </span>,
                    ]
                  : []),
                formatDateTime(v.createdAt),
                <span key="status">
                  <Pill
                    kind={
                      v.status === "used"
                        ? "bad"
                        : v.status === "unused"
                          ? "ok"
                          : v.status === "redeeming"
                            ? "wait"
                            : "neutral"
                    }
                  >
                    {v.status === "redeeming"
                      ? "Connecting"
                      : v.status === "used"
                        ? "Used"
                        : v.status === "void"
                          ? "Deleted"
                          : "Unused"}
                  </Pill>
                  {v.usedAt ? (
                    <small className="sub block">{formatDateTime(v.usedAt)}</small>
                  ) : null}
                  {v.voidedAt ? (
                    <small className="sub block">{formatDateTime(v.voidedAt)}</small>
                  ) : null}
                </span>,
              ],
            }))}
          />
          {historyVoucher ? (
            <section
              className="voucher-transfer-history"
              aria-label={`Transfer history for ${historyVoucher.code}`}
            >
              <div className="voucher-transfer-history-head">
                <strong>Transfer history · {historyVoucher.code}</strong>
                <Button onClick={() => setHistoryVoucher(null)}>Close</Button>
              </div>
              {historyBusy ? <p>Loading history…</p> : null}
              {historyError ? (
                <p className="form-error" role="alert">
                  {historyError}
                </p>
              ) : null}
              {!historyBusy && !historyError && history.length === 0 ? (
                <p>No transfer was recorded for this voucher.</p>
              ) : null}
              {history.length > 0 ? (
                <ol>
                  {history.map((event) => (
                    <li key={event.id}>
                      <b>{event.fromName ?? "Owner inventory"}</b> → <b>{event.toName}</b>
                      <small className="sub block">{formatDateTime(event.transferredAt)}</small>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          ) : null}
        </>
      )}
      <div className="form-actions">
        <Button disabled={busy || offset === 0} onClick={() => void load(Math.max(0, offset - 50))}>
          Previous
        </Button>
        <Button disabled={busy || !hasMore} onClick={() => void load(offset + 50)}>
          Next
        </Button>
        <span className="note">
          Used and deleted codes cannot be reused. Deleted codes are under the Deleted filter.
        </span>
      </div>
    </Panel>
  );
}
