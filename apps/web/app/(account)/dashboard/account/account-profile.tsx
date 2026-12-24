"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, Field, Panel } from "@/components/ui/ui";

function ChangePassword() {
  const [current, setCurrent] = useState(""),
    [next, setNext] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const response = await fetch("/api/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    }).catch(() => null);
    setBusy(false);
    setCurrent("");
    setNext("");
    setMessage(
      response?.ok
        ? "Password changed."
        : "Password could not be changed. Verify your current password and try again.",
    );
  }
  return (
    <details>
      <summary>Change password</summary>
      <form className="form" onSubmit={(e) => void save(e)}>
        <Field id="current-password" label="Current password">
          <input
            className="input"
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
            maxLength={128}
          />
        </Field>
        <Field id="new-password" label="New password">
          <input
            className="input"
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
            minLength={8}
            maxLength={128}
          />
        </Field>
        <Button type="submit" busy={busy}>
          Change password
        </Button>
        {message !== "" ? <p role="status">{message}</p> : null}
      </form>
    </details>
  );
}
export function AccountProfile({
  name,
  business,
  email,
}: {
  name: string;
  business: string;
  email: string | null;
}) {
  const [fullName, setName] = useState(name),
    [businessName, setBusiness] = useState(business),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const router = useRouter();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, businessName }),
    }).catch(() => null);
    setBusy(false);
    setMessage(response?.ok ? "Profile saved." : "Could not save your profile. Try again.");
    if (response?.ok) router.refresh();
  }
  return (
    <div className="owner-grid">
      <Panel title="Business profile">
        <form className="form" onSubmit={(e) => void save(e)}>
          <Field id="account-name" label="Your name">
            <input
              className="input"
              id="account-name"
              value={fullName}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={1}
              maxLength={100}
            />
          </Field>
          <Field id="account-business" label="Business name">
            <input
              className="input"
              id="account-business"
              value={businessName}
              onChange={(e) => setBusiness(e.target.value)}
              required
              minLength={2}
              maxLength={160}
            />
          </Field>
          <Button busy={busy} type="submit" kind="primary">
            Save profile
          </Button>
          {message !== "" ? <p role="status">{message}</p> : null}
        </form>
      </Panel>
      <Panel title="Sign-in methods">
        <p>{email}</p>
        <p>Sign in with your email and password, or your device’s passkey.</p>
        <ChangePassword />
        <Link className="btn" href="/dashboard/security">
          Manage passkeys
        </Link>
      </Panel>
    </div>
  );
}
