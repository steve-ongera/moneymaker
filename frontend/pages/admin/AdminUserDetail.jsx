// pages/admin/AdminUserDetail.jsx
import { useCallback, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAdminUserDetail, actionAdminUser } from "../../services/adminClient.js";
import { usePolling } from "../../hooks/adminHooks.js";
import { ActionModal, Kpi, KpiStrip, MiniTable, Tabs } from "../../components/admin/AdminUi.jsx";
import { fmt, fmt0, fmtDateTime, num, signClass, signed2, timeAgo } from "../../utils/adminFormat.js";

const POLL_MS = 10000;

const TABS = [
  { value: "bets", label: "Bets" },
  { value: "deposits", label: "Deposits" },
  { value: "withdrawals", label: "Withdrawals" },
  { value: "ledger", label: "Wallet ledger" },
  { value: "activity", label: "Activity" },
];

const BET_BADGE = { ACTIVE: "admin-badge-warning", CASHED_OUT: "admin-badge-positive", LOST: "admin-badge-negative" };
const STATUS_BADGE = { PENDING: "admin-badge-warning", COMPLETED: "admin-badge-positive", REJECTED: "admin-badge-negative", FAILED: "admin-badge-negative" };

const metaText = (meta) =>
  Object.entries(meta || {})
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
    .join(" · ");

function Row({ label, children }) {
  return (
    <tr>
      <td>{label}</td>
      <td>{children}</td>
    </tr>
  );
}

