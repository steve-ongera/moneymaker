//components/AviatorGame.jsx
import { useAviator } from "../hooks/useAviator.js";
import Plane from "./Plane.jsx";
import Multiplier from "./Multiplier.jsx";
import Countdown from "./Countdown.jsx";
import CrashAnimation from "./CrashAnimation.jsx";
import BettingPanel from "./BettingPanel.jsx";
import LiveBets from "./LiveBets.jsx";
import GameHistory from "./GameHistory.jsx";
import Notification from "./Notification.jsx";
import RoundParticipants from "./RoundParticipants.jsx";

const STATUS_LABEL = {
  WAITING: "Get ready...",
  BETTING_OPEN: "Place your bets",
  RUNNING: "Flying...",
  CRASHED: "Crashed!",
  SETTLED: "Round settled",
};

const CONNECTION_LABEL = {
  connected: "Live",
  connecting: "Connecting...",
  disconnected: "Reconnecting...",
};

export default function AviatorGame() {
  const { round, multiplier, connectionStatus, lastCrash, activeBet, liveReady } = useAviator();

  // CHANGED: don't show the game until the first live snapshot has arrived,
  // so the player never sees (or acts on) a stale or half-loaded round.
  if (!liveReady) {
    return (
      <div
        className="aviator-game"
        style={{
          minHeight: "60vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          textAlign: "center",
        }}
      >
        <div className="connection-badge">
          <span className={`dot dot-${connectionStatus}`} />
          {CONNECTION_LABEL[connectionStatus] || "Connecting..."}
        </div>
        <p>Connecting to the live game...</p>
      </div>
    );
  }

  const status = round?.status;
  const crashed = status === "CRASHED";
  const running = status === "RUNNING";
  const isBettingOpen = status === "BETTING_OPEN";

  // Belt-and-suspenders on top of the GameContext fix: once crashed, the
  // display is driven ONLY by lastCrash (set once, straight from the server
  // message, never touched again) — never by the live `multiplier` state.
  // That way this component structurally cannot show a stale/overwritten
  // value on the crash screen, even if some other race slips a stray update
  // into `multiplier` in the future.
  const displayMultiplier = crashed ? (lastCrash ?? multiplier) : multiplier;

  return (
    <div className="aviator-game">
      <Notification />

      {/* Right column on desktop: history strip, stage, bet panel */}
      <div className="game-main">
        <div className="game-stage-header">
          <div className="connection-badge">
            <span className={`dot dot-${connectionStatus}`} />
            {CONNECTION_LABEL[connectionStatus] || "Reconnecting..."}
          </div>
          <div className="game-history-wrapper">
            <GameHistory />
          </div>
        </div>

        <div className="game-stage">
          {/* UI only: no status text over the plane while flying */}
          {!running && (
            <div className="game-status-label">{STATUS_LABEL[status] || "Loading..."}</div>
          )}

          <div className="game-stage-grid" aria-hidden="true" />

          <Multiplier value={displayMultiplier} status={status} />

          <Plane multiplier={displayMultiplier} crashed={crashed} running={running} />
          <CrashAnimation crashed={crashed} crashMultiplier={lastCrash} />

          {/* Countdown - centralized in the middle of the stage */}
          {isBettingOpen && (
            <div className="countdown-wrapper">
              <Countdown closesAt={round?.betting_closes_at} />
            </div>
          )}
        </div>

        <div className="betting-panel-wrap">
          <BettingPanel />
        </div>
      </div>

      {/* Left column on desktop, below the bet panel on phones.
          Mock, no backend yet — see RoundParticipants.jsx for swap notes */}
      <aside className="game-left">
        {activeBet && <LiveBets />}
        <RoundParticipants />
      </aside>
    </div>
  );
}