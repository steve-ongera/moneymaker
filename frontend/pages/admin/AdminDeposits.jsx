// pages/admin/AdminDeposits.jsx
import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminDeposits, actionAdminDeposit } from "../../services/adminClient.js";
import { usePolling, useDebounced } from "../../hooks/adminHooks.js";
import { ActionModal, Kpi, KpiStrip, MiniTable, Pagination, Tabs, UserLink } from "../../components/admin/AdminUi.jsx";
import { fmt, fmt0, fmtDateTime, timeAgo } from "../../utils/adminFormat.js";

const POLL_MS = 8000;

const TABS = [
  { value: "PENDING", label: "Pending" },
  { value: "FAILED", label: "Failed" },
  { value: "COMPLETED", label: "Completed" },
  { value: "", label: "All" },
];

const STATUS_BADGE = {
  PENDING: "admin-badge-warning",
  COMPLETED: "admin-badge-positive",
  FAILED: "admin-badge-negative",
};

export default function AdminDeposits() {
  const [status, setStatus] = useState("PENDING");
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [credit, setCredit] = useState(null); // row being credited manually
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const d = await getAdminDeposits({ status, search, page });
      if (id !== seq.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (id === seq.current) setError(e?.message || "Failed to load deposits.");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [status, search, page]);

  usePolling(load, POLL_MS);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const requery = async (row) => {
    setBusyId(row.id);
    try {
      const res = await actionAdminDeposit(row.id, { action: "requery" });
      setNotice(`${row.username} · KES ${fmt(row.amount)} — ${res.message}`);
      load();
    } catch (e) {
      setError(e?.message || "Re-query failed.");
    } finally {
      setBusyId(null);
    }
  };

  const doCredit = async (values) => {
    const res = await actionAdminDeposit(credit.id, { action: "credit", note: values.note, receipt: values.receipt });
    setNotice(`${credit.username} · KES ${fmt(credit.amount)} — ${res.message}`);
    load();
  };

  const s = data?.summary;
  const rows = data?.results ?? [];

  const cols = [
    { h: "Time", r: (d) => <span title={fmtDateTime(d.created_at)}>{timeAgo(d.created_at)} ago</span> },
    { h: "Player", r: (d) => <UserLink id={d.user_id} name={d.username} /> },
    { h: "Phone", r: (d) => d.phone || <span className="muted">—</span> },
    { h: "Amount", num: true, r: (d) => <strong>{fmt(d.amount)}</strong> },
    {
      h: "Status",
      r: (d) => (
        <span style={{ display: "inline-flex", gap: 4 }}>
          <span className={`admin-badge ${STATUS_BADGE[d.status] || ""}`}>{d.status.toLowerCase()}</span>
          {d.stuck && (
            <span className="admin-badge admin-badge-negative">
              <i className="bi bi-hourglass-split" /> stuck
            </span>
          )}
        </span>
      ),
    },
    { h: "M-Pesa receipt", r: (d) => (d.mpesa_receipt ? <span className="admin-mono">{d.mpesa_receipt}</span> : <span className="muted">—</span>) },
    {
      h: "Result",
      r: (d) => (
        <span className="admin-cell-trunc" title={d.result_desc}>
          {d.result_desc || <span className="muted">—</span>}
        </span>
      ),
    },
    { h: "Reference", r: (d) => <span className="admin-mono">{d.reference}</span> },
    {
      h: "Actions",
      r: (d) => (
        <span style={{ display: "inline-flex", gap: 4 }}>
          {d.status === "PENDING" && (
            <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" disabled={busyId === d.id} onClick={() => requery(d)}>
              <i className="bi bi-arrow-repeat" /> {busyId === d.id ? "Checking…" : "Re-query"}
            </button>
          )}
          {d.status !== "COMPLETED" && (
            <button type="button" className="admin-btn admin-btn-sm admin-btn-warning" onClick={() => setCredit(d)}>
              Credit
            </button>
          )}
        </span>
      ),
    },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Deposits</h1>
          <p className="admin-page-subtitle">M-Pesa STK pushes — find stuck payments and fix them · KES</p>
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
        <Kpi label="Pending" value={fmt0(s?.pending_count)} tone="warning" />
        <Kpi label="Stuck" value={fmt0(s?.stuck_count)} tone={s?.stuck_count ? "negative" : undefined} sub="pending > 3 min" />
        <Kpi label="Completed today" value={`KES ${fmt0(s?.completed_today_amount)}`} tone="positive" sub={`${fmt0(s?.completed_today_count)} deposits`} />
        <Kpi label="Failed today" value={fmt0(s?.failed_today_count)} />
        <Kpi label="Success rate" value={s?.success_rate_today != null ? `${Number(s.success_rate_today).toFixed(0)}%` : "—"} sub="today" />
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
            placeholder="Search player, phone, reference or receipt…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <div className="admin-toolbar-count">{data ? `${data.count.toLocaleString()} deposits` : ""}</div>
        </div>

        {loading ? (
          <div className="admin-empty">Loading…</div>
        ) : (
          <MiniTable
            cols={cols}
            rows={rows}
            rowKey={(d) => d.id}
            rowClass={(d) => (d.stuck ? "row-danger" : "")}
            empty="No deposits found"
          />
        )}
        {data && <Pagination page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <p className="admin-note">
        <strong>Re-query</strong> asks Safaricom for the real result of a pending STK push and credits the wallet if it
        succeeded. <strong>Credit</strong> adds the money manually — only use it after you have confirmed the payment in
        your M-Pesa statement. Every credit is recorded in the audit log with your note.
      </p>

      <ActionModal
        open={!!credit}
        title="Credit deposit manually"
        description={credit ? `KES ${fmt(credit.amount)} will be added to ${credit.username}'s wallet. A completed deposit cannot be credited twice.` : ""}
        confirmLabel="Credit wallet"
        danger
        fields={[
          { name: "note", label: "Why are you crediting this?", required: true, multiline: true, placeholder: "e.g. Confirmed in statement, callback never arrived" },
          { name: "receipt", label: "M-Pesa receipt (optional)", placeholder: "e.g. SGH7XXXXXX" },
        ]}
        onConfirm={doCredit}
        onClose={() => setCredit(null)}
      />
    </div>
  );
}
