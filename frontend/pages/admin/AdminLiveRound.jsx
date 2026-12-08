// pages/admin/AdminLiveRound.jsx
import { useState, useEffect, useRef } from "react";
import { useAdminSocket } from "../../hooks/useAdminSocket.js";
import { pauseEngine, resumeEngine, getAdminCurrentRound, setAdminCrashPoint, getAdminRounds } from "../../services/adminClient.js";

const fmt = (n) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2 });
const fmtNumber = (n) => Number(n || 0).toLocaleString();

const STATUS_LABEL = {
  connecting: "Connecting…",
  open: "Live",
  closed: "Reconnecting…",
};

// Bet status badge mapping
const BET_STATUS_BADGE = {
  active: "admin-badge-warning",
  won: "admin-badge-positive",
  lost: "admin-badge-negative",
  cashed_out: "admin-badge-accent",
};

// Bet status icon mapping
const BET_STATUS_ICON = {
  active: "bi-clock-history",
  won: "bi-trophy",
  lost: "bi-x-circle",
  cashed_out: "bi-check-circle",
};

const fmt0 = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const compactNum = (v) =>
  v >= 1e6
    ? `${(v / 1e6).toFixed(1)}M`
    : v >= 1e3
    ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`
    : v < 10
    ? String(+v.toFixed(1))
    : String(Math.round(v));

// Tiny, dense type across the whole page (scoped to .live-compact)
const COMPACT_CSS = `
.live-compact .admin-page-title{font-size:1.1rem}
.live-compact .admin-page-subtitle{font-size:.68rem}
.live-compact .admin-stat-grid{gap:.5rem}
.live-compact .admin-stat-card{padding:.5rem .65rem}
.live-compact .admin-stat-label{font-size:.6rem}
.live-compact .admin-stat-value{font-size:.95rem !important}
.live-compact .admin-stat-footer{font-size:.58rem}
.live-compact .admin-stat-icon{font-size:.7rem}
.live-compact .admin-table th,.live-compact .admin-table td{font-size:.66rem;padding:.3rem .5rem}
.live-compact .admin-badge{font-size:.58rem}
.live-compact .admin-note{font-size:.66rem}
.live-compact .admin-button{font-size:.68rem;padding:.25rem .6rem}
.live-compact .admin-toolbar-count{font-size:.66rem}
`;

// Smooth (Catmull-Rom -> cubic Bezier) path through the points, clamped so curves never dip below the baseline
function smoothPath(pts, yMin, yMax) {
  if (pts.length === 0) return '';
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

// Smooth area/line chart of the last settled rounds: total staked vs total paid out.
// Rounds where nobody bet are hidden. Paid-out above staked = the house lost that round (red dot).
function RoundsChart({ rounds: allRounds }) {
  const [hover, setHover] = useState(null);
  const rounds = allRounds.filter((r) => r.staked > 0 || r.payout > 0);
  const n = rounds.length;
  if (n === 0) {
    return (
      <div style={{ fontSize: '0.68rem', color: 'var(--admin-muted)', padding: '12px 0' }}>
        No rounds with bets yet. The graph fills in as players stake.
      </div>
    );
  }

  const W = 800, H = 170, L = 46, R = 8, T = 8, B = 16;
  const base = H - B;
  const maxV = Math.max(1, ...rounds.flatMap((r) => [r.staked, r.payout])) * 1.08;
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / maxV);

  const stakedPts = rounds.map((r, i) => [x(i), y(r.staked)]);
  const paidPts = rounds.map((r, i) => [x(i), y(r.payout)]);
  const stakedLine = smoothPath(stakedPts, T, base);
  const paidLine = smoothPath(paidPts, T, base);
  const area = (line, pts) =>
    n > 1 ? `${line} L${pts[n - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z` : '';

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

  const tiny = { fontSize: '0.62rem', color: 'var(--admin-muted)' };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginBottom: '6px', ...tiny }}>
        <span>Staked <strong style={{ color: 'var(--admin-accent)' }}>KES {fmt0(totalStaked)}</strong></span>
        <span>Paid out <strong style={{ color: 'var(--admin-warning)' }}>KES {fmt0(totalPaid)}</strong></span>
        <span>
          House net{' '}
          <strong style={{ color: net >= 0 ? 'var(--admin-positive)' : 'var(--admin-negative)' }}>
            {net >= 0 ? '+' : ''}{fmt0(net)}
          </strong>
        </span>
        <span>House lost {lossRounds} of {n} rounds with bets</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="mmStakedGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--admin-accent)', stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: 'var(--admin-accent)', stopOpacity: 0 }} />
          </linearGradient>
          <linearGradient id="mmPaidGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--admin-warning)', stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: 'var(--admin-warning)', stopOpacity: 0 }} />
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

        {/* soft shaded areas under each curve */}
        {n > 1 && <path d={area(stakedLine, stakedPts)} fill="url(#mmStakedGrad)" />}
        {n > 1 && <path d={area(paidLine, paidPts)} fill="url(#mmPaidGrad)" />}

        {/* smooth lines with a soft drop shadow */}
        <path
          d={stakedLine}
          fill="none"
          stroke="var(--admin-accent)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: 'drop-shadow(0 3px 3px rgba(37,99,235,0.35))' }}
        />
        <path
          d={paidLine}
          fill="none"
          stroke="var(--admin-warning)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: 'drop-shadow(0 3px 3px rgba(245,158,11,0.4))' }}
        />

        {rounds.map((r, i) =>
          r.payout > r.staked ? (
            <circle key={r.round_id} cx={x(i)} cy={y(r.payout)} r="2.8" fill="var(--admin-negative)" />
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

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginTop: '4px', ...tiny }}>
        <span><span style={{ color: 'var(--admin-accent)' }}>━</span> staked</span>
        <span><span style={{ color: 'var(--admin-warning)' }}>━</span> paid out</span>
        <span><span style={{ color: 'var(--admin-negative)' }}>●</span> paid &gt; staked (we lost)</span>
        <span style={{ marginLeft: 'auto' }}>
          #{active.round_id} · crash {Number(active.crash).toFixed(2)}x · staked {fmt0(active.staked)} · paid {fmt0(active.payout)} ·{' '}
          <strong style={{ color: activeNet >= 0 ? 'var(--admin-positive)' : 'var(--admin-negative)' }}>
            {activeNet >= 0 ? 'won' : 'lost'} {fmt0(Math.abs(activeNet))}
          </strong>
        </span>
      </div>
    </div>
  );
}

// DEBUG-only quick picks for the crash point (tap instead of typing)
const CRASH_PRESETS = ["1.00", "1.01", "1.08", "1.50", "2.00", "3.00", "3.10", "4.01", "4.50", "10.00"];

export default function AdminLiveRound() {
  const { status, round, multiplier, bets, totals, lastRoundSummary, engineStatus } = useAdminSocket();
  const [busy, setBusy] = useState(false);
  const [crashPoint, setCrashPoint] = useState(null);
  const [canEdit, setCanEdit] = useState(false); // true only when backend DEBUG=True
  const [crashInput, setCrashInput] = useState("");
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | invalid | error
  const [saveError, setSaveError] = useState("");
  const lastSavedRef = useRef(null); // last value sent to the backend
  const [history, setHistory] = useState([]); // last 50 settled rounds, oldest -> newest
  const [historyError, setHistoryError] = useState("");

  // Load the last 50 settled rounds on mount and again whenever a round settles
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

  // Fetch the pre-committed crash point (admin-only REST endpoint) whenever a new round starts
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

  // DEBUG-only: save a crash point to the backend (only valid while betting is open)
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
    if (lastSavedRef.current === value) return; // already saved
    const t = setTimeout(() => saveCrash(value), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crashInput]);

  // Preset chip: set the value and save immediately
  const pickPreset = (preset) => {
    setCrashInput(preset);
    saveCrash(Number(preset));
  };

  const getBetStatusBadge = (status) => {
    const statusKey = status?.toLowerCase() || "";
    return BET_STATUS_BADGE[statusKey] || "admin-badge";
  };

  const getBetStatusIcon = (status) => {
    const statusKey = status?.toLowerCase() || "";
    return BET_STATUS_ICON[statusKey] || "bi-circle";
  };

  // Format multiplier with proper styling
  const formatMultiplier = (value) => {
    if (value === undefined || value === null) return "—";
    return `${Number(value).toFixed(2)}x`;
  };

  // Live "if they cashed out right now" projection for still-active bets.
  // Purely derived from amount * the public live multiplier — not from
  // anything pre-committed, so this is safe to display in real time.
  const projectedPayout = (bet) => {
    const amount = Number(bet.amount || 0);
    const live = Number(multiplier || 1);
    return amount * live;
  };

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

  return (
    <div className="live-compact">
      <style>{COMPACT_CSS}</style>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Live Round</h1>
          <p className="admin-page-subtitle">Real-time betting activity and round status</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span className={`admin-live-dot${status !== "open" ? " stale" : ""}`} />
          <span className="admin-badge admin-badge-accent">
            <i className={`bi ${status === "open" ? "bi-broadcast" : "bi-clock"}`} />
            {' '}{STATUS_LABEL[status] || status}
          </span>
          <button
            className={`admin-button ${engineStatus.isPaused ? "admin-button-positive" : "admin-button-warning"}`}
            onClick={handleTogglePause}
            disabled={busy}
            title={
              engineStatus.isPaused
                ? "Resume starting new rounds"
                : "Stop new rounds from starting after the current one finishes"
            }
          >
            <i className={`bi ${engineStatus.isPaused ? "bi-play-circle" : "bi-pause-circle"}`} />
            {' '}{engineStatus.isPaused ? "Resume Engine" : "Pause Engine"}
          </button>
        </div>
      </div>

      {engineStatus.isPaused && (
        <div className="admin-note" style={{ background: 'var(--admin-warning-light)', marginBottom: '16px' }}>
          <i className="bi bi-pause-circle" style={{ marginRight: '8px' }} />
          <strong>Engine paused</strong> — the current round will finish and settle normally against its
          pre-committed crash point; no new round will start after it.
          {engineStatus.reason && <span> Reason: {engineStatus.reason}</span>}
          {engineStatus.pausedBy && <span> (by {engineStatus.pausedBy})</span>}
        </div>
      )}

      {/* Last 50 rounds: staked vs paid out */}
      <div className="admin-card" style={{ marginBottom: '12px' }}>
        <div className="admin-card-body" style={{ padding: '10px 12px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, marginBottom: '6px' }}>
            Last 50 rounds — players staked vs paid out (rounds with no bets hidden)
          </div>
          {historyError && (
            <div style={{ fontSize: '0.66rem', color: 'var(--admin-negative)', marginBottom: '4px' }}>
              Couldn't load rounds: {historyError}
            </div>
          )}
          <RoundsChart rounds={history} />
        </div>
      </div>

      {!round ? (
        <div className="admin-card">
          <div className="admin-card-body" style={{ textAlign: 'center', padding: '60px 20px' }}>
            <i className="bi bi-hourglass-split" style={{ fontSize: '3rem', color: 'var(--admin-muted)', display: 'block', marginBottom: '16px' }} />
            <h3 style={{ color: 'var(--admin-text-secondary)', marginBottom: '8px' }}>
              {engineStatus.isPaused ? "Engine is paused" : "Waiting for the next round"}
            </h3>
            <p style={{ color: 'var(--admin-muted)' }}>
              {engineStatus.isPaused
                ? "No new rounds will start until you resume the engine."
                : "No active round at the moment. Check back shortly."}
            </p>
            {lastRoundSummary && (
              <div style={{ marginTop: '20px', padding: '12px 16px', background: 'var(--admin-panel-subtle)', borderRadius: 'var(--admin-radius)', display: 'inline-block' }}>
                <span style={{ color: 'var(--admin-muted)', fontSize: '0.85rem' }}>
                  Last round #{lastRoundSummary.round_id}: {lastRoundSummary.bet_count} bets, 
                  profit <strong style={{ color: Number(lastRoundSummary.profit) >= 0 ? 'var(--admin-positive)' : 'var(--admin-negative)' }}>
                    {fmt(lastRoundSummary.profit)}
                  </strong>
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Stats Grid */}
          <div className="admin-stat-grid">
            <div className="admin-stat-card tone-accent">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Round</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-hash" />
                </span>
              </div>
              <span className="admin-stat-value">#{round.round_id}</span>
              {lastRoundSummary && (
                <div className="admin-stat-footer">
                  <i className="bi bi-clock-history" /> Previous: #{lastRoundSummary.round_id}
                </div>
              )}
            </div>
            
            <div className="admin-stat-card">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Status</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-circle-fill" style={{ color: round.status === 'active' ? 'var(--admin-positive)' : 'var(--admin-warning)' }} />
                </span>
              </div>
              <span className="admin-stat-value" style={{ fontSize: '1.2rem', textTransform: 'capitalize' }}>
                {round.status}
              </span>
              <div className="admin-stat-footer">
                {round.status === 'active' ? 'Accepting bets' : 'Round in progress'}
              </div>
            </div>
            
            <div className="admin-stat-card tone-warning">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Live Multiplier</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-graph-up-arrow" />
                </span>
              </div>
              <span className="admin-stat-value admin-multiplier">{formatMultiplier(multiplier)}</span>
              <div className="admin-stat-footer">
                <span className="admin-live-dot" style={{ animation: status === "open" ? 'admin-pulse 1.8s cubic-bezier(0.4, 0, 0.6, 1) infinite' : 'none' }} />
                {' '}Live updating
              </div>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Crash Point</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-bullseye" />
                </span>
              </div>
              {canEdit && bettingOpen ? (
                <>
                <input
                  className="admin-stat-value admin-multiplier"
                  type="text"
                  inputMode="decimal"
                  value={crashInput}
                  onChange={(e) => setCrashInput(e.target.value)}
                  placeholder="e.g. 3.10"
                  style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px dashed var(--admin-muted)', outline: 'none' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0 2px' }}>
                  {CRASH_PRESETS.map((p) => {
                    const active = Number(crashInput) === Number(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => pickPreset(p)}
                        style={{
                          fontSize: '0.68rem',
                          lineHeight: 1,
                          padding: '3px 6px',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontWeight: active ? 600 : 400,
                          color: active ? 'var(--admin-accent)' : 'var(--admin-muted)',
                          background: active ? 'var(--admin-accent-light)' : 'transparent',
                          border: `1px solid ${active ? 'var(--admin-accent)' : 'var(--admin-muted)'}`,
                        }}
                      >
                        {p}x
                      </button>
                    );
                  })}
                </div>
                </>
              ) : (
                <span className="admin-stat-value admin-multiplier">
                  {formatMultiplier(round.crash_multiplier ?? crashPoint)}
                </span>
              )}
              <div className="admin-stat-footer">
                {canEdit ? (
                  bettingOpen ? (
                    <>
                      <i className="bi bi-pencil" />{' '}
                      {saveState === "saving" && "Saving…"}
                      {saveState === "saved" && "Saved (DEBUG only)"}
                      {saveState === "invalid" && "Enter a number ≥ 1.00"}
                      {saveState === "error" && (saveError || "Save failed")}
                      {saveState === "idle" && "Editable until betting closes (DEBUG)"}
                    </>
                  ) : (
                    <><i className="bi bi-lock" /> Locked — round started</>
                  )
                ) : (
                  <><i className="bi bi-lock" /> Pre-committed (admin only)</>
                )}
              </div>
            </div>
            
            <div className="admin-stat-card">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Bets This Round</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-dice-5" />
                </span>
              </div>
              <span className="admin-stat-value">{fmtNumber(totals.count)}</span>
              <div className="admin-stat-footer">
                <i className="bi bi-people" /> Active players
              </div>
            </div>
            
            <div className="admin-stat-card">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Total Staked</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-arrow-up-circle" />
                </span>
              </div>
              <span className="admin-stat-value">KES {fmt(totals.staked)}</span>
              <div className="admin-stat-footer">
                <i className="bi bi-cash-stack" /> Total wagered
              </div>
            </div>
            
            <div className="admin-stat-card">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Total Paid Out</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-arrow-down-circle" />
                </span>
              </div>
              <span className="admin-stat-value">KES {fmt(totals.payout)}</span>
              <div className="admin-stat-footer">
                <i className="bi bi-trophy" /> Winnings paid
              </div>
            </div>
            
            <div className="admin-stat-card tone-revenue">
              <div className="admin-stat-header">
                <span className="admin-stat-label">Running Profit</span>
                <span className="admin-stat-icon">
                  <i className="bi bi-graph-up" />
                </span>
              </div>
              <span className="admin-stat-value" style={{ color: Number(totals.profit) >= 0 ? 'var(--admin-positive)' : 'var(--admin-negative)' }}>
                {Number(totals.profit) >= 0 ? '+' : ''}{fmt(totals.profit)}
              </span>
              <div className="admin-stat-footer">
                <i className="bi bi-building" /> House earnings
              </div>
            </div>
          </div>

          {/* Bets Table */}
          <div className="admin-table-container">
            <div className="admin-toolbar">
              <div className="admin-toolbar-count">
                <i className="bi bi-list-ul" /> {bets.length} bets placed
              </div>
            </div>

            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Auto Cashout</th>
                  <th>Possible Payout</th>
                  <th>Cashout Multiplier</th>
                  <th>Payout</th>
                </tr>
              </thead>
              <tbody>
                {bets.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="admin-loading" style={{ border: 'none', boxShadow: 'none' }}>
                        <i className="bi bi-inbox" style={{ fontSize: '2rem', display: 'block', marginBottom: '8px' }} />
                        No bets placed on this round yet
                      </div>
                    </td>
                  </tr>
                ) : (
                  bets.map((b) => {
                    const statusKey = b.status?.toLowerCase() || "";
                    const isActive = statusKey === 'active';
                    const isWon = statusKey === 'won' || statusKey === 'cashed_out';
                    const amount = Number(b.amount || 0);
                    const payout = Number(b.payout || 0);
                    
                    return (
                      <tr key={b.bet_id} style={isActive ? { background: 'var(--admin-accent-light)' } : {}}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <strong>{b.username}</strong>
                            {isActive && (
                              <span className="admin-badge admin-badge-warning" style={{ fontSize: '0.6rem', padding: '1px 6px' }}>
                                <i className="bi bi-clock" /> Active
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={amount > 0 ? "positive" : ""}>
                          KES {fmt(amount)}
                        </td>
                        <td>
                          <span className={`admin-badge ${getBetStatusBadge(b.status)}`}>
                            <i className={`bi ${getBetStatusIcon(b.status)}`} style={{ marginRight: '4px' }} />
                            {b.status}
                            {b.auto ? ' (auto)' : ''}
                          </span>
                        </td>
                        <td>
                          {b.auto_cashout_multiplier ? (
                            <span style={{ fontWeight: '600', color: 'var(--admin-accent)' }}>
                              {formatMultiplier(b.auto_cashout_multiplier)}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--admin-placeholder)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {isActive ? (
                            <span style={{ fontWeight: '600', color: 'var(--admin-warning)' }}>
                              KES {fmt(projectedPayout(b))}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--admin-placeholder)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {b.cashout_multiplier ? (
                            <span style={{ fontWeight: '600', color: 'var(--admin-positive)' }}>
                              {formatMultiplier(b.cashout_multiplier)}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--admin-placeholder)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {payout > 0 ? (
                            <span className="positive">
                              KES {fmt(payout)}
                            </span>
                          ) : isWon ? (
                            <span className="positive">KES {fmt(payout)}</span>
                          ) : (
                            <span style={{ color: 'var(--admin-placeholder)' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Last Round Summary */}
          {lastRoundSummary && (
            <div className="admin-note" style={{ maxWidth: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span>
                  <i className="bi bi-clock-history" style={{ marginRight: '8px' }} />
                  <strong>Last Round #{lastRoundSummary.round_id}</strong>
                </span>
                <span>
                  {lastRoundSummary.bet_count} bets • 
                  Staked: <strong>KES {fmt(lastRoundSummary.staked ?? lastRoundSummary.total_staked)}</strong> • 
                  Paid: <strong>KES {fmt(lastRoundSummary.payout ?? lastRoundSummary.total_payout)}</strong> • 
                  Profit: <strong style={{ color: Number(lastRoundSummary.profit) >= 0 ? 'var(--admin-positive)' : 'var(--admin-negative)' }}>
                    {Number(lastRoundSummary.profit) >= 0 ? '+' : ''}{fmt(lastRoundSummary.profit)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}