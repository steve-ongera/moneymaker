// pages/admin/AdminReports.jsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAdminSocket } from "../../hooks/useAdminSocket.js";
import { getAdminReport } from "../../services/adminClient.js";

const POLL_MS = 5000; // safety-net poll; the socket triggers an instant refresh when a round settles

const num = (v) => Number(v || 0);
const fmt = (n) => num(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n) => num(n).toLocaleString(undefined, { maximumFractionDigits: 0 });
const signed0 = (n) => `${num(n) >= 0 ? "+" : "−"}${fmt0(Math.abs(num(n)))}`;
const signed2 = (n) => `${num(n) >= 0 ? "+" : "−"}${fmt(Math.abs(num(n)))}`;
const compactNum = (v) =>
  v >= 1e6
    ? `${(v / 1e6).toFixed(1)}M`
    : v >= 1e3
    ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`
    : v < 10
    ? String(+v.toFixed(1))
    : String(Math.round(v));
const compactSigned = (v) => `${v < 0 ? "−" : ""}${compactNum(Math.abs(v))}`;
const tone = (v) => (num(v) >= 0 ? "var(--admin-positive)" : "var(--admin-negative)");

const RESULT_BADGE = {
  company: { cls: "admin-badge-positive", label: "Company won" },
  players: { cls: "admin-badge-negative", label: "Players won" },
  even: { cls: "", label: "Break-even" },
  none: { cls: "", label: "No bets" },
};

function StatCard({ label, value, tone: t, icon, footer }) {
  return (
    <div className={`admin-stat-card${t ? ` tone-${t}` : ""}`}>
      <div className="admin-stat-header">
        <span className="admin-stat-label">{label}</span>
        {icon && (
          <span className="admin-stat-icon">
            <i className={`bi ${icon}`} />
          </span>
        )}
      </div>
      <span className="admin-stat-value">{value}</span>
      {footer && <div className="admin-stat-footer">{footer}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------
   Chart 1 — company result per round (bars) + running total (line)
   ------------------------------------------------------------------ */
function NetChart({ rounds }) {
  const [hover, setHover] = useState(null);
  const list = rounds.filter((r) => num(r.staked) > 0 || num(r.payout) > 0);
  const n = list.length;
  const tiny = { fontSize: "0.62rem", color: "var(--admin-muted)" };

  if (n === 0) return <div className="admin-empty">No rounds with bets yet.</div>;

  const W = 800, H = 190, L = 44, R = 44, T = 10, B = 16;
  const plotH = H - T - B;
  const nets = list.map((r) => num(r.net));
  let run = 0;
  const cums = nets.map((v) => (run += v));

  const vMax = Math.max(0, ...nets);
  const vMin = Math.min(0, ...nets);
  const pad = ((vMax - vMin) || 1) * 0.08;
  const top = vMax + pad;
  const bot = vMin - pad;
  const y = (v) => T + plotH * (1 - (v - bot) / (top - bot));

  const cMax = Math.max(...cums);
  const cMin = Math.min(...cums);
  const cSpan = cMax - cMin || 1;
  const yc = (v) => T + plotH * (1 - (v - cMin) / cSpan);

  const step = (W - L - R) / n;
  const bw = Math.max(2, step * 0.66);
  const x = (i) => L + step * i + step / 2;
  const line = cums.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yc(v).toFixed(1)}`).join(" ");

  const hi = hover ?? n - 1;
  const a = list[hi];
  const aNet = num(a.net);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    setHover(Math.min(n - 1, Math.max(0, Math.floor((px - L) / step))));
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {/* axes */}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.25" />
        <text x={L - 4} y={y(top) + 8} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">
          {compactSigned(vMax)}
        </text>
        <text x={L - 4} y={y(0) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">0</text>
        {vMin < 0 && (
          <text x={L - 4} y={y(vMin) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">
            {compactSigned(vMin)}
          </text>
        )}
        <text x={W - R + 4} y={T + 8} fontSize="9" fill="var(--admin-accent)">{compactSigned(cMax)}</text>
        <text x={W - R + 4} y={H - B} fontSize="9" fill="var(--admin-accent)">{compactSigned(cMin)}</text>

        {hover !== null && (
          <rect x={x(hi) - step / 2} y={T} width={step} height={plotH} fill="currentColor" fillOpacity="0.06" />
        )}

        {list.map((r, i) => {
          const v = nets[i];
          const yy = Math.min(y(v), y(0));
          const hh = Math.max(Math.abs(y(v) - y(0)), 0.6);
          return (
            <rect
              key={r.round_id}
              x={x(i) - bw / 2}
              y={yy}
              width={bw}
              height={hh}
              rx="1"
              fill={v >= 0 ? "var(--admin-positive)" : "var(--admin-negative)"}
              fillOpacity={hover === null || hover === i ? 0.9 : 0.5}
            />
          );
        })}

        <path d={line} fill="none" stroke="var(--admin-accent)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(hi)} cy={yc(cums[hi])} r="3" fill="var(--admin-accent)" />

        <text x={L} y={H - 3} fontSize="9" fill="currentColor" fillOpacity="0.55">oldest</text>
        <text x={W - R} y={H - 3} fontSize="9" textAnchor="end" fill="currentColor" fillOpacity="0.55">latest</text>
      </svg>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginTop: 2, ...tiny }}>
        <span><span style={{ color: "var(--admin-positive)" }}>■</span> company won</span>
        <span><span style={{ color: "var(--admin-negative)" }}>■</span> players won</span>
        <span><span style={{ color: "var(--admin-accent)" }}>━</span> running total (right axis)</span>
        <span style={{ marginLeft: "auto" }}>
          #{a.round_id} · {a.crash_multiplier}x · staked {fmt0(a.staked)} · players got {fmt0(a.payout)} ·{" "}
          <strong style={{ color: tone(aNet) }}>
            {aNet >= 0 ? "company" : "players"} {fmt0(Math.abs(aNet))}
          </strong>
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Chart 2 — staked vs paid by crash-odds band
   ------------------------------------------------------------------ */
