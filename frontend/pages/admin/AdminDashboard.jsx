// pages/admin/admindashboard.jsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminTokenStore, getAdminStats } from "../../services/adminClient.js";

const fmt = (n) =>
  Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNumber = (n) => Number(n || 0).toLocaleString();
const compact = (v) => {
  const n = Number(v || 0);
  return Math.abs(n) >= 1e6
    ? `${(n / 1e6).toFixed(1)}M`
    : Math.abs(n) >= 1e3
    ? `${(n / 1e3).toFixed(1)}k`
    : String(Math.round(n));
};
const REFRESH_MS = 15000;

const QUICK_ACTIONS = [
  { to: "/admin/live", label: "Live Round", icon: "bi-broadcast" },
  { to: "/admin/withdrawals", label: "Withdrawals", icon: "bi-box-arrow-up-right" },
  { to: "/admin/deposits", label: "Deposits", icon: "bi-box-arrow-in-down-left" },
  { to: "/admin/users", label: "Users", icon: "bi-people" },
  { to: "/admin/reports", label: "Reports", icon: "bi-bar-chart-line" },
  { to: "/admin/risk", label: "Risk", icon: "bi-shield-exclamation" },
];

function StatCard({ label, value, sub, icon, tone = "accent" }) {
  return (
    <div className={`admin-dash-card tone-${tone}`}>
      <span className="admin-dash-icon">
        <i className={`bi ${icon}`} />
      </span>
      <div className="admin-dash-body">
        <span className="admin-dash-value">{value}</span>
        <span className="admin-dash-label">{label}</span>
        {sub && <span className="admin-dash-sub">{sub}</span>}
      </div>
    </div>
  );
}

// Donut: where the money staked went (paid back to players vs kept by the house)
function StakeDonut({ staked, payout, revenue }) {
  const paidPct = staked > 0 ? Math.min(100, (Math.min(payout, staked) / staked) * 100) : 0;
  const housePct = staked > 0 ? Math.min(100 - paidPct, (Math.max(revenue, 0) / staked) * 100) : 0;
  const segments = [
    { label: "Paid to players", pct: paidPct, color: "var(--admin-accent)" },
    { label: "House revenue", pct: housePct, color: "var(--admin-positive)" },
  ];

  let offset = 0;
  return (
    <div className="admin-donut-wrap">
      <div className="admin-donut">
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--admin-divider)" strokeWidth="4.5" />
          {segments.map((s) => {
            if (s.pct <= 0) return null;
            const el = (
              <circle
                key={s.label}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                stroke={s.color}
                strokeWidth="4.5"
                strokeDasharray={`${s.pct} ${100 - s.pct}`}
                strokeDashoffset={-offset}
              />
            );
            offset += s.pct;
            return el;
          })}
        </svg>
        <div className="admin-donut-center">
          <strong>{compact(staked)}</strong>
          <span>Staked</span>
        </div>
      </div>

      <ul className="admin-legend">
        {segments.map((s) => (
          <li key={s.label}>
            <span className="admin-legend-dot" style={{ background: s.color }} />
            <span className="admin-legend-label">{s.label}</span>
            <strong>{s.pct.toFixed(1)}%</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const admin = adminTokenStore.getAdmin();
  const firstName = admin?.username || admin?.email || "Admin";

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
  const payout = Number(stats.total_payout || 0);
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
        <div className="admin-page-heading">
          <span className="admin-page-icon">
            <i className="bi bi-speedometer2" />
          </span>
          <div>
            <h1 className="admin-page-title">Dashboard</h1>
            <p className="admin-page-subtitle">
              Welcome back, {firstName}! Platform overview · amounts in KES · refreshes every {REFRESH_MS / 1000}s
            </p>
          </div>
        </div>
        <span className="admin-badge admin-badge-accent">
          <span className="admin-live-dot" /> Live
        </span>
      </div>

      {/* KPI cards */}
      <div className="admin-dash-cards">
        <StatCard
          label="Revenue (all-time)"
          value={fmt(stats.platform_revenue)}
          sub="staked − paid out"
          icon="bi-graph-up-arrow"
          tone="positive"
        />
        <StatCard label="Revenue today" value={fmt(stats.revenue_today)} icon="bi-cash-coin" tone="info" />
        <StatCard
          label="Wallet liability"
          value={fmt(stats.total_wallet_liability)}
          sub="owed if all withdrew"
          icon="bi-wallet2"
          tone="purple"
        />
        <StatCard label="Bets today" value={fmtNumber(stats.bets_today)} icon="bi-dice-5" tone="warning" />
        <StatCard
          label="Active players"
          value={fmtNumber(stats.active_users_today)}
          sub="today"
          icon="bi-people"
          tone="accent"
        />
      </div>

      <div className="admin-grid-2">
        {/* Money flow: today vs all-time in a single table */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">
              <i className="bi bi-arrow-left-right admin-title-icon" /> Money flow
            </span>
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

        {/* Stake breakdown donut */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">
              <i className="bi bi-pie-chart admin-title-icon" /> Stake breakdown
            </span>
            <span className="admin-panel-meta">all-time</span>
          </div>
          <div className="admin-panel-body">
            <StakeDonut staked={staked} payout={payout} revenue={revenue} />
          </div>
        </div>
      </div>

      <div className="admin-grid-2 even">
        {/* Players & risk */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">
              <i className="bi bi-people admin-title-icon" /> Players &amp; exposure
            </span>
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

        {/* Quick actions */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">
              <i className="bi bi-lightning-charge admin-title-icon" /> Quick actions
            </span>
          </div>
          <div className="admin-quick">
            {QUICK_ACTIONS.map((a) => (
              <Link key={a.to} to={a.to} className="admin-quick-item">
                <i className={`bi ${a.icon}`} />
                <span>{a.label}</span>
              </Link>
            ))}
          </div>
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