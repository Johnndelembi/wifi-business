"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AuthFrame } from "@/components/people/auth-frame";
import { createClient } from "@/lib/supabase/client";

function nextPath(value: string | null): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/dashboard";
}

export function SignIn() {
  const router = useRouter();
  const search = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const credentials = { email: identifier.trim().toLowerCase(), password };
    if (credentials.email === "" || password.length === 0) {
      setError("Enter your email and password.");
      return;
    }

    setBusy(true);
    const { error: signInError } = await createClient().auth.signInWithPassword(credentials);
    setBusy(false);
    if (signInError) {
      setError("Those sign-in details did not match. Check them and try again.");
      return;
    }
    router.replace(nextPath(search.get("next")));
    router.refresh();
  }

  async function signInWithPasskey() {
    setBusy(true);
    setError("");
    const { error: passkeyError } = await createClient().auth.signInWithPasskey();
    setBusy(false);
    if (passkeyError) {
      setError("That passkey did not sign you in. Try again or use your password.");
      return;
    }
    router.replace(nextPath(search.get("next")));
    router.refresh();
  }

  return (
    <AuthFrame>
      <h1>Sign in</h1>
      <p className="lead">Open your HashiNet account or voucher desk.</p>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="identifier">Email</label>
          <input
            autoComplete="email"
            className="input big"
            id="identifier"
            name="identifier"
            type="email"
            onChange={(event) => setIdentifier(event.target.value)}
            required
            value={identifier}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            autoComplete="current-password"
            className="input big"
            id="password"
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </div>
        {error ? (
          <p className="danger" role="alert">
            {error}
          </p>
        ) : null}
        <button className="btn primary big" disabled={busy} type="submit">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <button
        className="btn secondary big"
        disabled={busy}
        onClick={signInWithPasskey}
        type="button"
      >
        Use a passkey
      </button>
      <p className="auth-terms">
        New to HashiNet? <Link href="/sign-up">Create an account</Link>
      </p>
    </AuthFrame>
  );
}