function OddsChart({ buckets }) {
  const W = 420, H = 190, L = 40, R = 6, T = 10, B = 32;
  const plotH = H - T - B;
  const maxV = Math.max(1, ...buckets.flatMap((b) => [num(b.staked), num(b.payout)])) * 1.1;
  const gw = (W - L - R) / buckets.length;
  const bw = gw * 0.3;
  const y = (v) => T + plotH * (1 - v / maxV);
  const tiny = { fontSize: "0.62rem", color: "var(--admin-muted)" };

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
        {[0, 0.5, 1].map((f) => {
          const v = (maxV / 1.1) * f;
          return (
            <g key={f}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.1" />
              <text x={L - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">
                {compactNum(v)}
              </text>
            </g>
          );
        })}

        {buckets.map((b, i) => {
          const cx = L + gw * i + gw / 2;
          const staked = num(b.staked);
          const paid = num(b.payout);
          const net = num(b.net);
          return (
            <g key={b.label}>
              <rect x={cx - bw - 1} y={y(staked)} width={bw} height={Math.max(plotH - (y(staked) - T), 0)} rx="1" fill="var(--admin-accent)" fillOpacity="0.85">
                <title>{`${b.label}: staked ${fmt(staked)} over ${b.rounds} rounds`}</title>
              </rect>
              <rect x={cx + 1} y={y(paid)} width={bw} height={Math.max(plotH - (y(paid) - T), 0)} rx="1" fill="var(--admin-warning)" fillOpacity="0.85">
                <title>{`${b.label}: paid to players ${fmt(paid)}`}</title>
              </rect>
              <text x={cx} y={H - 17} textAnchor="middle" fontSize="9" fill="currentColor" fillOpacity="0.7">{b.label}</text>
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="9" fontWeight="600" fill={tone(net)}>
                {b.rounds ? `${net >= 0 ? "+" : "−"}${compactNum(Math.abs(net))}` : "—"}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: 2, ...tiny }}>
        <span><span style={{ color: "var(--admin-accent)" }}>■</span> staked</span>
        <span><span style={{ color: "var(--admin-warning)" }}>■</span> paid to players</span>
        <span>figure under each band = company result</span>
      </div>
    </div>
  );
}

export default function AdminReports() {
  const { status, lastRoundSummary } = useAdminSocket();
  const settledId = lastRoundSummary?.round_id;

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [filter, setFilter] = useState("all"); // all | company | players
  const inflight = useRef(false);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const d = await getAdminReport();
      setData(d);
      setError("");
      setUpdatedAt(new Date());
    } catch (e) {
      setError(e?.message || "Failed to load report.");
    } finally {
      inflight.current = false;
      setLoading(false);
    }
  }, []);

  // initial load + safety-net polling (paused while the tab is hidden)
  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // instant refresh the moment a round settles
  useEffect(() => {
    if (settledId) load();
  }, [settledId, load]);

  const rounds = data?.rounds ?? [];
  const chartRounds = useMemo(() => [...rounds].reverse(), [rounds]); // oldest -> newest
  const tableRows = useMemo(
    () => (filter === "all" ? rounds : rounds.filter((r) => r.result === filter)),
    [rounds, filter]
  );
  const tableTotals = useMemo(
    () =>
      tableRows.reduce(
        (acc, r) => ({
          bets: acc.bets + r.bets,
          staked: acc.staked + num(r.staked),
          payout: acc.payout + num(r.payout),
          net: acc.net + num(r.net),
        }),
        { bets: 0, staked: 0, payout: 0, net: 0 }
      ),
    [tableRows]
  );

  if (loading) return <div className="admin-loading">Loading report…</div>;
  if (!data) return <div className="admin-error">{error || "No data."}</div>;

  const p = data.position;
  const w = data.withdrawal_risk;
  const s = data.rounds_summary;

  const cashAfter = num(w.cash_after_max_withdrawals);
  const safe = cashAfter >= 0;
  const stillOwed = num(p.wallet_liability) - num(w.max_withdrawable_today);
  const nets = rounds.map((r) => num(r.net));
  const bestCompany = nets.length ? Math.max(...nets) : 0;
  const bestPlayers = nets.length ? Math.min(...nets) : 0;
  const live = status === "open";

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Reports</h1>
          <p className="admin-page-subtitle">
            Money position, withdrawal risk and round performance · amounts in KES
          </p>
        </div>
        <div className="admin-header-actions">
          {updatedAt && (
            <span className="admin-panel-meta">Updated {updatedAt.toLocaleTimeString()}</span>
          )}
          <span className="admin-badge admin-badge-accent">
            <span className={`admin-live-dot${live ? "" : " stale"}`} />
            {live ? "Live" : "Polling"}
          </span>
        </div>
      </div>

      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          Couldn't refresh: {error} — showing the last good data.
        </div>
      )}

      {/* 6 stat cards */}
      <div className="admin-stat-grid">
        <StatCard
          label="Players' money"
          value={`KES ${fmt0(p.wallet_liability)}`}
          icon="bi-wallet2"
          tone="accent"
          footer={`${fmt0(p.wallets_with_balance)} wallets hold a balance`}
        />
        <StatCard
          label="Company money"
          value={`KES ${fmt0(p.company_money)}`}
          icon="bi-bank"
          tone={num(p.company_money) >= 0 ? "revenue" : "negative"}
          footer={`Booked revenue KES ${fmt0(p.platform_revenue)}`}
        />
        <StatCard
          label="Cash in hand"
          value={`KES ${fmt0(p.cash_in_hand)}`}
          icon="bi-cash-stack"
          footer={`In ${fmt0(p.deposits_completed)} · Out ${fmt0(p.withdrawals_completed)}`}
        />
        <StatCard
          label="Can withdraw today"
          value={`KES ${fmt0(w.max_withdrawable_today)}`}
          icon="bi-box-arrow-up-right"
          tone="warning"
          footer={`${fmt0(w.users_can_withdraw)} players eligible`}
        />
        <StatCard
          label="Cash left if all withdraw"
          value={`KES ${fmt0(w.cash_after_max_withdrawals)}`}
          icon={safe ? "bi-shield-check" : "bi-exclamation-octagon"}
          tone={safe ? "revenue" : "negative"}
          footer={
            w.coverage_ratio
              ? `Cash covers ${num(w.coverage_ratio).toFixed(2)}× the demand`
              : "No withdrawal demand right now"
          }
        />
        <StatCard
          label="House result · last 50"
          value={`KES ${signed0(s.house_net)}`}
          icon="bi-graph-up-arrow"
          tone={num(s.house_net) >= 0 ? "revenue" : "negative"}
          footer={`Payout ratio ${num(s.rtp).toFixed(1)}% · company won ${s.company_won_rounds}/${s.rounds_with_bets}`}
        />
      </div>

      {/* decision line */}
      <div
        className="admin-note"
        style={{
          marginTop: 0,
          marginBottom: 10,
          maxWidth: "100%",
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <span className={`admin-badge ${safe ? "admin-badge-positive" : "admin-badge-negative"}`}>
          <i className={`bi ${safe ? "bi-check-circle" : "bi-exclamation-triangle"}`} />
          {safe ? "Liquidity OK" : "Liquidity at risk"}
        </span>
        <span>
          If every eligible player withdrew today (<strong>KES {fmt0(w.max_withdrawable_today)}</strong>), you would be
          left with <strong style={{ color: tone(cashAfter) }}>KES {fmt0(cashAfter)}</strong> in cash
          {safe ? "." : " — you would be short and need to top up the float before paying everyone."}
        </span>
      </div>

      {/* charts */}
      <div className="admin-grid-2">
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Who won each round — company vs players</span>
            <span className="admin-panel-meta">last 50 · rounds without bets hidden</span>
          </div>
          <div className="admin-panel-body">
            <NetChart rounds={chartRounds} />
          </div>
        </div>

        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Staked by crash odds</span>
            <span className="admin-panel-meta">last 50 rounds</span>
          </div>
          <div className="admin-panel-body">
            <OddsChart buckets={data.odds_buckets} />
          </div>
        </div>
      </div>

      {/* stress test + summary */}
      <div className="admin-grid-2 even">
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Withdrawal stress test</span>
            <span className="admin-panel-meta">worst case today</span>
          </div>
          <table className="admin-kv">
            <tbody>
              <tr><td>Cash in hand (deposits − paid withdrawals)</td><td>{fmt(p.cash_in_hand)}</td></tr>
              <tr><td>− Pending withdrawals (already off wallets)</td><td>{fmt(p.pending_withdrawals)}</td></tr>
              <tr><td>= Cash available</td><td>{fmt(w.cash_available)}</td></tr>
              <tr><td>− Max players can withdraw today</td><td>{fmt(w.max_withdrawable_today)}</td></tr>
              <tr>
                <td><strong>= Cash left</strong></td>
                <td style={{ color: tone(cashAfter) }}>{fmt(cashAfter)}</td>
              </tr>
              <tr><td>Balances still owed after that</td><td>{fmt(Math.max(stillOwed, 0))}</td></tr>
            </tbody>
          </table>
          <div className="admin-panel-meta" style={{ padding: "6px 12px 8px" }}>
            Per player: min {fmt0(w.min_withdrawal)} · {fmt0(w.per_tx_limit)} per transaction · {fmt0(w.daily_limit)} per
            rolling 24h. Based on the ledger — compare with your real M-Pesa float.
          </div>
        </div>

        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Last 50 rounds — summary</span>
          </div>
          <table className="admin-kv">
            <tbody>
              <tr><td>Rounds with bets</td><td>{s.rounds_with_bets} of {s.rounds}</td></tr>
              <tr><td>Company won / Players won / Even</td><td>{s.company_won_rounds} / {s.players_won_rounds} / {s.even_rounds}</td></tr>
              <tr><td>Total staked</td><td>{fmt(s.total_staked)}</td></tr>
              <tr><td>Paid to players</td><td>{fmt(s.total_payout)}</td></tr>
              <tr>
                <td><strong>Company made</strong></td>
                <td style={{ color: tone(s.house_net) }}>{signed2(s.house_net)}</td>
              </tr>
              <tr><td>Biggest company win · biggest player win</td><td>{fmt0(bestCompany)} · {fmt0(Math.abs(Math.min(bestPlayers, 0)))}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* datatable */}
      <div className="admin-table-container">
        <div className="admin-toolbar">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter rounds">
            <option value="all">All rounds</option>
            <option value="company">Company won</option>
            <option value="players">Players won</option>
          </select>
          <div className="admin-toolbar-count">
            <i className="bi bi-list-ul" /> {tableRows.length} rounds
          </div>
        </div>

        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>Time</th>
                <th className="num">Crash odds</th>
                <th className="num">Players</th>
                <th className="num">Won / Lost bets</th>
                <th className="num">Players staked</th>
                <th className="num">Players got</th>
                <th className="num">Company made</th>
                <th className="num">Paid back</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={10}>
                    <div className="admin-empty">
                      <i className="bi bi-inbox" />
                      No rounds match this filter
                    </div>
                  </td>
                </tr>
              ) : (
                tableRows.map((r) => {
                  const net = num(r.net);
                  const staked = num(r.staked);
                  const badge = RESULT_BADGE[r.result] || RESULT_BADGE.none;
                  return (
                    <tr key={r.round_id}>
                      <td><strong>#{r.round_id}</strong></td>
                      <td className="muted">
                        {r.at ? new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                      </td>
                      <td className="num" style={{ fontWeight: 600 }}>{r.crash_multiplier}x</td>
                      <td className="num">{r.players}</td>
                      <td className="num">{r.winners} / {r.losers}</td>
                      <td className="num">{fmt(r.staked)}</td>
                      <td className="num">{num(r.payout) > 0 ? fmt(r.payout) : <span className="muted">—</span>}</td>
                      <td className={`num ${r.bets ? (net >= 0 ? "positive" : "negative") : ""}`}>
                        {r.bets ? signed2(net) : <span className="muted">—</span>}
                      </td>
                      <td className="num">{staked > 0 ? `${((num(r.payout) / staked) * 100).toFixed(0)}%` : <span className="muted">—</span>}</td>
                      <td><span className={`admin-badge ${badge.cls}`}>{badge.label}</span></td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {tableRows.length > 0 && (
              <tfoot>
                <tr style={{ background: "var(--admin-panel-subtle)", fontWeight: 700 }}>
                  <td colSpan={5} className="admin-table-total">Total</td>
                  <td className="num">{fmt(tableTotals.staked)}</td>
                  <td className="num">{fmt(tableTotals.payout)}</td>
                  <td className={`num ${tableTotals.net >= 0 ? "positive" : "negative"}`}>{signed2(tableTotals.net)}</td>
                  <td className="num">
                    {tableTotals.staked > 0 ? `${((tableTotals.payout / tableTotals.staked) * 100).toFixed(0)}%` : "—"}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}