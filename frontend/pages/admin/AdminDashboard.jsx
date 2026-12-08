// pages/admin/admindashboard.jsx
import { useEffect, useState } from "react";
import { getAdminStats } from "../../services/adminClient.js";

const fmt = (n) =>
  Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNumber = (n) => Number(n || 0).toLocaleString();
const REFRESH_MS = 15000;

function Kpi({ label, value, sub, tone }) {
  return (
    <div className={`admin-kpi${tone ? ` tone-${tone}` : ""}`}>
      <span className="admin-kpi-label">{label}</span>
      <span className="admin-kpi-value">{value}</span>
      {sub && <span className="admin-kpi-sub">{sub}</span>}
    </div>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    function load() {
      getAdminStats()
        .then((data) => active && setStats(data))
        .catch((err) => active && setError(err.message || "Failed to load stats."))
        .finally(() => active && setLoading(false));
    }

    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  if (loading) return <div className="admin-loading">Loading dashboard…</div>;
  if (error) return <div className="admin-error">{error}</div>;

  const staked = Number(stats.total_staked || 0);
  const revenue = Number(stats.platform_revenue || 0);
  const holdPct = staked > 0 ? (revenue / staked) * 100 : 0;
  const verifiedPct =
    Number(stats.total_users || 0) > 0
      ? (Number(stats.verified_users || 0) / Number(stats.total_users)) * 100
      : 0;

  // [label, today, all-time, tone]
  const moneyRows = [
    ["Staked", stats.staked_today, stats.total_staked],
    ["Paid out", stats.payout_today, stats.total_payout],
    ["Platform revenue", stats.revenue_today, stats.platform_revenue, "revenue"],
    ["Deposits", null, stats.total_deposits],
    ["Withdrawals", null, stats.total_withdrawals],
  ];

  const toneClass = (tone, v) =>
    tone === "revenue" ? (Number(v) >= 0 ? "positive" : "negative") : "";

  return (
    <>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Dashboard</h1>
          <p className="admin-page-subtitle">Platform overview · amounts in KES · refreshes every {REFRESH_MS / 1000}s</p>
        </div>
        <span className="admin-badge admin-badge-accent">
          <span className="admin-live-dot" /> Live
        </span>
      </div>

      {/* One strip instead of a grid of cards */}
      <div className="admin-kpis">
        <Kpi label="Revenue (all-time)" value={fmt(stats.platform_revenue)} tone="positive" sub="staked − paid out" />
        <Kpi label="Revenue today" value={fmt(stats.revenue_today)} tone="positive" />
        <Kpi label="Wallet liability" value={fmt(stats.total_wallet_liability)} sub="owed if all withdrew" />
        <Kpi label="Bets today" value={fmtNumber(stats.bets_today)} tone="warning" />
        <Kpi label="Active players" value={fmtNumber(stats.active_users_today)} tone="accent" sub="today" />
      </div>

      <div className="admin-grid-2 even">
        {/* Money flow: today vs all-time in a single table */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Money flow</span>
            <span className="admin-panel-meta">KES</span>
          </div>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th className="num">Today</th>
                <th className="num">All-time</th>
              </tr>
            </thead>
            <tbody>
              {moneyRows.map(([label, today, all, tone]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className={`num ${today == null ? "muted" : toneClass(tone, today)}`}>
                    {today == null ? "—" : fmt(today)}
                  </td>
                  <td className={`num ${toneClass(tone, all)}`}>{fmt(all)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Players & risk */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Players &amp; exposure</span>
          </div>
          <table className="admin-kv">
            <tbody>
              <tr>
                <td>Total users</td>
                <td>{fmtNumber(stats.total_users)}</td>
              </tr>
              <tr>
                <td>Verified users</td>
                <td>
                  {fmtNumber(stats.verified_users)}{" "}
                  <span className="admin-panel-meta">({verifiedPct.toFixed(0)}%)</span>
                </td>
              </tr>
              <tr>
                <td>Active players today</td>
                <td>{fmtNumber(stats.active_users_today)}</td>
              </tr>
              <tr>
                <td>Bets today</td>
                <td>{fmtNumber(stats.bets_today)}</td>
              </tr>
              <tr>
                <td>Wallet liability</td>
                <td>{fmt(stats.total_wallet_liability)}</td>
              </tr>
              <tr>
                <td>Effective house hold</td>
                <td>{holdPct.toFixed(2)}%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p className="admin-note">
        <strong>Platform revenue</strong> is what the house has actually earned (staked − paid out).{" "}
        <strong>Wallet liability</strong> is what you'd owe if every player withdrew right now.{" "}
        For bet-by-bet activity as it happens, see Live Round.
      </p>
    </>
  );
}