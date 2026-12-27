import Link from "next/link";
import { redirect } from "next/navigation";
import { Head, Panel, Pill, Table } from "@/components/ui/ui";
import { parseOverviewPeriodMetrics } from "@/lib/account/overview-period-metrics";
import { getOwnerContext } from "@/lib/account/owner";
import { formatDateTime, formatTzs } from "@/lib/money";
import { OverviewPeriodCards } from "./overview-period-metrics";

export default async function OverviewPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers/create");
  const [summary, periodResult, apResult, payments] = await Promise.all([
    owner.supabase.rpc("owner_overview", {}),
    owner.supabase.rpc("owner_period_metrics", { target_period: "day" }),
    owner.supabase
      .from("access_points")
      .select("id,name,model,status,ssid_name")
      .is("removed_at", null)
      .eq("account_id", owner.accountId)
      .order("created_at", { ascending: false })
      .limit(5),
    owner.supabase
      .from("payments")
      .select("id,reference,amount_tzs,status,package_name_snapshot,created_at,provider_mode")
      .eq("account_id", owner.accountId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const head = (
    <Head
      title="Your WiFi business"
      sub="Sales, guests, and your network at a glance."
      actions={
        <Link className="btn primary" href="/dashboard/vouchers/create">
          Create vouchers
        </Link>
      }
    />
  );
  if (summary.error || summary.data === null)
    return (
      <>
        {head}
        <Panel title="Dashboard is not ready">
          <p>Apply the approved workspace migration and refresh. No sample totals are shown.</p>
        </Panel>
      </>
    );
  const totals = summary.data;
  const n = (key: string) => (typeof totals[key] === "number" ? totals[key] : 0);
  return (
    <>
      {head}
      <section className="figs owner-metrics" aria-label="Account summary">
        <OverviewPeriodCards
          initial={periodResult.error ? null : parseOverviewPeriodMetrics(periodResult.data)}
          fallbackToday={{
            revenue: n("todayIncomeTzs"),
            voucher: n("todayVoucherIncomeTzs"),
            mobile: n("todayMobileMoneyIncomeTzs"),
          }}
        />
        {[
          ["Connected now", String(n("connectedDevices")), "Recently confirmed by the controller"],
          [
            "Access points",
            `${n("connectedAccessPoints")} / ${n("accessPoints")}`,
            "Confirmed by the controller",
          ],
          ["Unused vouchers", String(n("unusedVouchers")), "Single-use codes ready to hand out"],
        ].map(([label, value, detail]) => (
          <div className="fig" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </section>
      <div className="owner-grid">
        <Panel
          title="Network status"
          right={
            <Link className="link" href="/dashboard/access-points">
              Manage access points
            </Link>
          }
        >
          {(apResult.data ?? []).length ? (
            (apResult.data ?? []).map((ap) => (
              <div className="portal-status-line" key={ap.id}>
                <span>
                  <b>{ap.name}</b>
                  <small>
                    {ap.model} · {ap.ssid_name}
                  </small>
                </span>
                <Pill kind={ap.status === "connected" ? "ok" : "wait"}>{ap.status}</Pill>
              </div>
            ))
          ) : (
            <p>Add your first access point to connect a guest WiFi network.</p>
          )}
          <div className="portal-status-line">
            <b>Captive portal</b>
            <Pill kind={totals.portalPublished === true ? "ok" : "wait"}>
              {totals.portalPublished === true ? "Published" : "Draft"}
            </Pill>
          </div>
        </Panel>
        <Panel title="Voucher desk">
          <p>
            {String(n("activePackages"))} active packages · {String(n("usedVouchers"))} used codes
          </p>
          <p>Generate codes using a package and quantity. Every code connects one device once.</p>
          <Link className="btn" href="/dashboard/vouchers">
            View vouchers
          </Link>
          {Number(n("testIncomeTzs")) > 0 ? (
            <p className="note">
              Test payments today: {formatTzs(Number(n("testIncomeTzs")))}. Excluded from income.
            </p>
          ) : null}
        </Panel>
        <Panel
          className="wide"
          title="Recent transactions"
          right={
            <Link className="link" href="/dashboard/transactions">
              All transactions
            </Link>
          }
        >
          {payments.error ? (
            <p>Could not load transactions.</p>
          ) : payments.data?.length ? (
            <Table
              label="Recent transactions"
              cols={[["Payment"], ["Package"], ["Amount", true], ["Status"]]}
              rows={payments.data.map((p) => ({
                key: p.id,
                cells: [
                  <span key="ref">
                    {p.reference}
                    <small className="sub block">
                      {formatDateTime(p.created_at)} · {p.provider_mode}
                    </small>
                  </span>,
                  p.package_name_snapshot,
                  formatTzs(p.amount_tzs),
                  <Pill
                    key="status"
                    kind={p.status === "succeeded" ? "ok" : p.status === "failed" ? "bad" : "wait"}
                  >
                    {p.status}
                  </Pill>,
                ],
              }))}
            />
          ) : (
            <p>No online payments yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
