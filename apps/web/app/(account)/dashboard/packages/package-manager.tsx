"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, Field, Panel, Pill, useToast } from "@/components/ui/ui";
import { formatDuration, formatTzs } from "@/lib/money";
import type { Database } from "@/lib/supabase/database.types";

type Package = Database["public"]["Tables"]["voucher_packages"]["Row"];
type DurationUnit = "minutes" | "hours" | "days";

function startingDuration(minutes: number): { value: number; unit: DurationUnit } {
  if (minutes % 1440 === 0) return { value: minutes / 1440, unit: "days" };
  if (minutes % 60 === 0) return { value: minutes / 60, unit: "hours" };
  return { value: minutes, unit: "minutes" };
}

function durationMinutes(value: string, unit: DurationUnit) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1) return null;
  const factor = unit === "days" ? 1440 : unit === "hours" ? 60 : 1;
  const total = amount * factor;
  return Number.isSafeInteger(total) && total <= 525_600 ? total : null;
}

async function requestError(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return "The request could not be completed. Try again.";
}

function PackageFields({
  prefix,
  name,
  setName,
  price,
  setPrice,
  duration,
  setDuration,
  unit,
  setUnit,
  devices,
  setDevices,
  speed,
  setSpeed,
  dataLimit,
  setDataLimit,
}: {
  prefix: string;
  name: string;
  setName: (value: string) => void;
  price: string;
  setPrice: (value: string) => void;
  duration: string;
  setDuration: (value: string) => void;
  unit: DurationUnit;
  setUnit: (value: DurationUnit) => void;
  devices: string;
  setDevices: (value: string) => void;
  speed: string;
  setSpeed: (value: string) => void;
  dataLimit: string;
  setDataLimit: (value: string) => void;
}) {
  return (
    <div className="owner-form-grid">
      <Field id={`${prefix}-name`} label="Package name">
        <input
          className="input"
          id={`${prefix}-name`}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
      </Field>
      <Field id={`${prefix}-price`} label="Price (TZS)">
        <input
          className="input"
          id={`${prefix}-price`}
          inputMode="numeric"
          min="100"
          onChange={(event) => setPrice(event.target.value)}
          required
          type="number"
          value={price}
        />
      </Field>
      <Field id={`${prefix}-duration`} label="Access time">
        <div className="input-pair">
          <input
            className="input"
            id={`${prefix}-duration`}
            inputMode="numeric"
            min="1"
            onChange={(event) => setDuration(event.target.value)}
            required
            type="number"
            value={duration}
          />
          <select
            aria-label="Duration unit"
            className="input"
            onChange={(event) => setUnit(event.target.value as DurationUnit)}
            value={unit}
          >
            <option value="minutes">Minutes</option>
            <option value="hours">Hours</option>
            <option value="days">Days</option>
          </select>
        </div>
      </Field>
      <Field id={`${prefix}-devices`} label="Device limit">
        <input
          className="input"
          id={`${prefix}-devices`}
          inputMode="numeric"
          max="20"
          min="1"
          onChange={(event) => setDevices(event.target.value)}
          required
          type="number"
          value={devices}
        />
      </Field>
      <Field id={`${prefix}-speed`} label="Speed limit (Mbps)" hint="0 means no speed cap.">
        <input
          className="input"
          id={`${prefix}-speed`}
          type="number"
          min="0"
          max="10000"
          value={speed}
          onChange={(e) => setSpeed(e.target.value)}
          required
        />
      </Field>
      <Field id={`${prefix}-data`} label="Data limit (GB)" hint="0 means unlimited data.">
        <input
          className="input"
          id={`${prefix}-data`}
          type="number"
          min="0"
          step="0.001"
          value={dataLimit}
          onChange={(e) => setDataLimit(e.target.value)}
          required
        />
      </Field>
    </div>
  );
}

