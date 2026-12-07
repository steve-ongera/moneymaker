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

const CREDIT_TYPES = ["credit", "deposit", "win"];
const DEBIT_TYPES = ["debit", "withdrawal", "bet"];

const typeOf = (t) => String(t?.type || "").toLowerCase();

/* ---------------- Inline styles ---------------- */

const s = {
  page: {
    maxWidth: 900,
    margin: "0 auto",
    padding: "8px 0 32px",
  },
  title: {
    margin: "0 0 16px",
    fontSize: "1.6rem",
    fontWeight: 700,
    color: "var(--text-primary)",
  },

  // summary
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
    gap: 12,
    marginBottom: 16,
  },
  stat: {
    background: "var(--bg-panel)",
    border: "1px solid var(--border-subtle)",
    borderRadius: 12,
    padding: "14px 16px",
  },
  statLabel: {
    display: "block",
    marginBottom: 4,
    fontSize: "0.8rem",
    color: "var(--text-dim)",
  },
  statValue: (color) => ({
    fontSize: "1.35rem",
    fontWeight: 700,
    color: color || "var(--text-primary)",
    fontVariantNumeric: "tabular-nums",
  }),

  // tabs
  tabList: {
    display: "flex",
    gap: 4,
    borderBottom: "1px solid var(--border-subtle)",
    marginBottom: 16,
    overflowX: "auto",
  },
  tab: (active) => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "12px 16px",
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

  // Summary and tab counts use ALL transactions; the list shows the selected tab
  const { totalCredits, totalDebits, counts } = useMemo(() => {
    const sum = (types) =>
      list
        .filter((t) => types.includes(typeOf(t)))
        .reduce((acc, t) => acc + Number(t.amount || 0), 0);

    const byType = (id) => list.filter((t) => typeOf(t) === id).length;

    return {
      totalCredits: sum(CREDIT_TYPES),
      totalDebits: sum(DEBIT_TYPES),
      counts: {
        all: list.length,
        deposit: byType("deposit"),
        withdrawal: byType("withdrawal"),
        bet: byType("bet"),
        win: byType("win"),
      },
    };
  }, [list]);

  const netBalance = totalCredits - totalDebits;

  const visible = useMemo(
    () => (filter === "all" ? list : list.filter((t) => typeOf(t) === filter)),
    [list, filter]
  );

  return (
    <div style={s.page}>
      <h1 style={s.title}>Transactions</h1>

      {/* Summary */}
      {!loading && list.length > 0 && (
        <div style={s.stats}>
          <div style={s.stat}>
            <span style={s.statLabel}>Transactions</span>
            <span style={s.statValue()}>{list.length}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Total credits</span>
            <span style={s.statValue("var(--green)")}>+{totalCredits.toFixed(2)}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Total debits</span>
            <span style={s.statValue("var(--red)")}>-{totalDebits.toFixed(2)}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Net</span>
            <span style={s.statValue(netBalance >= 0 ? "var(--green)" : "var(--red)")}>
              {netBalance >= 0 ? "+" : ""}
              {netBalance.toFixed(2)}
            </span>
          </div>
        </div>
      )}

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