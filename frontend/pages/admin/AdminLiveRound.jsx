// pages/admin/AdminLiveRound.jsx
import { useState, useEffect, useRef } from "react";
import { useAdminSocket } from "../../hooks/useAdminSocket.js";
import {
  pauseEngine,
  resumeEngine,
  getAdminCurrentRound,
  setAdminCrashPoint,
  getAdminRounds,
} from "../../services/adminClient.js";

const fmt = (n) =>
  Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmtNumber = (n) => Number(n || 0).toLocaleString();
const formatMultiplier = (v) => (v === undefined || v === null ? "—" : `${Number(v).toFixed(2)}x`);
const compactNum = (v) =>
  v >= 1e6
    ? `${(v / 1e6).toFixed(1)}M`
    : v >= 1e3
    ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`
    : v < 10
    ? String(+v.toFixed(1))
    : String(Math.round(v));

const STATUS_LABEL = { connecting: "Connecting…", open: "Live", closed: "Reconnecting…" };

const BET_STATUS_BADGE = {
  active: "admin-badge-warning",
  won: "admin-badge-positive",
  lost: "admin-badge-negative",
  cashed_out: "admin-badge-accent",
};
const BET_STATUS_ICON = {
  active: "bi-clock-history",
  won: "bi-trophy",
  lost: "bi-x-circle",
  cashed_out: "bi-check-circle",
};

// DEBUG-only quick picks for the crash point
const CRASH_PRESETS = ["1.00", "1.01", "1.08", "1.50", "2.00", "3.00", "3.10", "4.01", "4.50", "10.00"];

function Kpi({ label, value, sub, tone }) {
  return (
    <div className={`admin-kpi${tone ? ` tone-${tone}` : ""}`}>
      <span className="admin-kpi-label">{label}</span>
      <span className="admin-kpi-value">{value}</span>
      {sub && <span className="admin-kpi-sub">{sub}</span>}
    </div>
  );
}

// Smooth (Catmull-Rom -> cubic Bezier) path, clamped so curves never dip below the baseline
function smoothPath(pts, yMin, yMax) {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  const clampY = (v) => Math.min(yMax, Math.max(yMin, v));
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = clampY(p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = clampY(p2[1] - (p3[1] - p1[1]) / 6);
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

// Last settled rounds: staked vs paid out. Rounds with no bets are hidden.
// Paid out above staked = the house lost that round (red dot).
function RoundsChart({ rounds: allRounds }) {
  const [hover, setHover] = useState(null);
  const rounds = allRounds.filter((r) => r.staked > 0 || r.payout > 0);
  const n = rounds.length;
  const tiny = { fontSize: "0.62rem", color: "var(--admin-muted)" };

  if (n === 0) {
    return (
      <div style={{ ...tiny, padding: "10px 0" }}>
        No rounds with bets yet. The graph fills in as players stake.
      </div>
    );
  }

  const W = 800, H = 150, L = 42, R = 8, T = 8, B = 16;
  const base = H - B;
  const maxV = Math.max(1, ...rounds.flatMap((r) => [r.staked, r.payout])) * 1.08;
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / maxV);

  const stakedPts = rounds.map((r, i) => [x(i), y(r.staked)]);
  const paidPts = rounds.map((r, i) => [x(i), y(r.payout)]);
  const stakedLine = smoothPath(stakedPts, T, base);
  const paidLine = smoothPath(paidPts, T, base);
  const area = (line, pts) =>
    n > 1 ? `${line} L${pts[n - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z` : "";

  const totalStaked = rounds.reduce((a, r) => a + r.staked, 0);
  const totalPaid = rounds.reduce((a, r) => a + r.payout, 0);
  const net = totalStaked - totalPaid;
  const lossRounds = rounds.filter((r) => r.payout > r.staked).length;

  const hi = hover ?? n - 1;
  const active = rounds[hi];
  const activeNet = active.staked - active.payout;

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round((px - L) / ((W - L - R) / Math.max(n - 1, 1)));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "4px", ...tiny }}>
        <span>Staked <strong style={{ color: "var(--admin-accent)" }}>{fmt0(totalStaked)}</strong></span>
        <span>Paid <strong style={{ color: "var(--admin-warning)" }}>{fmt0(totalPaid)}</strong></span>
        <span>
          House net{" "}
          <strong style={{ color: net >= 0 ? "var(--admin-positive)" : "var(--admin-negative)" }}>
            {net >= 0 ? "+" : ""}{fmt0(net)}
          </strong>
        </span>
        <span>House lost {lossRounds}/{n} rounds</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="mmStakedGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--admin-accent)", stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: "var(--admin-accent)", stopOpacity: 0 }} />
          </linearGradient>
          <linearGradient id="mmPaidGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--admin-warning)", stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: "var(--admin-warning)", stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((f) => {
          const v = (maxV / 1.08) * f;
          return (
            <g key={f}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.1" />
              <text x={L - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">
                {compactNum(v)}
              </text>
            </g>
          );
        })}

        {n > 1 && <path d={area(stakedLine, stakedPts)} fill="url(#mmStakedGrad)" />}
        {n > 1 && <path d={area(paidLine, paidPts)} fill="url(#mmPaidGrad)" />}

        <path d={stakedLine} fill="none" stroke="var(--admin-accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d={paidLine} fill="none" stroke="var(--admin-warning)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />

        {rounds.map((r, i) =>
          r.payout > r.staked ? (
            <circle key={r.round_id} cx={x(i)} cy={y(r.payout)} r="2.6" fill="var(--admin-negative)" />
          ) : null
        )}

        {hover !== null && (
          <g>
            <line x1={x(hi)} x2={x(hi)} y1={T} y2={base} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="2 2" />
            <circle cx={x(hi)} cy={y(active.staked)} r="3" fill="var(--admin-accent)" />
            <circle cx={x(hi)} cy={y(active.payout)} r="3" fill="var(--admin-warning)" />
          </g>
        )}
        {n === 1 && (
          <g>
            <circle cx={x(0)} cy={y(rounds[0].staked)} r="3" fill="var(--admin-accent)" />
            <circle cx={x(0)} cy={y(rounds[0].payout)} r="3" fill="var(--admin-warning)" />
          </g>
        )}

        <text x={L} y={H - 3} fontSize="9" fill="currentColor" fillOpacity="0.55">oldest</text>
        <text x={W - R} y={H - 3} fontSize="9" textAnchor="end" fill="currentColor" fillOpacity="0.55">latest</text>
      </svg>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginTop: "2px", ...tiny }}>
        <span><span style={{ color: "var(--admin-accent)" }}>━</span> staked</span>
        <span><span style={{ color: "var(--admin-warning)" }}>━</span> paid out</span>
        <span><span style={{ color: "var(--admin-negative)" }}>●</span> house lost</span>
        <span style={{ marginLeft: "auto" }}>
          #{active.round_id} · {Number(active.crash).toFixed(2)}x · staked {fmt0(active.staked)} · paid {fmt0(active.payout)} ·{" "}
          <strong style={{ color: activeNet >= 0 ? "var(--admin-positive)" : "var(--admin-negative)" }}>
            {activeNet >= 0 ? "won" : "lost"} {fmt0(Math.abs(activeNet))}
          </strong>
        </span>
      </div>
    </div>
  );
}

export default function AdminLiveRound() {
  const { status, round, multiplier, bets, totals, lastRoundSummary, engineStatus } = useAdminSocket();
  const [busy, setBusy] = useState(false);
  const [crashPoint, setCrashPoint] = useState(null);
  const [canEdit, setCanEdit] = useState(false); // true only when backend DEBUG=True
  const [crashInput, setCrashInput] = useState("");
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | invalid | error
  const [saveError, setSaveError] = useState("");
  const lastSavedRef = useRef(null);
  const [history, setHistory] = useState([]); // last 50 settled rounds, oldest -> newest
  const [historyError, setHistoryError] = useState("");

  // Load the last 50 settled rounds on mount and whenever a round settles
  useEffect(() => {
    let cancelled = false;
    getAdminRounds({ page: 1, pageSize: 50 })
      .then((d) => {
        if (cancelled) return;
        const list = (d?.results ?? d ?? [])
          .map((r) => ({
            round_id: r.round_id,
            crash: r.crash_multiplier,
            staked: Number(r.total_staked || 0),
            payout: Number(r.total_payout || 0),
          }))
          .reverse();
        setHistory(list);
        setHistoryError("");
      })
      .catch((e) => {
        if (!cancelled) setHistoryError(e?.message || "Request failed");
      });
    return () => {
      cancelled = true;
    };
  }, [lastRoundSummary?.round_id]);

  // Fetch the pre-committed crash point (admin-only) whenever a new round starts
  useEffect(() => {
    if (!round?.round_id) {
      setCrashPoint(null);
      setCrashInput("");
      setSaveState("idle");
      return;
    }
    let cancelled = false;
    getAdminCurrentRound()
      .then((d) => {
        if (!cancelled && d?.round?.round_id === round.round_id) {
          setCrashPoint(d.crash_multiplier ?? null);
          setCanEdit(!!d.can_edit_crash_point);
          setCrashInput(d.crash_multiplier != null ? Number(d.crash_multiplier).toFixed(2) : "");
          lastSavedRef.current = d.crash_multiplier != null ? Number(d.crash_multiplier) : null;
          setSaveState("idle");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [round?.round_id]);

  // DEBUG-only: save a crash point (only valid while betting is open)
  const bettingOpen = round?.status === "BETTING_OPEN";
  const saveCrash = async (value) => {
    lastSavedRef.current = value;
    setSaveState("saving");
    try {
      const d = await setAdminCrashPoint(value);
      setCrashPoint(d.crash_multiplier);
      setSaveState("saved");
      setSaveError("");
    } catch (e) {
      lastSavedRef.current = null;
      setSaveState("error");
      setSaveError(e.message || "Failed to save");
    }
  };

  // Typed value: debounce, then auto-save
  useEffect(() => {
    if (!canEdit || !bettingOpen || crashInput === "") return;
    const value = Number(String(crashInput).replace(/x/gi, "").trim());
    if (!Number.isFinite(value) || value < 1) {
      setSaveState("invalid");
      return;
    }
    if (lastSavedRef.current === value) return;
    const t = setTimeout(() => saveCrash(value), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crashInput]);

  const pickPreset = (preset) => {
    setCrashInput(preset);
    saveCrash(Number(preset));
  };

  // "If they cashed out right now" projection for active bets (amount × public live multiplier)
  const projectedPayout = (bet) => Number(bet.amount || 0) * Number(multiplier || 1);

  const handleTogglePause = async () => {
    setBusy(true);
    try {
      if (engineStatus.isPaused) {
        await resumeEngine();
      } else {
        const reason = window.prompt(
          "Reason for pausing (optional). The current round will finish and settle normally; no new round will start after it.",
          "Maintenance"
        );
        if (reason === null) return; // cancelled
        await pauseEngine(reason || "");
      }
    } catch (e) {
      alert(e.message || "Failed to update engine state");
    } finally {
      setBusy(false);
    }
  };

  const profit = Number(totals?.profit || 0);
  const profitTone = profit >= 0 ? "positive" : "negative";
  const crashShown = round?.crash_multiplier ?? crashPoint;
  const saveText =
    saveState === "saving" ? "Saving…"
    : saveState === "saved" ? "Saved (DEBUG only)"
    : saveState === "invalid" ? "Enter a number ≥ 1.00"
    : saveState === "error" ? saveError || "Save failed"
    : "Editable until betting closes (DEBUG)";

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Live Round</h1>
          <p className="admin-page-subtitle">Real-time betting activity and round status</p>
        </div>
        <div className="admin-header-actions">
          <span className="admin-badge admin-badge-accent">
            <span className={`admin-live-dot${status !== "open" ? " stale" : ""}`} />
            {STATUS_LABEL[status] || status}
          </span>
          <button
            type="button"
            className={`admin-btn admin-btn-sm ${engineStatus.isPaused ? "admin-btn-positive" : "admin-btn-warning"}`}
            onClick={handleTogglePause}
            disabled={busy}
            title={
              engineStatus.isPaused
                ? "Resume starting new rounds"
                : "Stop new rounds from starting after the current one finishes"
            }
          >
            <i className={`bi ${engineStatus.isPaused ? "bi-play-circle" : "bi-pause-circle"}`} />
            {engineStatus.isPaused ? "Resume engine" : "Pause engine"}
          </button>
        </div>
      </div>

      {engineStatus.isPaused && (
        <div className="admin-note" style={{ background: "var(--admin-warning-light)", marginTop: 0, marginBottom: 10 }}>
          <i className="bi bi-pause-circle" style={{ marginRight: 6 }} />
          <strong>Engine paused</strong> — the current round settles normally; no new round will start after it.
          {engineStatus.reason && <span> Reason: {engineStatus.reason}.</span>}
          {engineStatus.pausedBy && <span> (by {engineStatus.pausedBy})</span>}
        </div>
      )}

      {/* Single KPI strip */}
      <div className="admin-kpis">
        <Kpi
          label="Round"
          value={round ? `#${round.round_id}` : "—"}
          sub={lastRoundSummary ? `prev #${lastRoundSummary.round_id}` : undefined}
          tone="accent"
        />
        <Kpi label="Phase" value={round ? String(round.status).replace(/_/g, " ").toLowerCase() : "idle"} />
        <Kpi label="Multiplier" value={formatMultiplier(round ? multiplier : null)} tone="warning" />
        <Kpi label="Crash point" value={formatMultiplier(crashShown)} sub={canEdit ? "DEBUG editable" : "pre-committed"} />
        <Kpi label="Bets" value={fmtNumber(totals?.count)} />
        <Kpi label="Staked" value={fmt(totals?.staked)} />
        <Kpi label="Paid out" value={fmt(totals?.payout)} />
        <Kpi label="Running profit" value={`${profit >= 0 ? "+" : ""}${fmt(profit)}`} tone={profitTone} />
      </div>

      <div className="admin-grid-2">
        {/* Chart */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Last 50 rounds — staked vs paid out</span>
            <span className="admin-panel-meta">rounds with no bets hidden</span>
          </div>
          <div className="admin-panel-body">
            {historyError && (
              <div style={{ fontSize: "0.66rem", color: "var(--admin-negative)", marginBottom: 4 }}>
                Couldn't load rounds: {historyError}
              </div>
            )}
            <RoundsChart rounds={history} />
          </div>
        </div>

        {/* Crash control + last round */}
        <div className="admin-panel">
          <div className="admin-panel-header">
            <span className="admin-panel-title">Crash point</span>
            <span className="admin-panel-meta">
              {canEdit ? (
                bettingOpen ? <><i className="bi bi-pencil" /> {saveText}</> : <><i className="bi bi-lock" /> Locked — round started</>
              ) : (
                <><i className="bi bi-lock" /> Admin only</>
              )}
            </span>
          </div>
          <div className="admin-panel-body">
            {canEdit && bettingOpen ? (
              <>
                <input
                  className="admin-input"
                  type="text"
                  inputMode="decimal"
                  value={crashInput}
                  onChange={(e) => setCrashInput(e.target.value)}
                  placeholder="e.g. 3.10"
                />
                <div className="admin-chips" style={{ marginTop: 8 }}>
                  {CRASH_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`admin-chip${Number(crashInput) === Number(p) ? " active" : ""}`}
                      onClick={() => pickPreset(p)}
                    >
                      {p}x
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="admin-kpi-value admin-multiplier" style={{ fontSize: "1.3rem" }}>
                {formatMultiplier(crashShown)}
              </div>
            )}
          </div>

          <div className="admin-panel-header" style={{ borderTop: "1px solid var(--admin-divider)" }}>
            <span className="admin-panel-title">Last round</span>
            {lastRoundSummary && <span className="admin-panel-meta">#{lastRoundSummary.round_id}</span>}
          </div>
          {lastRoundSummary ? (
            <table className="admin-kv">
              <tbody>
                <tr><td>Bets</td><td>{fmtNumber(lastRoundSummary.bet_count)}</td></tr>
                <tr><td>Staked</td><td>{fmt(lastRoundSummary.staked ?? lastRoundSummary.total_staked)}</td></tr>
                <tr><td>Paid</td><td>{fmt(lastRoundSummary.payout ?? lastRoundSummary.total_payout)}</td></tr>
                <tr>
                  <td>Profit</td>
                  <td style={{ color: Number(lastRoundSummary.profit) >= 0 ? "var(--admin-positive)" : "var(--admin-negative)" }}>
                    {Number(lastRoundSummary.profit) >= 0 ? "+" : ""}{fmt(lastRoundSummary.profit)}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <div className="admin-empty">No settled round yet this session</div>
          )}
        </div>
      </div>

      {/* Bets table */}
      <div className="admin-table-container">
        <div className="admin-panel-header">
          <span className="admin-panel-title">Bets this round</span>
          <span className="admin-panel-meta">
            <i className="bi bi-list-ul" /> {bets.length} placed
          </span>
        </div>

        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th className="num">Amount</th>
                <th>Status</th>
                <th className="num">Auto cashout</th>
                <th className="num">If cashed now</th>
                <th className="num">Cashed at</th>
                <th className="num">Payout</th>
              </tr>
            </thead>
            <tbody>
              {bets.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="admin-empty">
                      <i className="bi bi-inbox" />
                      {!round
                        ? engineStatus.isPaused
                          ? "Engine is paused — no new rounds will start until you resume it"
                          : "Waiting for the next round"
                        : "No bets placed on this round yet"}
                    </div>
                  </td>
                </tr>
              ) : (
                bets.map((b) => {
                  const statusKey = b.status?.toLowerCase() || "";
                  const isActive = statusKey === "active";
                  const isWon = statusKey === "won" || statusKey === "cashed_out";
                  const payout = Number(b.payout || 0);

                  return (
                    <tr key={b.bet_id} className={isActive ? "row-active" : ""}>
                      <td><strong>{b.username}</strong></td>
                      <td className="num">{fmt(b.amount)}</td>
                      <td>
                        <span className={`admin-badge ${BET_STATUS_BADGE[statusKey] || ""}`}>
                          <i className={`bi ${BET_STATUS_ICON[statusKey] || "bi-circle"}`} />
                          {b.status}
                          {b.auto ? " (auto)" : ""}
                        </span>
                      </td>
                      <td className="num">
                        {b.auto_cashout_multiplier ? (
                          <span style={{ fontWeight: 600, color: "var(--admin-accent)" }}>
                            {formatMultiplier(b.auto_cashout_multiplier)}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        {isActive ? (
                          <span style={{ fontWeight: 600, color: "var(--admin-warning)" }}>{fmt(projectedPayout(b))}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        {b.cashout_multiplier ? (
                          <span className="positive">{formatMultiplier(b.cashout_multiplier)}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        {payout > 0 || isWon ? <span className="positive">{fmt(payout)}</span> : <span className="muted">—</span>}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}