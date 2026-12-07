//components/CashoutButton.jsx
import { useState } from "react";
import { useAviator } from "../hooks/useAviator.js";
import { useWallet } from "../hooks/useWallet.js";

// Display helper only — thousands separators with 2 decimals (1,000.00).
const fmtMoney = (n) =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Same size as the Bet button text. Only very long amounts shrink slightly
// (relative to that size) so they still fit.
function amountFontSize(text) {
  const len = text.length;
  if (len <= 13) return undefined;  // up to 70,000.00 KES -> exactly like the Bet button
  if (len <= 15) return "0.85em";   // 700,000.00 KES
  return "0.72em";
}

// Never let a raw object hit JSX — always coerce to a string first.
function toErrorString(err) {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (err.message && typeof err.message === "string") return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return "Cash-out failed";
  }
}

const styles = {
  section: { width: "100%", minWidth: 0 },
  button: {
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    paddingLeft: "6px",
    paddingRight: "6px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "2px",
  },
  // top line: same text style as the Bet button's first line
  label: { display: "block", lineHeight: 1.15 },
  // bottom line: the amount, same text style as the Bet button's second line
  amount: {
    display: "block",
    maxWidth: "100%",
    lineHeight: 1.15,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  result: {
    minWidth: 0,
    maxWidth: "100%",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
};

export default function CashoutButton() {
  const { round, activeBet, multiplier, cashOutBet } = useAviator();
  const wallet = useWallet();
  const [cashing, setCashing] = useState(false);
  const [error, setError] = useState("");

  const running = round?.status === "RUNNING";
  const estimatedPayout = activeBet ? Number(activeBet.amount) * multiplier : 0;
  const amountText = `${fmtMoney(estimatedPayout)} KES`;

  const handleCashout = async () => {
    setError("");
    setCashing(true);
    try {
      await cashOutBet();
      wallet.refreshWallet();
    } catch (err) {
      setError(toErrorString(err));
    } finally {
      setCashing(false);
    }
  };

  if (activeBet?.status === "CASHED_OUT") {
    return (
      <div className="cashout-result success" style={styles.result}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
        Cashed out at {activeBet.cashout_multiplier}x — +KSh {fmtMoney(activeBet.payout)}
      </div>
    );
  }

  if (activeBet?.status === "LOST") {
    return (
      <div className="cashout-result lost">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="15" y1="9" x2="9" y2="15" />
          <line x1="9" y1="9" x2="15" y2="15" />
        </svg>
        Bet lost
      </div>
    );
  }

  return (
    <div className="cashout-section" style={styles.section}>
      {error && <div className="alert alert-error">{error}</div>}
      <button
        className="btn btn-cashout btn-block"
        style={styles.button}
        onClick={handleCashout}
        disabled={!running || cashing}
      >
        {cashing ? (
          <>
            <span className="spinner spinner-sm" />
            Cashing out...
          </>
        ) : (
          <>
            <span style={styles.label}>CASH OUT</span>
            <span style={{ ...styles.amount, fontSize: amountFontSize(amountText) }}>
              {amountText}
            </span>
          </>
        )}
      </button>
    </div>
  );
}