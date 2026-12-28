import { redirect } from "next/navigation";
import { Head, Panel, Pill } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { TRANSACTION_STATUSES } from "./transaction-statuses";
import { TransactionsManager } from "./transactions-manager";

const PAGE_SIZE = 50;

function TransactionStatusHelp() {
  return (
    <details className="transaction-status-help">
      <summary title="Transaction status help">
        <span className="transaction-status-mark" aria-hidden="true">
          ?
        </span>
        <span className="sr-only">Explain transaction statuses</span>
      </summary>
      <section className="transaction-status-guide" aria-label="Transaction statuses">
        <h2>Transaction statuses</h2>
        <dl>
          {TRANSACTION_STATUSES.map((status) => (
            <div key={status.value}>
              <dt>
                <Pill kind={status.kind}>{status.label}</Pill>
              </dt>
              <dd>{status.description}</dd>
            </div>
          ))}
        </dl>
        <p>
          These statuses describe payments. A successful payment still needs controller confirmation
          before a device is online.
        </p>
      </section>
    </details>
  );
}

export default async function TransactionsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const { data, error } = await owner.supabase
    .from("account_transactions")
    .select(
      "id, account_id, transaction_type, amount_tzs, provider_fee_tzs, status, created_at, description, counterparty, reference",
    )
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false })
    .range(0, PAGE_SIZE);
  if (error) {
    return (
      <>
        <Head
          title="Transactions"
          sub="Review payments for your account."
          actions={<TransactionStatusHelp />}
        />
        <Panel title="Could not load transactions">
          <p>Refresh the page and try again.</p>
        </Panel>
      </>
    );
  }
  const rows = data ?? [];
  return (
    <>
      <Head
        title="Transactions"
        sub="Review payments for your account."
        actions={<TransactionStatusHelp />}
      />
      <TransactionsManager
        initialRows={rows.slice(0, PAGE_SIZE)}
        initialHasMore={rows.length > PAGE_SIZE}
      />
    </>
  );
}
