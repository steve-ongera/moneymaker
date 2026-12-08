//components/Countdown.jsx
import { useContext, useEffect, useRef, useState } from "react";
import { GameContext } from "../context/GameContext.jsx";

const DEFAULT_TOTAL_SECONDS = 10;

export default function Countdown({ closesAt }) {
  const game = useContext(GameContext);
  const opensAt = game?.round?.betting_opens_at;

  // Offset between the server clock and this device's clock. Kept in a ref
  // so the ticking interval always reads the latest value without restarting.
  const offsetRef = useRef(0);
  offsetRef.current = game?.serverOffsetMs ?? 0;

  const [remaining, setRemaining] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!closesAt) return;
    const target = new Date(closesAt).getTime();
    if (Number.isNaN(target)) return;

    // Server-accurate "now", independent of how wrong the device clock is.
    const now = () => Date.now() + offsetRef.current;

    // Total window: use the real open->close span when we have it (REST sync),
    // otherwise fall back to what we first see remaining. It only ever grows,
    // so the bar can't overshoot if the first reading was a partial window.
    let total = DEFAULT_TOTAL_SECONDS;
    const opens = opensAt ? new Date(opensAt).getTime() : NaN;
    if (!Number.isNaN(opens) && target > opens) {
      total = (target - opens) / 1000;
    } else {
      total = Math.max(DEFAULT_TOTAL_SECONDS, Math.max(0, target - now()) / 1000);
    }

    const tick = () => {
      const diff = Math.max(0, target - now()) / 1000;
      if (diff > total) total = diff;
      setRemaining(diff);

      // Calculate progress percentage for the bar
      const elapsed = total - diff;
      const pct = Math.min(100, Math.max(0, (elapsed / total) * 100));
      setProgress(pct);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [closesAt, opensAt]);

  if (!closesAt) return null;

  return (
    <div className="countdown">
      <div className="countdown-content">
        <span className="countdown-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 6 12 12 16 14"/>
          </svg>
        </span>
        <span className="countdown-label">Betting closes in</span>
        <span className="countdown-number">{remaining.toFixed(1)}s</span>
      </div>
      <div className="countdown-bar-wrapper">
        <div
          className="countdown-bar"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}