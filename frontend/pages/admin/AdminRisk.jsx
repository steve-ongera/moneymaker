// pages/admin/AdminRisk.jsx
import { useCallback, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getAdminRisk } from "../../services/adminClient.js";
import { usePolling } from "../../hooks/adminHooks.js";
import { Kpi, KpiStrip, MiniTable, UserLink } from "../../components/admin/AdminUi.jsx";
import { fmt, fmt0, minutesToText, signClass, signed2 } from "../../utils/adminFormat.js";

const POLL_MS = 10000;

function Panel({ title, meta, children }) {
  return (
    <div className="admin-panel">
      <div className="admin-panel-header">
        <span className="admin-panel-title">{title}</span>
        {meta && <span className="admin-panel-meta">{meta}</span>}
      </div>
      {children}
    </div>
  );
}

export default function AdminRisk() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await getAdminRisk();
      if (n !== seq.current) return;
      setData(d);
      setError("");
      setUpdatedAt(new Date());
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load risk data.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  usePolling(load, POLL_MS);

  if (loading) return <div className="admin-loading">Loading risk checks…</div>;
  if (!data) return <div className="admin-error">{error || "No data."}</div>;

  const c = data.counts;
  const th = data.thresholds;

  const reviewCols = [
    { h: "Player", r: (w) => <UserLink id={w.user_id} name={w.username} /> },
    { h: "Amount", num: true, r: (w) => <strong>{fmt(w.amount)}</strong> },
    { h: "Waiting", num: true, r: (w) => minutesToText(w.waiting_minutes) },
    {
      h: "Why flagged",
      r: (w) => (
        <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
          {w.flags.map((f) => (
            <span key={f.code} className="admin-badge admin-badge-warning">{f.label}</span>
          ))}
        </span>
      ),
    },
  ];

  const winnerCols = [
    { h: "Player", r: (r) => <UserLink id={r.user_id} name={r.username} /> },
    { h: "Bets", num: true, r: (r) => fmt0(r.bets) },
    { h: "Staked", num: true, r: (r) => fmt0(r.staked) },
    { h: "Paid", num: true, r: (r) => fmt0(r.paid) },
    { h: "Player won", num: true, r: (r) => <span className="positive">{signed2(r.net)}</span> },
  ];

  const rateCols = [
    { h: "Player", r: (r) => <UserLink id={r.user_id} name={r.username} /> },
    { h: "Bets · 7d", num: true, r: (r) => fmt0(r.bets) },
    { h: "Win rate", num: true, r: (r) => <strong>{Number(r.win_rate).toFixed(0)}%</strong> },
    { h: "Player net", num: true, r: (r) => <span className={signClass(r.net)}>{signed2(r.net)}</span> },
  ];

  const ipCols = [
    {
      h: "IP address",
      r: (r) => (
        <Link className="admin-link admin-mono" to={`/admin/audit?scope=all&ip=${encodeURIComponent(r.ip)}`}>
          {r.ip}
        </Link>
      ),
    },
    { h: "Accounts", num: true, r: (r) => <strong>{r.accounts}</strong> },
    { h: "Players", r: (r) => <span className="admin-cell-trunc" title={r.usernames.join(", ")}>{r.usernames.join(", ")}{r.accounts > r.usernames.length ? " …" : ""}</span> },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Risk</h1>
          <p className="admin-page-subtitle">Things worth a human look before money leaves — recalculated live</p>
        </div>
        <div className="admin-header-actions">
          {updatedAt && <span className="admin-panel-meta">Updated {updatedAt.toLocaleTimeString()}</span>}
          <span className="admin-badge admin-badge-accent">
            <span className="admin-live-dot" /> Live
          </span>
        </div>
      </div>

      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          Couldn't refresh: {error} — showing the last good data.
        </div>
      )}

      <KpiStrip>
        <Kpi label="Withdrawals to review" value={c.review} tone={c.review ? "warning" : "positive"} sub="pending + flagged" />
        <Kpi label="Big winners · 24h" value={c.winners} tone={c.winners ? "warning" : undefined} sub={`net ≥ ${fmt0(th.big_win_min)}`} />
        <Kpi label="High win rate · 7d" value={c.rates} tone={c.rates ? "warning" : undefined} sub={`≥ ${fmt0(th.rate_threshold)}% over ${th.rate_min_bets}+ bets`} />
        <Kpi label="Shared IPs · 7d" value={c.shared_ips} tone={c.shared_ips ? "warning" : undefined} sub={`${th.shared_ip_min}+ accounts on one IP`} />
      </KpiStrip>

      <div className="admin-grid-2 even">
        <Panel title="Withdrawals to review" meta={<Link className="admin-link" to="/admin/withdrawals">Open queue →</Link>}>
          <MiniTable cols={reviewCols} rows={data.withdrawals_review} rowKey={(w) => w.id} empty="No flagged pending withdrawals" />
        </Panel>
        <Panel title="Big winners (last 24h)" meta="settled bets only">
          <MiniTable cols={winnerCols} rows={data.big_winners} rowKey={(r) => r.user_id} empty="Nobody is up by that much" />
        </Panel>
      </div>

      <div className="admin-grid-2 even">
        <Panel title="Unusually high win rate" meta="auto cash-out farming / pattern play">
          <MiniTable cols={rateCols} rows={data.high_win_rate} rowKey={(r) => r.user_id} empty="No one stands out" />
        </Panel>
        <Panel title="Several accounts on one IP" meta="possible bonus / multi-account abuse">
          <MiniTable cols={ipCols} rows={data.shared_ips} rowKey={(r) => r.ip} empty="No shared addresses" />
        </Panel>
      </div>

      <p className="admin-note">
        <strong>Flags on withdrawals:</strong> large (≥ KES {fmt0(th.large_withdrawal)}), account younger than{" "}
        {th.new_account_hours}h, played less than 1× their last-7-day deposits, or already close to the daily limit.
        A flag is a reason to look, not proof of abuse. Shared-IP results can be false positives when players share a
        mobile network or your server sits behind a proxy — check the real client IP is being recorded. For the
        company-level cash position see <Link className="admin-link" to="/admin/reports">Reports</Link>.
      </p>
    </div>
  );
}
