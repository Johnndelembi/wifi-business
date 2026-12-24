"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AuthFrame } from "@/components/people/auth-frame";
import { createClient } from "@/lib/supabase/client";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
    const { data, error: signUpError } = await createClient().auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { name: name.trim(), account_name: accountName.trim() },
        emailRedirectTo: `${siteUrl}/auth/callback?next=/dashboard`,
      },
    });
    setBusy(false);
    if (signUpError) {
      setError("We could not create that account. Check the details or try signing in.");
      return;
    }
    if (data.session === null) {
      setMessage(
        "Check your email for a confirmation link. Your account opens after you confirm it.",
      );
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <AuthFrame>
      <h1>Create your account</h1>
      <p className="lead">
        Your account gives you control of your access points and voucher sales.
      </p>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input
            autoComplete="name"
            className="input big"
            id="name"
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </div>
        <div className="field">
          <label htmlFor="account-name">Account name</label>
          <input
            className="input big"
            id="account-name"
            onChange={(event) => setAccountName(event.target.value)}
            required
            value={accountName}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            autoComplete="email"
            className="input big"
            id="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            autoComplete="new-password"
            className="input big"
            id="password"
            minLength={8}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          <small className="hint">Use at least 8 characters.</small>
        </div>
        {error ? (
          <p className="danger" role="alert">
            {error}
          </p>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
        <button className="btn primary big" disabled={busy} type="submit">
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="auth-terms">
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
    </AuthFrame>
  );
}
