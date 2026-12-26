"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, Panel, useToast } from "@/components/ui/ui";
import { formatDuration } from "@/lib/money";
import {
  parseFreeTimeOfferCopy,
  type FreeTimeDraft,
  type FreeTimeOfferCopy,
} from "@/lib/portal-free-time";

export function FreeTimeSettings({
  draft,
  onChange,
  installed,
}: {
  draft: FreeTimeDraft;
  onChange: (draft: FreeTimeDraft) => void;
  installed: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  const router = useRouter();

  function update(changes: Partial<FreeTimeDraft>) {
    onChange({ ...draft, ...changes });
  }

  function updateCopy(field: keyof FreeTimeOfferCopy, value: string) {
    update({ copy: { ...draft.copy, [field]: value } });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const offerCopy = parseFreeTimeOfferCopy(draft.copy);
    if (offerCopy === null) {
      setError("Fill in each offer line and button label with readable text.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/free-time", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: draft.enabled,
        durationMinutes: draft.durationMinutes,
        audience: draft.audience,
        repeatDays: draft.repeatDays,
        offerCopy,
      }),
    }).catch(() => null);
    const body: unknown = await response?.json().catch(() => null);
    setBusy(false);
    if (response === null || !response.ok) {
      const message =
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
          ? body.error
          : "Could not save free time settings.";
      setError(message);
      return;
    }
    toast(draft.enabled ? "Free time offer is on." : "Free time offer is off.");
    router.refresh();
  }

  return (
    <Panel title="Free WiFi time" className="free-time-settings">
      <p className="note">
        Show a small offer near the top of the guest page after the controller identifies an
        eligible device. The phone preview updates as you edit; save to apply changes to guests.
      </p>
      {!installed ? (
        <p className="note">Free time storage is not installed in this environment yet.</p>
      ) : null}
      <form className="form" onSubmit={(event) => void save(event)}>
        <label className="free-time-toggle">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => update({ enabled: event.target.checked })}
          />
          <span>
            <strong>Offer free time</strong>
            <small>
              {draft.enabled
                ? "Eligible guests will see the offer above vouchers and packages."
                : "The offer is hidden from guests."}
            </small>
          </span>
        </label>
        <div className="free-time-fields">
          <label className="field">
            <span>Free access (minutes)</span>
            <input
              className="input"
              type="number"
              min={1}
              max={10080}
              step={1}
              required
              value={draft.durationMinutes}
              onChange={(event) => update({ durationMinutes: Number(event.target.value) })}
            />
            <small className="note">
              {draft.durationMinutes >= 1 && draft.durationMinutes <= 10080
                ? formatDuration(draft.durationMinutes)
                : "Choose 1 to 10,080 minutes."}
            </small>
          </label>
          <label className="field">
            <span>Who can claim</span>
            <select
              className="input"
              value={draft.audience}
              onChange={(event) =>
                update({ audience: event.target.value as FreeTimeDraft["audience"] })
              }
            >
              <option value="new_only">New customers only</option>
              <option value="every_24_hours">All customers every 24 hours</option>
              <option value="returning_after_days">Returning customers after selected days</option>
            </select>
          </label>
          {draft.audience === "returning_after_days" ? (
            <label className="field">
              <span>Days between free claims</span>
              <input
                className="input"
                type="number"
                min={1}
                max={365}
                step={1}
                required
                value={draft.repeatDays}
                onChange={(event) => update({ repeatDays: Number(event.target.value) })}
              />
            </label>
          ) : null}
        </div>
        <fieldset className="free-time-copy-fieldset">
          <legend>Words on the free-time offer</legend>
          <p className="note">
            Use <code>{"{duration}"}</code> in the title or message to insert the selected free time
            automatically.
          </p>
          <div className="free-time-copy-grid">
            <label className="field">
              <span>Small heading</span>
              <input
                className="input"
                maxLength={50}
                required
                value={draft.copy.eyebrow}
                onChange={(event) => updateCopy("eyebrow", event.target.value)}
              />
            </label>
            <label className="field">
              <span>Offer title</span>
              <input
                className="input"
                maxLength={100}
                required
                value={draft.copy.title}
                onChange={(event) => updateCopy("title", event.target.value)}
              />
            </label>
            <label className="field free-time-copy-wide">
              <span>Offer message</span>
              <textarea
                className="input"
                maxLength={240}
                required
                rows={3}
                value={draft.copy.description}
                onChange={(event) => updateCopy("description", event.target.value)}
              />
            </label>
            <label className="field">
              <span>Claim button</span>
              <input
                className="input"
                maxLength={50}
                required
                value={draft.copy.claimLabel}
                onChange={(event) => updateCopy("claimLabel", event.target.value)}
              />
            </label>
            <label className="field">
              <span>Dismiss button</span>
              <input
                className="input"
                maxLength={50}
                required
                value={draft.copy.dismissLabel}
                onChange={(event) => updateCopy("dismissLabel", event.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <p className="note">
          A customer is recognized by this WiFi device. Phones using a new private WiFi address can
          appear new again. Returning customers need a previous controller-confirmed session.
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" kind="primary" busy={busy}>
          Save free time
        </Button>
      </form>
    </Panel>
  );
}
