//pages/BettingHistory.jsx
import { useEffect, useMemo, useState } from "react";
import * as api from "../services/api.js";
import BettingHistory from "../components/BettingHistory.jsx";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];

const matchesFilter = (bet, filter) => {
  if (filter === "won") return bet.status === "CASHED_OUT";
  if (filter === "lost") return bet.status === "LOST";
  return true;
};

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

  // Tab counts come from ALL bets, the list shows the selected tab
  const counts = useMemo(
    () => ({
      all: bets.length,
      won: bets.filter((b) => matchesFilter(b, "won")).length,
      lost: bets.filter((b) => matchesFilter(b, "lost")).length,
    }),
    [bets]
  );

  const visibleBets = useMemo(
    () => bets.filter((b) => matchesFilter(b, filter)),
    [bets, filter]
  );

  return (
    <div style={s.page}>
      <h1 style={s.title}>Betting History</h1>

      {error && <p style={s.error} role="alert">{error}</p>}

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