// pages/admin/AdminBets.jsx
import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getAdminBets } from "../../services/adminClient.js";
import { usePolling, useDebounced } from "../../hooks/adminHooks.js";
import { Kpi, KpiStrip, MiniTable, Pagination, Tabs, UserLink } from "../../components/admin/AdminUi.jsx";
import { fmt, fmt0, fmtDateTime, num, signClass, signed2, timeAgo } from "../../utils/adminFormat.js";

const POLL_MS = 6000;

const TABS = [
  { value: "", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "CASHED_OUT", label: "Cashed out" },
  { value: "LOST", label: "Lost" },
  { value: "REFUNDED", label: "Refunded" },
];

const BET_BADGE = { ACTIVE: "admin-badge-warning", CASHED_OUT: "admin-badge-positive", LOST: "admin-badge-negative" };
const BET_LABEL = { ACTIVE: "active", CASHED_OUT: "cashed out", LOST: "lost", REFUNDED: "refunded" };

export default function AdminBets() {
  const [params, setParams] = useSearchParams();
  const userId = params.get("user") || "";
  const roundId = params.get("round") || "";

  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [minAmount, setMinAmount] = useState("");
  const minDebounced = useDebounced(minAmount);
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await getAdminBets({
        status,
        search,
        user_id: userId,
        round: roundId,
        min_amount: minDebounced,
        page,
      });
      if (n !== seq.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load bets.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [status, search, userId, roundId, minDebounced, page]);

  usePolling(load, POLL_MS);

  const clearParam = (key) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  };

  const s = data?.summary;
  const rows = data?.results ?? [];

  const cols = [
    { h: "Placed", r: (b) => <span title={fmtDateTime(b.placed_at)}>{timeAgo(b.placed_at)} ago</span> },
    { h: "Player", r: (b) => <UserLink id={b.user_id} name={b.username} /> },
    {
      h: "Round",
      r: (b) => (
        <button
          type="button"
          className="admin-linkbtn"
          title="Show only this round"
          onClick={() => {
            const next = new URLSearchParams(params);
            next.set("round", b.round_id);
            setParams(next, { replace: true });
            setPage(1);
          }}
        >
          #{b.round_id}
        </button>
      ),
    },
    { h: "Crash odds", num: true, r: (b) => (b.crash_multiplier ? <strong>{b.crash_multiplier}x</strong> : <span className="muted">live</span>) },
    { h: "Stake", num: true, r: (b) => fmt(b.amount) },
    { h: "Auto cashout", num: true, r: (b) => (b.auto_cashout_multiplier ? `${b.auto_cashout_multiplier}x` : <span className="muted">—</span>) },
    { h: "Cashed at", num: true, r: (b) => (b.cashout_multiplier ? <span className="positive">{b.cashout_multiplier}x</span> : <span className="muted">—</span>) },
    { h: "Payout", num: true, r: (b) => (b.payout ? fmt(b.payout) : <span className="muted">—</span>) },
    { h: "Player net", num: true, r: (b) => (b.net != null ? <span className={signClass(b.net)}>{signed2(b.net)}</span> : <span className="muted">—</span>) },
    { h: "Status", r: (b) => <span className={`admin-badge ${BET_BADGE[b.status] || ""}`}>{BET_LABEL[b.status] || b.status}</span> },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">All bets</h1>
          <p className="admin-page-subtitle">Every bet on the platform — search by player, phone or round · KES</p>
        </div>
        <span className="admin-badge admin-badge-accent">
          <span className="admin-live-dot" /> Live
        </span>
      </div>

      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}

      <KpiStrip>
        <Kpi label="Bets (filtered)" value={fmt0(s?.bets)} />
        <Kpi label="Players staked" value={fmt0(s?.staked)} tone="accent" />
        <Kpi label="Players got" value={fmt0(s?.paid)} tone="warning" />
        <Kpi
          label="Company result"
          value={s ? signed2(s.company_result) : "—"}
          tone={s ? (num(s.company_result) >= 0 ? "positive" : "negative") : undefined}
          sub="staked − paid"
        />
      </KpiStrip>

      <div className="admin-table-container">
        <Tabs
          tabs={TABS}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
        <div className="admin-toolbar">
          <input
            type="search"
            placeholder="Search player, phone or round…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <input
            type="number"
            min="0"
            placeholder="Min stake"
            value={minAmount}
            style={{ width: 110, minWidth: 0 }}
            onChange={(e) => {
              setMinAmount(e.target.value);
              setPage(1);
            }}
          />
          {userId && (
            <button type="button" className="admin-chip active" onClick={() => clearParam("user")}>
              Player #{userId} <i className="bi bi-x" />
            </button>
          )}
          {roundId && (
            <button type="button" className="admin-chip active" onClick={() => clearParam("round")}>
              Round #{roundId} <i className="bi bi-x" />
            </button>
          )}
          <div className="admin-toolbar-count">{data ? `${data.count.toLocaleString()} bets` : ""}</div>
        </div>

        {loading ? (
          <div className="admin-empty">Loading…</div>
        ) : (
          <MiniTable
            cols={cols}
            rows={rows}
            rowKey={(b) => b.id}
            rowClass={(b) => (b.status === "ACTIVE" ? "row-active" : "")}
            empty="No bets match these filters"
          />
        )}
        {data && <Pagination page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>
    </div>
  );
}
