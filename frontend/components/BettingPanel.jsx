//components/BettingPanel.jsx
import { useState } from "react";
import { useAviator } from "../hooks/useAviator.js";
import { useWallet } from "../hooks/useWallet.js";
import CashoutButton from "./CashoutButton.jsx";

const QUICK_AMOUNTS = [50, 100, 500, 1000];
const MIN_BET = 10;

export default function BettingPanel() {
  const { round, activeBet, placeBet } = useAviator();
  const wallet = useWallet();

  // Kept as text so the field can be cleared completely and retyped (e.g. 20, 11).
  // The minimum is enforced on the BET button and when leaving the field.
  const [amountInput, setAmountInput] = useState("100");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");

  const amount = parseInt(amountInput, 10) || 0;
  const amountValid = amount >= MIN_BET;

  const bettingOpen = round?.status === "BETTING_OPEN";
  const hasActiveBet = activeBet && activeBet.status === "ACTIVE";

  const adjust = (delta) => setAmountInput(String(Math.max(MIN_BET, amount + delta)));

  const handleBet = async () => {
    setError("");
    setPlacing(true); // immediate UI feedback — "Placing bet..."
    try {
      await placeBet(String(amount));
      wallet.refreshWallet();
    } catch (err) {
      setError(err.message || "Bet failed");
    } finally {
      setPlacing(false);
    }
  };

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
              type="number"
              value={amountInput}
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
                {a}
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
                  <span>{amount.toFixed(2)} KES</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {!bettingOpen && !hasActiveBet && (
        <p className="betting-panel-hint">Betting opens with the next round.</p>
      )}
    </div>
  );
}