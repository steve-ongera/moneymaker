//context/GameContext.jsx
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import * as api from "../services/api.js";
import { AuthContext } from "./AuthContext.jsx";
import { WalletContext } from "./WalletContext.jsx";
import { useServerTime } from "../hooks/useServerTime.js";
import { useWebSocket } from "../hooks/useWebSocket.js";

export const GameContext = createContext(null);

// Keep in sync with settings.AVIATOR_GROWTH_RATE on the server. Only used to
// smooth the animation between broadcasts; payouts always use the server value.
const GROWTH_RATE = 0.08;
// Never animate further than this past the last authoritative update. The
// engine broadcasts ~10x/sec, so anything beyond this means we lost the feed.
const MAX_EXTRAPOLATION_SECONDS = 0.3;
// No server message for this long while RUNNING => connection is stale.
const STALE_AFTER_SECONDS = 1.5;

// crypto.randomUUID() is only available in secure contexts (HTTPS or
// localhost). On a LAN IP like http://192.168.x.x it's undefined, so fall
// back to a simple id generator in that case.
function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function extrapolate(anchorMultiplier, dtSeconds) {
  return Math.floor(anchorMultiplier * Math.exp(GROWTH_RATE * dtSeconds) * 100) / 100;
}

// CHANGED: the REST API names the bet id `id`, the WebSocket snapshot names it
// `bet_id`. Accept either, otherwise a state.sync wipes the id and the
// cash-out button silently does nothing.
function normalizeActiveBet(bet) {
  if (!bet) return null;
  return { ...bet, bet_id: bet.bet_id ?? bet.id };
}

