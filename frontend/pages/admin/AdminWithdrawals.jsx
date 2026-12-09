// pages/admin/AdminWithdrawals.jsx
import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminWithdrawals, actionAdminWithdrawal } from "../../services/adminClient.js";
import { usePolling, useDebounced } from "../../hooks/adminHooks.js";
import { ActionModal, Kpi, KpiStrip, MiniTable, Pagination, Tabs, UserLink } from "../../components/admin/AdminUi.jsx";
import { fmt, fmt0, fmtDateTime, timeAgo } from "../../utils/adminFormat.js";

const POLL_MS = 8000;

const TABS = [
  { value: "PENDING", label: "Pending" },
  { value: "COMPLETED", label: "Paid" },
  { value: "REJECTED", label: "Rejected" },
  { value: "FAILED", label: "Failed" },
  { value: "", label: "All" },
];

const STATUS_BADGE = {
  PENDING: "admin-badge-warning",
  COMPLETED: "admin-badge-positive",
  REJECTED: "admin-badge-negative",
  FAILED: "admin-badge-negative",
};
const STATUS_LABEL = { PENDING: "Pending", COMPLETED: "Paid", REJECTED: "Rejected", FAILED: "Failed" };

export default function AdminWithdrawals() {
  const [status, setStatus] = useState("PENDING");
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // { type: "complete" | "reject", row }
  const [notice, setNotice] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const d = await getAdminWithdrawals({ status, search, page });
      if (id !== seq.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (id === seq.current) setError(e?.message || "Failed to load withdrawals.");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [status, search, page]);

  usePolling(load, POLL_MS);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const run = async (type, row, values) => {
    const res = await actionAdminWithdrawal(row.id, { action: type, ...values });
    setNotice(`${row.username} · KES ${fmt(row.amount)} — ${res.message}`);
    load();
  };

  const s = data?.summary;
  const rows = data?.results ?? [];

  const cols = [
    { h: "Requested", r: (w) => <span title={fmtDateTime(w.created_at)}>{timeAgo(w.created_at)} ago</span> },
    { h: "Player", r: (w) => <UserLink id={w.user_id} name={w.username} /> },
    { h: "Phone", r: (w) => w.phone || <span className="muted">—</span> },
    { h: "Amount", num: true, r: (w) => <strong>{fmt(w.amount)}</strong> },
    { h: "Wallet now", num: true, r: (w) => (w.wallet_balance != null ? fmt(w.wallet_balance) : "—") },
    {
      h: "Review flags",
      r: (w) =>
        w.flags?.length ? (
          <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
            {w.flags.map((f) => (
              <span key={f.code} className="admin-badge admin-badge-warning">
                <i className="bi bi-flag" /> {f.label}
              </span>
            ))}
          </span>
        ) : (
          <span className="muted">—</span>
        ),
    },
    { h: "Reference", r: (w) => <span className="admin-mono">{w.reference}</span> },
    { h: "Status", r: (w) => <span className={`admin-badge ${STATUS_BADGE[w.status] || ""}`}>{STATUS_LABEL[w.status] || w.status}</span> },
    {
      h: "Actions",
      r: (w) =>
        w.status === "PENDING" ? (
          <span style={{ display: "inline-flex", gap: 4 }}>
            <button type="button" className="admin-btn admin-btn-sm admin-btn-positive" onClick={() => setModal({ type: "complete", row: w })}>
              <i className="bi bi-check2" /> Mark paid
            </button>
            <button type="button" className="admin-btn admin-btn-sm admin-btn-danger" onClick={() => setModal({ type: "reject", row: w })}>
              Reject
            </button>
          </span>
        ) : (
          <span className="muted">{fmtDateTime(w.updated_at)}</span>
        ),
    },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Withdrawals</h1>
          <p className="admin-page-subtitle">Approve, pay or reject player withdrawal requests · KES</p>
        </div>
        <span className="admin-badge admin-badge-accent">
          <span className="admin-live-dot" /> Live
        </span>
      </div>

      {notice && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-positive)" }}>
          <i className="bi bi-check-circle" style={{ marginRight: 6 }} />
          {notice}
        </div>
      )}
      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}

      <KpiStrip>
        <Kpi label="Pending" value={fmt0(s?.pending_count)} tone="warning" sub={s ? `KES ${fmt0(s.pending_amount)}` : ""} />
        <Kpi label="Oldest waiting" value={s?.oldest_pending_at ? timeAgo(s.oldest_pending_at) : "—"} />
        <Kpi label="Paid · 24h" value={`KES ${fmt0(s?.paid_24h_amount)}`} tone="positive" sub={`${fmt0(s?.paid_24h_count)} payouts`} />
        <Kpi label="Rejected · 24h" value={fmt0(s?.rejected_24h_count)} tone={s?.rejected_24h_count ? "negative" : undefined} />
      </KpiStrip>

      <div className="admin-table-container">
        <Tabs
          tabs={TABS.map((t) => (t.value === "PENDING" ? { ...t, count: s?.pending_count } : t))}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
        <div className="admin-toolbar">
          <input
            type="search"
            placeholder="Search player, phone or reference…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <div className="admin-toolbar-count">{data ? `${data.count.toLocaleString()} withdrawals` : ""}</div>
        </div>

        {loading ? (
          <div className="admin-empty">Loading…</div>
        ) : (
          <MiniTable
            cols={cols}
            rows={rows}
            rowKey={(w) => w.id}
            rowClass={(w) => (w.flags?.length ? "row-warn" : "")}
            empty={status === "PENDING" ? "No pending withdrawals — all caught up" : "No withdrawals found"}
          />
        )}
        {data && <Pagination page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <p className="admin-note">
        <strong>Mark paid</strong> means you have already sent the money (M-Pesa B2C or paybill). The money was taken off
        the player's wallet when they requested it. <strong>Reject</strong> refunds the full amount to their wallet and
        records your reason in the audit log.
      </p>

      <ActionModal
        open={modal?.type === "complete"}
        title="Mark withdrawal as paid"
        description={modal ? `KES ${fmt(modal.row.amount)} to ${modal.row.username} (${modal.row.phone || "no phone"}). Only confirm after the money has actually been sent.` : ""}
        confirmLabel="Mark as paid"
        fields={[{ name: "receipt", label: "M-Pesa receipt (optional)", placeholder: "e.g. SGH7XXXXXX" }]}
        onConfirm={(v) => run("complete", modal.row, { receipt: v.receipt })}
        onClose={() => setModal(null)}
      />
      <ActionModal
        open={modal?.type === "reject"}
        title="Reject and refund"
        description={modal ? `KES ${fmt(modal.row.amount)} will be returned to ${modal.row.username}'s wallet.` : ""}
        confirmLabel="Reject & refund"
        danger
        fields={[{ name: "note", label: "Reason", required: true, multiline: true, placeholder: "Shown in the audit log" }]}
        onConfirm={(v) => run("reject", modal.row, { note: v.note })}
        onClose={() => setModal(null)}
      />
    </div>
  );
}
