"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Field, Panel, Pill, Table, useToast } from "@/components/ui/ui";
import type { Database } from "@/lib/supabase/database.types";

type Agent = Database["public"]["Functions"]["list_voucher_agents"]["Returns"][number];

async function responseError(response: Response): Promise<string> {
  const value: unknown = await response.json().catch(() => null);
  if (typeof value === "object" && value !== null && "error" in value) {
    const error = value.error;
    if (typeof error === "string") return error;
  }
  return "The request could not be completed. Try again.";
}

function ResetAgentPassword({ agentId }: { agentId: string }) {
  const [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const response = await fetch(`/api/account/agents/${agentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_password", password }),
    }).catch(() => null);
    setBusy(false);
    setPassword("");
    setMessage(
      response?.ok
        ? "Password reset. Give the new password to the agent."
        : "Could not reset the password.",
    );
  }
  return (
    <details>
      <summary>Reset password</summary>
      <form onSubmit={(e) => void reset(e)} className="form">
        <Field id={`reset-${agentId}`} label="New agent password">
          <input
            className="input"
            id={`reset-${agentId}`}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            required
          />
        </Field>
        <Button type="submit" busy={busy}>
          Set password
        </Button>
        {message !== "" ? <p role="status">{message}</p> : null}
      </form>
    </details>
  );
}
export function AgentManagement({
  agents: initialAgents,
  listError,
}: {
  agents: Agent[];
  listError: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [agents, setAgents] = useState(initialAgents);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setAgents(initialAgents), [initialAgents]);

  async function addAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/account/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await responseError(response));
      return;
    }
    setName("");
    setEmail("");
    setPassword("");
    toast("Voucher agent added. Give them their email and password.");
    router.refresh();
  }

  async function removeAgent(agent: Agent) {
    const response = await fetch(`/api/account/agents/${agent.membership_id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_access", active: agent.status !== "active" }),
    });
    if (!response.ok) {
      setError(await responseError(response));
      return;
    }
    toast(agent.status === "active" ? "Agent access paused." : "Agent access restored.");
    router.refresh();
  }

  const rows = agents.map((agent) => ({
    key: agent.membership_id,
    cells: [
      agent.full_name,
      agent.email ?? "Email required",
      <Pill key="status" kind={agent.status === "active" ? "ok" : "neutral"}>
        {agent.status === "active" ? "Active" : "Paused"}
      </Pill>,
      <div key="actions">
        <Button onClick={() => void removeAgent(agent)}>
          {agent.status === "active" ? "Pause access" : "Restore access"}
        </Button>
        <ResetAgentPassword agentId={agent.membership_id} />
      </div>,
    ],
  }));

  return (
    <div className="account-agent-grid">
      <Panel title="Add a voucher agent">
        <form className="form" id="add-voucher-agent" onSubmit={addAgent}>
          <Field id="agent-name" label="Agent name">
            <input
              autoComplete="name"
              className="input"
              id="agent-name"
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </Field>
          <Field
            id="agent-email"
            label="Login email"
            hint="Agents use the same email sign-in form as owners."
          >
            <input
              autoComplete="email"
              className="input"
              id="agent-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="agent@example.com"
              required
              type="email"
              value={email}
            />
          </Field>
          <Field
            id="agent-password"
            label="Initial password"
            hint="At least 8 characters. Give this to the agent directly."
          >
            <input
              autoComplete="new-password"
              className="input"
              id="agent-password"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </Field>
          {error ? (
            <p className="danger" role="alert">
              {error}
            </p>
          ) : null}
          <Button busy={busy} kind="primary" type="submit">
            Add agent
          </Button>
        </form>
      </Panel>
      <Panel title={`Your agents · ${agents.length}`}>
        {listError ? (
          <p>Saved agents could not be loaded. Try refreshing this page.</p>
        ) : agents.length === 0 ? (
          <p>No agents yet. Add someone who sells vouchers for this account.</p>
        ) : (
          <Table
            cols={[["Name"], ["Email"], ["Status"], [""]]}
            label="Voucher agents"
            rows={rows}
          />
        )}
      </Panel>
    </div>
  );
}
