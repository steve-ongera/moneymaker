//pages/Transactions.jsx
import { useEffect, useMemo, useState } from "react";
import { useWallet } from "../hooks/useWallet.js";
import TransactionList from "../components/TransactionList.jsx";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "deposit", label: "Deposits" },
  { id: "withdrawal", label: "Withdrawals" },
  { id: "bet", label: "Bets" },
  { id: "win", label: "Wins" },
];

const typeOf = (t) => String(t?.type || "").toLowerCase();

/* ---------------- Inline styles ---------------- */

const s = {
  page: {
    maxWidth: 900,
    margin: "0 auto",
    padding: "0 0 8px",
  },
  title: {
    margin: "0 0 8px",
    fontSize: "1.6rem",
    fontWeight: 700,
    color: "var(--text-primary)",
  },

  // tabs
  tabList: {
    display: "flex",
    gap: 4,
    borderBottom: "1px solid var(--border-subtle)",
    marginBottom: 4,
    overflowX: "auto",
  },
  tab: (active) => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px 4px",
    background: active ? "rgba(255, 255, 255, 0.04)" : "transparent",
    border: "none",
    borderBottom: `3px solid ${active ? "var(--brand-2)" : "transparent"}`,
    marginBottom: -1,
    color: active ? "var(--text-primary)" : "var(--text-dim)",
    fontSize: "0.9rem",
    fontWeight: active ? 700 : 500,
    whiteSpace: "nowrap",
    cursor: "pointer",
  }),
  count: (active) => ({
    minWidth: 22,
    padding: "1px 7px",
    borderRadius: 6,
    background: active ? "rgba(234, 93, 11, 0.2)" : "var(--bg-panel-alt)",
    color: active ? "var(--text-primary)" : "var(--text-dim)",
    fontSize: "0.75rem",
    fontWeight: 600,
    textAlign: "center",
  }),
};

export default function Transactions() {
  const { transactions, loading, refreshTransactions } = useWallet();
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    refreshTransactions();
  }, [refreshTransactions]);

  const list = useMemo(() => transactions || [], [transactions]);

  // Tab counts use ALL transactions; the list shows the selected tab
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((f) => [
          f.id,
          f.id === "all" ? list.length : list.filter((t) => typeOf(t) === f.id).length,
        ])
      ),
    [list]
  );

  const visible = useMemo(
    () => (filter === "all" ? list : list.filter((t) => typeOf(t) === filter)),
    [list, filter]
  );

  return (
    <div style={s.page}>
      <h1 style={s.title}>Transactions</h1>

      {/* Filter tabs */}
      <div style={s.tabList} role="tablist" aria-label="Filter transactions">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            style={s.tab(filter === f.id)}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
            {!loading && <span style={s.count(filter === f.id)}>{counts[f.id]}</span>}
          </button>
        ))}
      </div>

      {/* List */}
      <TransactionList transactions={visible} loading={loading} />
    </div>
  );
}