export function GameProvider({ children }) {
  const auth = useContext(AuthContext);
  const wallet = useContext(WalletContext);
  const { syncFromServerTime, offsetMs } = useServerTime();

  // Keep the latest wallet in a ref so callbacks below stay referentially
  // stable. Depending on `wallet` directly re-created syncFromRest on every
  // balance change, which re-ran the REST sync effect again and again.
  const walletRef = useRef(wallet);
  walletRef.current = wallet;

  const [round, setRound] = useState(null); // { round_id, status, ... }
  const [multiplier, setMultiplier] = useState(1.0);
  const [activeBet, setActiveBet] = useState(null);
  const [recentRounds, setRecentRounds] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [lastCrash, setLastCrash] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isStale, setIsStale] = useState(false);
  const [liveReady, setLiveReady] = useState(false); // CHANGED: true once the first live WS snapshot arrived

  const anchorRef = useRef(null); // { multiplier, receivedAt } — last authoritative value
  const rafRef = useRef(null); // in-flight interpolation frame, so we can kill it synchronously
  const statusRef = useRef(null); // mirrors round?.status for synchronous reads inside tick()
  const staleRef = useRef(false);
  const cashingOutRef = useRef(false);

  useEffect(() => {
    statusRef.current = round?.status;
  }, [round?.status]);

  // CHANGED: forget "live" when the player signs out, so the next login waits again.
  useEffect(() => {
    if (!auth?.isAuthenticated) setLiveReady(false);
  }, [auth?.isAuthenticated]);

  const cancelFrame = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const pushNotification = useCallback((notification) => {
    const id = generateId();
    setNotifications((prev) => [...prev, { id, ...notification }]);
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }, 5000);
  }, []);

  const handleMessage = useCallback(
    (msg) => {
      if (msg.server_time) syncFromServerTime(msg.server_time);

      // Any frame from the server proves the feed is alive.
      if (staleRef.current) {
        staleRef.current = false;
        setIsStale(false);
      }

      switch (msg.type) {
        case "state.sync": {
          setRound(msg.round);
          setActiveBet(normalizeActiveBet(msg.active_bet)); // CHANGED
          if (msg.wallet_balance) walletRef.current?.setBalanceFromServer(msg.wallet_balance);
          // Re-anchor on the next multiplier.update (arrives within ~100ms).
          anchorRef.current = null;
          setLiveReady(true); // CHANGED
          break;
        }

        case "round.started": {
          cancelFrame();
          anchorRef.current = null;
          setIsPaused(false);
          setRound({
            round_id: msg.round_id,
            status: "BETTING_OPEN",
            server_seed_hash: msg.server_seed_hash,
            client_seed: msg.client_seed,
            nonce: msg.nonce,
            betting_closes_at: msg.betting_closes_at,
          });
          setMultiplier(1.0);
          setActiveBet(null);
          setLastCrash(null);
          break;
        }

        case "round.running": {
          anchorRef.current = { multiplier: 1.0, receivedAt: performance.now() };
          setRound((prev) => (prev ? { ...prev, status: "RUNNING" } : prev));
          break;
        }

        case "multiplier.update": {
          const value = parseFloat(msg.multiplier);
          anchorRef.current = { multiplier: value, receivedAt: performance.now() };
          setIsPaused(false);
          setMultiplier(value);
          // CHANGED: a multiplier tick proves the round is running, even if we
          // missed `round.running` (e.g. we joined mid-round). Without this the
          // UI could keep showing BETTING_OPEN and offer a bet on a live round.
          setRound((prev) =>
            prev && (prev.status === "BETTING_OPEN" || prev.status === "WAITING")
              ? { ...prev, status: "RUNNING" }
              : prev
          );
          break;
        }

        case "multiplier.frozen": {
          // Engine is paused mid-round: the server multiplier is frozen, so
          // the animation must freeze too.
          anchorRef.current = null;
          setIsPaused(true);
          setMultiplier(parseFloat(msg.multiplier));
          break;
        }

        case "engine.paused": {
          anchorRef.current = null;
          setIsPaused(true);
          break;
        }

        case "engine.resumed": {
          // The next multiplier.update re-anchors the animation.
          setIsPaused(false);
          break;
        }

        case "round.crashed": {
          // Kill any in-flight interpolation frame immediately, before React
          // commits, so a queued tick can't overwrite the frozen crash value.
          cancelFrame();
          anchorRef.current = null;
          const crashValue = parseFloat(msg.crash_multiplier);
          setRound((prev) => (prev ? { ...prev, status: "CRASHED" } : prev));
          setMultiplier(crashValue);
          setLastCrash(crashValue);
          setActiveBet((prev) => (prev && prev.status === "ACTIVE" ? { ...prev, status: "LOST" } : prev));
          setRecentRounds((prev) => {
            const alreadyThere = prev.some((r) => r.round_id === msg.round_id);
            if (alreadyThere) return prev;
            return [{ round_id: msg.round_id, crash_multiplier: msg.crash_multiplier }, ...prev].slice(0, 50);
          });
          pushNotification({ kind: "crash", text: `Crashed at ${msg.crash_multiplier}x` });
          break;
        }

        case "round.settled": {
          setRound((prev) => (prev ? { ...prev, status: "SETTLED" } : prev));
          break;
        }

        case "bet.confirmed": {
          setActiveBet({ bet_id: msg.bet_id, amount: msg.amount, status: "ACTIVE" });
          walletRef.current?.setBalanceFromServer(msg.balance);
          pushNotification({ kind: "success", text: `Bet placed: ${msg.amount}` });
          break;
        }

        case "bet.rejected": {
          pushNotification({ kind: "error", text: msg.reason || "Bet rejected" });
          break;
        }

        case "cashout.success": {
          setActiveBet((prev) =>
            prev ? { ...prev, status: "CASHED_OUT", cashout_multiplier: msg.multiplier, payout: msg.payout } : prev
          );
          walletRef.current?.setBalanceFromServer(msg.balance);
          pushNotification({ kind: "success", text: `Cashed out at ${msg.multiplier}x — +${msg.payout}` });
          break;
        }

        case "cashout.failed": {
          // Trust the server's view of the bet. Previously this forced the bet
          // back to ACTIVE, which re-enabled the button on bets that were
          // already LOST or CASHED_OUT and caused endless 409s.
          setActiveBet((prev) => (prev ? { ...prev, status: msg.bet_status || prev.status } : prev));
          pushNotification({ kind: "error", text: msg.reason || "Cash-out failed" });
          break;
        }

        default:
          break;
      }
    },
    [syncFromServerTime, pushNotification]
  );

  const ws = useWebSocket(handleMessage, !!auth?.isAuthenticated);

  // Smooth the animation between authoritative broadcasts. It extrapolates
  // from the last server value for at most MAX_EXTRAPOLATION_SECONDS, so if
  // updates stop (dropped socket, server crash) the number freezes instead of
  // running on and showing a round that is already over.
  useEffect(() => {
    if (round?.status !== "RUNNING") return;

    const tick = () => {
      if (statusRef.current !== "RUNNING") return;

      const anchor = anchorRef.current;
      if (anchor) {
        const sinceUpdate = (performance.now() - anchor.receivedAt) / 1000;
        if (sinceUpdate > STALE_AFTER_SECONDS && !staleRef.current) {
          staleRef.current = true;
          setIsStale(true);
        }
        const dt = Math.min(sinceUpdate, MAX_EXTRAPOLATION_SECONDS);
        setMultiplier(extrapolate(anchor.multiplier, dt));
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return cancelFrame;
  }, [round?.status]);

  // Initial load + reconnect resync via REST (covers the gap before the WS opens).
  const syncFromRest = useCallback(async () => {
    if (!auth?.isAuthenticated) return;
    try {
      const data = await api.getCurrentRound();
      syncFromServerTime(data.server_time);
      setRound(data.round);
      setActiveBet(normalizeActiveBet(data.active_bet)); // CHANGED
      if (data.wallet_balance) walletRef.current?.setBalanceFromServer(data.wallet_balance);
      anchorRef.current = null; // next multiplier.update re-anchors
    } catch {
      // ignore — WS state.sync will follow shortly after connecting
    }
  }, [auth?.isAuthenticated, syncFromServerTime]);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api.getGameHistory();
      setRecentRounds(data);
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    syncFromRest();
    loadHistory();
  }, [syncFromRest, loadHistory]);

  // Whenever the socket (re)connects, resync from the server so any rounds,
  // crashes or cash-outs missed while it was down are reflected.
  const prevWsStatusRef = useRef(ws.status);
  useEffect(() => {
    if (ws.status === "connected" && prevWsStatusRef.current !== "connected") {
      syncFromRest();
      loadHistory();
    }
    prevWsStatusRef.current = ws.status;
  }, [ws.status, syncFromRest, loadHistory]);

  // Bet / cash-out actions — optimistic UI handled by the calling component;
  // this just wraps the REST calls with request IDs for idempotency.
  const placeBet = useCallback(async (amount, autoCashoutMultiplier) => {
    const requestId = generateId();
    const bet = await api.placeBet({ amount, requestId, autoCashoutMultiplier });
    setActiveBet({ bet_id: bet.id, amount: bet.amount, status: bet.status });
    return bet;
  }, []);

  const cashOutBet = useCallback(async () => {
    // Only a live bet can be cashed out, and only one request at a time.
    if (!activeBet?.bet_id || activeBet.status !== "ACTIVE") return;
    if (cashingOutRef.current) return;
    cashingOutRef.current = true;

    const requestId = generateId();
    try {
      const bet = await api.cashOut({ betId: activeBet.bet_id, requestId });
      setActiveBet((prev) => ({
        ...prev,
        status: bet.status,
        cashout_multiplier: bet.cashout_multiplier,
        payout: bet.payout,
      }));
      // Refresh the balance over REST too, in case the WS event is missed.
      api
        .getWallet()
        .then((w) => walletRef.current?.setBalanceFromServer(w.balance))
        .catch(() => {});
      return bet;
    } catch (err) {
      // A 409 means our picture of the round/bet is stale — fix it from the server.
      if (err?.status === 409) syncFromRest();
      throw err;
    } finally {
      cashingOutRef.current = false;
    }
  }, [activeBet, syncFromRest]);

  return (
    <GameContext.Provider
      value={{
        connectionStatus: ws.status,
        liveReady, // CHANGED
        isPaused,
        isStale,
        round,
        multiplier,
        activeBet,
        recentRounds,
        notifications,
        lastCrash,
        serverOffsetMs: offsetMs, // server clock minus device clock
        placeBet,
        cashOutBet,
        refreshHistory: loadHistory,
        requestStateSync: ws.requestStateSync,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}