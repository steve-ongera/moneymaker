//components/Countdown.jsx
import { useEffect, useState } from "react";

const DEFAULT_TOTAL_SECONDS = 10;

// Parse a server timestamp safely. If it has no timezone designator
// (no "Z" and no +hh:mm / -hh:mm), treat it as UTC instead of letting the
// browser guess the device's local timezone (which differs between devices).
function parseServerTime(value) {
  if (value == null) return NaN;
  if (typeof value === "number") return value;
  let s = String(value).trim().replace(" ", "T");
  const hasTimezone = /(Z|[+-]\d{2}:?\d{2})$/i.test(s);
  if (!hasTimezone) s += "Z";
  return new Date(s).getTime();
}

// `serverTime` is optional. If your round payload includes the server's
// current time, pass it in and the countdown will ignore the device clock.
export default function Countdown({ closesAt, serverTime }) {
  const [remaining, setRemaining] = useState(0);
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (!closesAt) return;

    const target = parseServerTime(closesAt);
    if (Number.isNaN(target)) return;

    // Clock skew between server and this device (0 if serverTime not provided)
    const serverNow = serverTime ? parseServerTime(serverTime) : NaN;
    const skew = Number.isNaN(serverNow) ? 0 : serverNow - Date.now();
    const now = () => Date.now() + skew;

    const initialDiff = Math.max(0, target - now());
    // Use the real window if it's longer than the default, so the bar
    // matches what the user sees (e.g. 13s instead of an assumed 10s).
    const totalTime = Math.max(DEFAULT_TOTAL_SECONDS, initialDiff / 1000);

    const tick = () => {
      const diff = Math.max(0, target - now());
      setRemaining(diff / 1000);

      // Calculate progress percentage for the bar
      const elapsed = totalTime - diff / 1000;
      const pct = Math.min(100, Math.max(0, (elapsed / totalTime) * 100));
      setProgress(pct);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [closesAt, serverTime]);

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