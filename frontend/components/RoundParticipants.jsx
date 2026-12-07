//components/RoundParticipants.jsx
import { useEffect, useRef, useState } from "react";
import { useAviator } from "../hooks/useAviator.js";

/**
 * MOCK / NO-BACKEND VERSION
 * ─────────────────────────
 * There's no server event for "other players' bets" yet. Once that exists
 * (something like a `bet.joined` / `bet.cashed_out` broadcast in
 * GameContext's handleMessage, mirroring bet.confirmed/cashout.success but
 * for *other* users), this component should stop generating fake players
 * and instead just render off state pushed down from GameContext — same
 * shape as `players` below ({ id, phone, stake, cashout, status }), so the
 * JSX/render part of this file can stay almost untouched. The only thing
 * that needs to be swapped out is the simulation effect block.
 */

const KENYAN_PREFIXES = ["070", "071", "072", "074", "075", "079", "011"];

// crypto.randomUUID() is only available in secure contexts (HTTPS or
// localhost). On a LAN IP like http://192.168.x.x it's undefined, so fall
// back to a simple id generator in that case.
function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function randomPhone() {
  const prefix = KENYAN_PREFIXES[Math.floor(Math.random() * KENYAN_PREFIXES.length)];
  let rest = "";
  for (let i = 0; i < 7; i++) rest += Math.floor(Math.random() * 10);
  return `${prefix}${rest}`; // 10 digits total
}

// 07577xx68x style masking — keep the first 5 and last 2 digits, hide the rest.
function maskPhone(phone) {
  const chars = phone.split("");
  for (let i = 5; i < chars.length - 2; i++) chars[i] = "x";
  return chars.join("");
}

function randomStake() {
  const stakes = [20, 50, 100, 100, 100, 200, 300, 500, 1000, 2000];
  return stakes[Math.floor(Math.random() * stakes.length)];
}

// Skewed so most cashout targets are low (realistic — most people bail early)
// and a few are greedy and ride it out.
function randomTargetMultiplier() {
  const r = Math.random();
  if (r < 0.55) return +(1.1 + Math.random() * 0.9).toFixed(2); // 1.10x–2.00x
  if (r < 0.85) return +(2 + Math.random() * 3).toFixed(2); // 2x–5x
  return +(5 + Math.random() * 15).toFixed(2); // 5x–20x
}

function fmt(n) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Stable colour per player so each avatar keeps its own tint.
function avatarColor(seed) {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return `hsl(${sum % 360} 45% 42%)`;
}

export default function RoundParticipants() {
  const { round, multiplier } = useAviator();
  const [players, setPlayers] = useState([]);

  const joinTimersRef = useRef([]);
  const cashoutPollRef = useRef(null);
  const lastRoundIdRef = useRef(null);
  const multiplierRef = useRef(multiplier);

  const status = round?.status;

  // Keep a ref mirror of the live multiplier so the interval below always
  // reads the current value instead of closing over a stale one from
  // whenever the RUNNING effect first ran.
  useEffect(() => {
    multiplierRef.current = multiplier;
  }, [multiplier]);

  // New round → reset and stagger in a fresh batch of fake joiners during
  // the betting window.
  useEffect(() => {
    if (!round?.round_id || round.round_id === lastRoundIdRef.current) return;
    lastRoundIdRef.current = round.round_id;

    joinTimersRef.current.forEach(clearTimeout);
    joinTimersRef.current = [];
    setPlayers([]);

    const playerCount = 80 + Math.floor(Math.random() * 161); // 80–240 players
    for (let i = 0; i < playerCount; i++) {
      const delay = Math.random() * 8000; // spread joins over ~8s given the larger crowd
      const timer = setTimeout(() => {
        setPlayers((prev) => [
          ...prev,
          {
            id: generateId(),
            phone: maskPhone(randomPhone()),
            stake: randomStake(),
            targetMultiplier: randomTargetMultiplier(),
            cashout: null,
            status: "joined", // joined | cashed_out | lost
          },
        ]);
      }, delay);
      joinTimersRef.current.push(timer);
    }

    return () => {
      joinTimersRef.current.forEach(clearTimeout);
      joinTimersRef.current = [];
    };
  }, [round?.round_id]);

  // While RUNNING, poll the live multiplier and cash out anyone whose
  // personal target has been hit. Polling (rather than reacting to every
  // multiplier tick) keeps this cheap since multiplier updates via rAF.
  useEffect(() => {
    if (status !== "RUNNING") {
      if (cashoutPollRef.current) clearInterval(cashoutPollRef.current);
      return;
    }

    cashoutPollRef.current = setInterval(() => {
      const currentMultiplier = multiplierRef.current;
      setPlayers((prev) =>
        prev.map((p) => {
          if (p.status !== "joined") return p;
          if (currentMultiplier >= p.targetMultiplier) {
            return {
              ...p,
              status: "cashed_out",
              cashout: +(p.stake * p.targetMultiplier).toFixed(2),
            };
          }
          return p;
        })
      );
    }, 250);

    return () => {
      if (cashoutPollRef.current) clearInterval(cashoutPollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Crash → anyone still "joined" lost their stake.
  useEffect(() => {
    if (status !== "CRASHED") return;
    setPlayers((prev) => prev.map((p) => (p.status === "joined" ? { ...p, status: "lost" } : p)));
  }, [status]);

  useEffect(() => {
    return () => {
      joinTimersRef.current.forEach(clearTimeout);
      if (cashoutPollRef.current) clearInterval(cashoutPollRef.current);
    };
  }, []);

  const cashedOutCount = players.filter((p) => p.status === "cashed_out").length;
  const totalWin = players.reduce((sum, p) => sum + (p.cashout || 0), 0);
  const progress = players.length ? (cashedOutCount / players.length) * 100 : 0;

  return (
    <div className="round-participants">
      <div className="participants-tabs">
        <span className="participants-tab">All Bets</span>
      </div>

      <div className="participants-summary">
        <div className="participants-summary-row">
          <span className="participants-summary-count">
            {cashedOutCount}/{players.length} <small>Bets</small>
          </span>
          <span className="participants-summary-win">
            <strong>{fmt(totalWin)}</strong>
            <small>Total win KES</small>
          </span>
        </div>
        <div className="participants-progress">
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="participants-cols">
        <span>Player</span>
        <span>Bet KES</span>
        <span>X</span>
        <span>Win KES</span>
      </div>

      <div className="round-participants-list">
        {players.length === 0 && <div className="round-participants-empty">Waiting for players to join…</div>}

        {players.map((p) => (
          <div key={p.id} className={`round-participant round-participant-${p.status}`}>
            <span className="round-participant-phone">
              <span className="participant-avatar" style={{ background: avatarColor(p.phone) }}>
                <i className="bi bi-person-fill" />
              </span>
              {p.phone}
            </span>
            <span className="round-participant-stake">{fmt(p.stake)}</span>
            <span className="round-participant-mult">
              {p.status === "cashed_out" ? `${p.targetMultiplier.toFixed(2)}x` : ""}
            </span>
            <span className="round-participant-cashout">
              {p.status === "cashed_out" ? fmt(p.cashout) : ""}
            </span>
          </div>
        ))}
      </div>

      <div className="participants-footer">
        <i className="bi bi-shield-check" /> Provably Fair Game
      </div>
    </div>
  );
}