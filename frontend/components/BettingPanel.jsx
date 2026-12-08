//components/BettingPanel.jsx
import { useState } from "react";
import { useAviator } from "../hooks/useAviator.js";
import { useWallet } from "../hooks/useWallet.js";
import CashoutButton from "./CashoutButton.jsx";

const QUICK_AMOUNTS = [50, 100, 500, 1000];
const MIN_BET = 10;
const MAX_BET = 50000; // keep in sync with AVIATOR_MAX_BET in settings.py

// Display helpers only — state and API calls keep using plain digits.
const fmt = (n) => Number(n).toLocaleString("en-US");
const fmtMoney = (n) =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The API can return errors as strings, arrays or nested objects (e.g. { amount: ["..."] }).
// React cannot render objects, so always flatten to a plain string first.
function toErrorString(err) {
  const m = err?.message ?? err;
  if (!m) return "Bet failed";
  if (typeof m === "string") return m;
  if (Array.isArray(m)) return m.map(toErrorString).join(" ");
  if (typeof m === "object") return Object.values(m).map(toErrorString).join(" ");
  return String(m);
}

export default function BettingPanel() {
  const { round, activeBet, placeBet, connectionStatus } = useAviator();
  const wallet = useWallet();

  // Kept as text so the field can be cleared completely and retyped (e.g. 20, 11).
  // The minimum is enforced on the BET button and when leaving the field.
  const [amountInput, setAmountInput] = useState("100");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");

  const amount = parseInt(amountInput, 10) || 0;
  const amountValid = amount >= MIN_BET;

  // CHANGED: bets are only possible while the round is in its betting window
  // AND we have a live socket (otherwise our view of the round may be stale).
  const connected = connectionStatus === "connected";
  const roundRunning = round?.status === "RUNNING";
  const bettingOpen = connected && round?.status === "BETTING_OPEN";
  const hasActiveBet = activeBet && activeBet.status === "ACTIVE";

  const adjust = (delta) => setAmountInput(String(Math.max(MIN_BET, amount + delta)));

  const handleBet = async () => {
    setError("");
    if (!bettingOpen) return; // CHANGED: belt-and-suspenders, the server refuses too
    if (amount > MAX_BET) {
      setError(`Maximum bet is KSh ${fmt(MAX_BET)}.`);
      return;
    }
    setPlacing(true); // immediate UI feedback — "Placing bet..."
    try {
      await placeBet(String(amount));
      wallet.refreshWallet();
    } catch (err) {
      setError(toErrorString(err));
    } finally {
      setPlacing(false);
    }
  };

  // CHANGED: clearer hint about why betting is unavailable
  let hint = "Betting opens with the next round.";
  if (!connected) hint = "Reconnecting to the live game...";
  else if (roundRunning) hint = "Round in progress. You can bet in the next round.";

  return (
    <div className="betting-panel">
      {error && <div className="alert alert-error">{error}</div>}

      <div className="bet-panel-row">
        <div className="bet-controls">
          {/* Amount controls are never locked, so the stake can be adjusted
              while a round is running and is ready for the next one. */}
          <div className="amount-control">
            <button
              type="button"
              className="amount-control-btn"
              onClick={() => adjust(-10)}
              aria-label="Decrease amount"
            >
              −
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={amountInput ? fmt(amountInput) : ""}
              onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ""))}
              onBlur={() => {
                if (!amountValid) setAmountInput(String(MIN_BET));
              }}
            />
            <button
              type="button"
              className="amount-control-btn"
              onClick={() => adjust(10)}
              aria-label="Increase amount"
            >
              +
            </button>
          </div>

          <div className="quick-amounts">
            {QUICK_AMOUNTS.map((a) => (
              <button
                key={a}
                type="button"
                className={`btn btn-chip${amount === a ? " active" : ""}`}
                onClick={() => setAmountInput(String(a))}
              >
                {fmt(a)}
              </button>
            ))}
          </div>
        </div>

        <div className="bet-action">
          {hasActiveBet ? (
            <CashoutButton />
          ) : (
            <button
              type="button"
              className="btn btn-bet btn-block"
              onClick={handleBet}
              disabled={!bettingOpen || placing || !amountValid}
            >
              {placing ? (
                "Placing bet..."
              ) : (
                <>
                  <span>Bet</span>
                  <span>{fmtMoney(amount)} KES</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {!bettingOpen && !hasActiveBet && <p className="betting-panel-hint">{hint}</p>}
    </div>
  );
}