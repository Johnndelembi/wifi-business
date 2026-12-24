"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Panel } from "@/components/ui/ui";
import { createClient } from "@/lib/supabase/client";

type Passkey = {
  id: string;
  friendlyName: string;
  createdAt: string;
};

export function PasskeySettings() {
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const { data, error: listError } = await createClient().auth.passkey.list();
    if (listError) {
      setError("Could not load passkeys. Try again later.");
    } else {
      setPasskeys(
        data.map((passkey) => ({
          id: passkey.id,
          friendlyName: passkey.friendly_name ?? "Passkey",
          createdAt: passkey.created_at,
        })),
      );
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function addPasskey() {
    setBusy(true);
    setError("");
    const { error: registerError } = await createClient().auth.registerPasskey();
    setBusy(false);
    if (registerError) {
      setError("Passkey setup did not finish. Try again on a device with screen lock enabled.");
      return;
    }
    await refresh();
  }

  async function removePasskey(passkeyId: string) {
    setBusy(true);
    setError("");
    const { error: deleteError } = await createClient().auth.passkey.delete({ passkeyId });
    setBusy(false);
    if (deleteError) {
      setError("That passkey could not be removed.");
      return;
    }
    await refresh();
  }

  return (
    <Panel
      title="Passkeys"
      right={
        <Button busy={busy} kind="primary" onClick={() => void addPasskey()}>
          Add a passkey
        </Button>
      }
    >
      <p className="muted">
        Use your device or password manager to sign in without typing your password.
      </p>
      {error ? (
        <p className="danger" role="alert">
          {error}
        </p>
      ) : null}
      {!loaded ? <p>Loading passkeys…</p> : null}
      {loaded && passkeys.length === 0 ? <p>No passkeys added yet.</p> : null}
      {passkeys.length > 0 ? (
        <ul className="account-passkeys">
          {passkeys.map((passkey) => (
            <li key={passkey.id}>
              <div>
                <b>{passkey.friendlyName}</b>
                <span>Added {new Date(passkey.createdAt).toLocaleDateString()}</span>
              </div>
              <Button disabled={busy} kind="danger" onClick={() => void removePasskey(passkey.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