export default function AdminUserDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("bets");
  const [modal, setModal] = useState(null); // freeze | unfreeze | verify | unverify
  const [notice, setNotice] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await getAdminUserDetail(id);
      if (n !== seq.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load user.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [id]);

  usePolling(load, POLL_MS);

  if (loading) return <div className="admin-loading">Loading user…</div>;
  if (!data) {
    return (
      <div>
        <div className="admin-error">{error || "User not found."}</div>
        <p style={{ marginTop: 10 }}>
          <Link className="admin-link" to="/admin/users">← Back to users</Link>
        </p>
      </div>
    );
  }

  const { user: u, wallet, totals: t, withdrawal_capacity: cap } = data;

  const runAction = async (action, values) => {
    await actionAdminUser(u.id, { action, reason: values?.reason || "" });
    setNotice(
      { freeze: "Account frozen.", unfreeze: "Account unfrozen.", verify: "Marked verified.", unverify: "Verification removed." }[action]
    );
    setTimeout(() => setNotice(""), 5000);
    load();
  };

  const betCols = [
    { h: "Placed", r: (b) => <span title={fmtDateTime(b.placed_at)}>{timeAgo(b.placed_at)} ago</span> },
    { h: "Round", r: (b) => <Link className="admin-link" to={`/admin/bets?round=${b.round_id}`}>#{b.round_id}</Link> },
    { h: "Crash", num: true, r: (b) => (b.crash_multiplier ? `${b.crash_multiplier}x` : <span className="muted">—</span>) },
    { h: "Stake", num: true, r: (b) => fmt(b.amount) },
    { h: "Auto", num: true, r: (b) => (b.auto_cashout_multiplier ? `${b.auto_cashout_multiplier}x` : <span className="muted">—</span>) },
    { h: "Cashed at", num: true, r: (b) => (b.cashout_multiplier ? `${b.cashout_multiplier}x` : <span className="muted">—</span>) },
    { h: "Payout", num: true, r: (b) => (b.payout ? fmt(b.payout) : <span className="muted">—</span>) },
    { h: "Player net", num: true, r: (b) => (b.net != null ? <span className={signClass(b.net)}>{signed2(b.net)}</span> : <span className="muted">—</span>) },
    { h: "Status", r: (b) => <span className={`admin-badge ${BET_BADGE[b.status] || ""}`}>{b.status.replace("_", " ").toLowerCase()}</span> },
  ];

  const depCols = [
    { h: "Time", r: (d) => fmtDateTime(d.created_at) },
    { h: "Amount", num: true, r: (d) => fmt(d.amount) },
    { h: "Status", r: (d) => <span className={`admin-badge ${STATUS_BADGE[d.status] || ""}`}>{d.status.toLowerCase()}</span> },
    { h: "Receipt", r: (d) => (d.mpesa_receipt ? <span className="admin-mono">{d.mpesa_receipt}</span> : <span className="muted">—</span>) },
    { h: "Result", r: (d) => <span className="admin-cell-trunc" title={d.result_desc}>{d.result_desc || "—"}</span> },
    { h: "Reference", r: (d) => <span className="admin-mono">{d.reference}</span> },
  ];

  const wdCols = [
    { h: "Time", r: (w) => fmtDateTime(w.created_at) },
    { h: "Amount", num: true, r: (w) => fmt(w.amount) },
    { h: "Status", r: (w) => <span className={`admin-badge ${STATUS_BADGE[w.status] || ""}`}>{w.status.toLowerCase()}</span> },
    { h: "Reference", r: (w) => <span className="admin-mono">{w.reference}</span> },
    { h: "Updated", r: (w) => fmtDateTime(w.updated_at) },
  ];

  const txCols = [
    { h: "Time", r: (x) => fmtDateTime(x.created_at) },
    { h: "Type", r: (x) => <span className="admin-badge">{x.tx_type.toLowerCase()}</span> },
    { h: "Amount", num: true, r: (x) => <span className={signClass(x.amount)}>{signed2(x.amount)}</span> },
    { h: "Balance after", num: true, r: (x) => fmt(x.balance_after) },
    { h: "Reference", r: (x) => <span className="admin-mono">{x.reference || "—"}</span> },
  ];

  const logCols = [
    { h: "Time", r: (a) => fmtDateTime(a.created_at) },
    { h: "Action", r: (a) => <span className="admin-mono">{a.action}</span> },
    { h: "Details", r: (a) => <span className="admin-cell-trunc" title={metaText(a.meta)}>{metaText(a.meta) || "—"}</span> },
    { h: "IP", r: (a) => <span className="admin-mono">{a.ip || "—"}</span> },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <div className="admin-panel-meta" style={{ marginBottom: 2 }}>
            <Link className="admin-link" to="/admin/users">Users</Link> / #{u.id}
          </div>
          <h1 className="admin-page-title" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {u.username}
            <span className={`admin-badge ${u.is_active ? "admin-badge-positive" : "admin-badge-negative"}`}>{u.is_active ? "Active" : "Frozen"}</span>
            <span className={`admin-badge ${u.is_verified ? "admin-badge-accent" : ""}`}>{u.is_verified ? "Verified" : "Unverified"}</span>
            {u.is_staff && <span className="admin-badge admin-badge-warning">Staff</span>}
          </h1>
        </div>
        <div className="admin-header-actions">
          <Link className="admin-btn admin-btn-sm admin-btn-secondary" to={`/admin/bets?user=${u.id}`}>All bets</Link>
          <Link className="admin-btn admin-btn-sm admin-btn-secondary" to={`/admin/audit?user=${u.id}&scope=all`}>Audit trail</Link>
          <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" onClick={() => setModal(u.is_verified ? "unverify" : "verify")}>
            {u.is_verified ? "Remove verification" : "Mark verified"}
          </button>
          {!u.is_staff && (
            <button
              type="button"
              className={`admin-btn admin-btn-sm ${u.is_active ? "admin-btn-danger" : "admin-btn-positive"}`}
              onClick={() => setModal(u.is_active ? "freeze" : "unfreeze")}
            >
              <i className={`bi ${u.is_active ? "bi-slash-circle" : "bi-unlock"}`} /> {u.is_active ? "Freeze account" : "Unfreeze"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-positive)" }}>
          <i className="bi bi-check-circle" style={{ marginRight: 6 }} />
          {notice}
        </div>
      )}
      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>{error}</div>
      )}

      <KpiStrip>
        <Kpi label="Wallet" value={fmt(wallet.balance)} tone="accent" sub={wallet.currency} />
        <Kpi label="Deposited" value={fmt0(t.deposits)} />
        <Kpi label="Withdrawn" value={fmt0(t.withdrawals)} sub={num(t.pending_withdrawals) > 0 ? `+${fmt0(t.pending_withdrawals)} pending` : undefined} />
        <Kpi label="Staked" value={fmt0(t.staked)} sub={`${fmt0(t.bets)} bets`} />
        <Kpi
          label="Company made"
          value={signed2(-num(t.player_net))}
          tone={num(t.player_net) <= 0 ? "positive" : "negative"}
          sub="from this player"
        />
        <Kpi label="Win rate" value={t.win_rate != null ? `${num(t.win_rate).toFixed(0)}%` : "—"} />
      </KpiStrip>

      <div className="admin-grid-2 even">
        <div className="admin-panel">
          <div className="admin-panel-header"><span className="admin-panel-title">Profile</span></div>
          <table className="admin-kv">
            <tbody>
              <Row label="Phone">{u.phone_number || "—"}</Row>
              <Row label="Email">{u.email || "—"}</Row>
              <Row label="Joined">{fmtDateTime(u.date_joined)}</Row>
              <Row label="Last login">{u.last_login ? `${timeAgo(u.last_login)} ago` : "never"}</Row>
              <Row label="Last bet">{t.last_bet_at ? `${timeAgo(t.last_bet_at)} ago` : "never"}</Row>
            </tbody>
          </table>
        </div>
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Withdrawal capacity today</span>
            <span className="admin-panel-meta">rolling 24h</span>
          </div>
          <table className="admin-kv">
            <tbody>
              <Row label="Daily limit">{fmt(cap.daily_limit)}</Row>
              <Row label="Already requested (24h)">{fmt(cap.used_24h)}</Row>
              <Row label="Can still withdraw today"><strong>{fmt(cap.remaining_today)}</strong></Row>
              <Row label="Player result overall">
                <span className={signClass(t.player_net)}>{signed2(t.player_net)}</span>
              </Row>
            </tbody>
          </table>
        </div>
      </div>

      <div className="admin-table-container">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "bets" && <MiniTable cols={betCols} rows={data.bets} rowKey={(b) => b.id} empty="No bets yet" />}
        {tab === "deposits" && <MiniTable cols={depCols} rows={data.deposits} rowKey={(d) => d.id} empty="No deposits" />}
        {tab === "withdrawals" && <MiniTable cols={wdCols} rows={data.withdrawals} rowKey={(w) => w.id} empty="No withdrawals" />}
        {tab === "ledger" && <MiniTable cols={txCols} rows={data.transactions} rowKey={(x) => x.id} empty="No wallet movements" />}
        {tab === "activity" && <MiniTable cols={logCols} rows={data.audit} rowKey={(a) => a.id} empty="No recorded activity" />}
      </div>

      <ActionModal
        open={modal === "freeze"}
        title="Freeze account"
        description={`${u.username} won't be able to sign in. Existing sessions stay valid until their token expires. Their wallet is untouched.`}
        confirmLabel="Freeze account"
        danger
        fields={[{ name: "reason", label: "Reason", required: true, multiline: true, placeholder: "Recorded in the audit log" }]}
        onConfirm={(v) => runAction("freeze", v)}
        onClose={() => setModal(null)}
      />
      <ActionModal
        open={modal === "unfreeze"}
        title="Unfreeze account"
        description={`${u.username} will be able to sign in again.`}
        confirmLabel="Unfreeze"
        fields={[{ name: "reason", label: "Note (optional)" }]}
        onConfirm={(v) => runAction("unfreeze", v)}
        onClose={() => setModal(null)}
      />
      <ActionModal
        open={modal === "verify"}
        title="Mark as verified"
        confirmLabel="Mark verified"
        fields={[{ name: "reason", label: "Note (optional)" }]}
        onConfirm={(v) => runAction("verify", v)}
        onClose={() => setModal(null)}
      />
      <ActionModal
        open={modal === "unverify"}
        title="Remove verification"
        confirmLabel="Remove verification"
        fields={[{ name: "reason", label: "Note (optional)" }]}
        onConfirm={(v) => runAction("unverify", v)}
        onClose={() => setModal(null)}
      />
    </div>
  );
}