function PackageEdit({ item }: { item: Package }) {
  const start = startingDuration(item.duration_minutes);
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(String(item.price_tzs));
  const [duration, setDuration] = useState(String(start.value));
  const [unit, setUnit] = useState<DurationUnit>(start.unit);
  const [devices, setDevices] = useState(String(item.device_limit));
  const [speed, setSpeed] = useState(String(item.speed_limit_mbps ?? 0));
  const [dataLimit, setDataLimit] = useState(String((item.data_limit_mb ?? 0) / 1000));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = durationMinutes(duration, unit);
    if (minutes === null) {
      setError("Enter a positive duration no longer than 365 days.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch(`/api/account/packages/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        priceTzs: Number(price),
        durationMinutes: minutes,
        deviceLimit: Number(devices),
        speedLimitMbps: Number(speed) === 0 ? null : Number(speed),
        dataLimitMb: Number(dataLimit) === 0 ? null : Number(dataLimit) * 1000,
        status: item.status,
      }),
    }).catch(() => null);
    setBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null
          ? "The server could not be reached. Try again."
          : await requestError(response),
      );
      return;
    }
    toast("Package updated.");
    router.refresh();
  }

  async function toggleStatus() {
    setBusy(true);
    const response = await fetch(`/api/account/packages/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: item.name,
        priceTzs: item.price_tzs,
        durationMinutes: item.duration_minutes,
        deviceLimit: item.device_limit,
        speedLimitMbps: item.speed_limit_mbps,
        dataLimitMb: item.data_limit_mb,
        status: item.status === "active" ? "paused" : "active",
      }),
    }).catch(() => null);
    setBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null
          ? "The server could not be reached. Try again."
          : await requestError(response),
      );
      return;
    }
    toast(item.status === "active" ? "Package paused." : "Package is active.");
    router.refresh();
  }

  return (
    <details className="package-edit">
      <summary>Edit</summary>
      <form className="package-edit-form" onSubmit={(event) => void save(event)}>
        <PackageFields
          prefix={`edit-${item.id}`}
          name={name}
          setName={setName}
          price={price}
          setPrice={setPrice}
          duration={duration}
          setDuration={setDuration}
          unit={unit}
          setUnit={setUnit}
          devices={devices}
          setDevices={setDevices}
          speed={speed}
          setSpeed={setSpeed}
          dataLimit={dataLimit}
          setDataLimit={setDataLimit}
        />
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form-actions">
          <Button busy={busy} kind="primary" type="submit">
            Save changes
          </Button>
          <Button disabled={busy} onClick={() => void toggleStatus()}>
            {item.status === "active" ? "Pause package" : "Resume package"}
          </Button>
        </div>
      </form>
    </details>
  );
}

export function PackageManager({
  initialPackages,
  listError,
}: {
  initialPackages: Package[];
  listError: boolean;
}) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("");
  const [unit, setUnit] = useState<DurationUnit>("hours");
  const [devices, setDevices] = useState("1");
  const [speed, setSpeed] = useState("0");
  const [dataLimit, setDataLimit] = useState("0");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();

  async function createPackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = durationMinutes(duration, unit);
    if (minutes === null) {
      setError("Enter a positive duration no longer than 365 days.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/packages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        priceTzs: Number(price),
        durationMinutes: minutes,
        deviceLimit: Number(devices),
        speedLimitMbps: Number(speed) === 0 ? null : Number(speed),
        dataLimitMb: Number(dataLimit) === 0 ? null : Number(dataLimit) * 1000,
      }),
    }).catch(() => null);
    setBusy(false);
    if (response === null || !response.ok) {
      setError(
        response === null
          ? "The server could not be reached. Try again."
          : await requestError(response),
      );
      return;
    }
    setName("");
    setPrice("");
    setDuration("");
    setDevices("1");
    setSpeed("0");
    setDataLimit("0");
    toast("Package created.");
    router.refresh();
  }

  return (
    <div className="owner-grid">
      <Panel className="wide" title="Create a voucher package">
        <form id="create-package" onSubmit={(event) => void createPackage(event)}>
          <PackageFields
            prefix="new-package"
            name={name}
            setName={setName}
            price={price}
            setPrice={setPrice}
            duration={duration}
            setDuration={setDuration}
            unit={unit}
            setUnit={setUnit}
            devices={devices}
            setDevices={setDevices}
            speed={speed}
            setSpeed={setSpeed}
            dataLimit={dataLimit}
            setDataLimit={setDataLimit}
          />
          <div className="form-actions">
            <Button busy={busy} kind="primary" type="submit">
              Create package
            </Button>
            {error ? (
              <span className="form-error" role="alert">
                {error}
              </span>
            ) : null}
          </div>
        </form>
      </Panel>

      <Panel
        className="wide"
        title="Your packages"
        right={<span className="note">{initialPackages.length} total</span>}
      >
        {listError ? (
          <div className="empty">
            <p>Saved packages could not be loaded. Try refreshing this page.</p>
          </div>
        ) : initialPackages.length === 0 ? (
          <div className="empty">
            <p>Your packages will appear here after you create one.</p>
          </div>
        ) : (
          <div className="package-lines">
            {initialPackages.map((item) => (
              <div className="package-item" key={item.id}>
                <div className="package-line">
                  <span className="package-line-name">
                    <b>{item.name}</b>
                    <small>
                      {item.device_limit} device{item.device_limit === 1 ? "" : "s"}
                    </small>
                  </span>
                  <strong>{formatTzs(item.price_tzs)}</strong>
                  <span>{formatDuration(item.duration_minutes)}</span>
                  <span className="package-line-actions">
                    <Pill kind={item.status === "active" ? "ok" : "neutral"}>
                      {item.status === "active" ? "Active" : "Paused"}
                    </Pill>
                    <PackageEdit item={item} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
