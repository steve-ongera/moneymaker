//pages/BettingHistory.jsx
import { useEffect, useMemo, useState } from "react";
import * as api from "../services/api.js";
import BettingHistory from "../components/BettingHistory.jsx";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
  { id: "pending", label: "Pending" },
];

const matchesFilter = (bet, filter) => {
  if (filter === "won") return bet.status === "CASHED_OUT";
  if (filter === "lost") return bet.status === "LOST";
  if (filter === "pending") return bet.status !== "CASHED_OUT" && bet.status !== "LOST";
  return true;
};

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

  // stats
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

  error: {
    margin: "0 0 16px",
    padding: "10px 14px",
    background: "var(--red-tint)",
    color: "var(--red)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: 10,
    fontSize: "0.875rem",
  },
};

export default function BettingHistoryPage() {
  const [bets, setBets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api.getBetHistory();
        if (!cancelled) setBets(data.results || data);
      } catch (err) {
        console.error("Failed to load bet history:", err);
        if (!cancelled) setError("Could not load your betting history. Please try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Stats + tab counts come from ALL bets, the list shows the selected tab
  const { totalWon, totalLost, totalProfit, counts } = useMemo(() => {
    const won = bets.filter((b) => b.status === "CASHED_OUT").length;
    const lost = bets.filter((b) => b.status === "LOST").length;
    const profit = bets.reduce((sum, b) => {
      if (b.status === "CASHED_OUT") return sum + Number(b.payout || 0);
      if (b.status === "LOST") return sum - Number(b.amount || 0);
      return sum;
    }, 0);
    return {
      totalWon: won,
      totalLost: lost,
      totalProfit: profit,
      counts: {
        all: bets.length,
        won,
        lost,
        pending: bets.length - won - lost,
      },
    };
  }, [bets]);

  const visibleBets = useMemo(
    () => bets.filter((b) => matchesFilter(b, filter)),
    [bets, filter]
  );

  const profitColor = totalProfit >= 0 ? "var(--green)" : "var(--red)";

  return (
    <div style={s.page}>
      <h1 style={s.title}>Betting History</h1>

      {error && <p style={s.error} role="alert">{error}</p>}

      {/* Summary */}
      {!loading && bets.length > 0 && (
        <div style={s.stats}>
          <div style={s.stat}>
            <span style={s.statLabel}>Total bets</span>
            <span style={s.statValue()}>{bets.length}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Won</span>
            <span style={s.statValue("var(--green)")}>{totalWon}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Lost</span>
            <span style={s.statValue("var(--red)")}>{totalLost}</span>
          </div>
          <div style={s.stat}>
            <span style={s.statLabel}>Profit / loss</span>
            <span style={s.statValue(profitColor)}>
              {totalProfit >= 0 ? "+" : ""}
              {totalProfit.toFixed(2)} KSh
            </span>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div style={s.tabList} role="tablist" aria-label="Filter bets">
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
      <BettingHistory bets={visibleBets} loading={loading} />
    </div>
  );
}