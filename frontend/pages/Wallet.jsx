//pages/Wallet.jsx
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import WalletBalance from "../components/WalletBalance.jsx";
import { useWallet } from "../context/WalletContext.jsx";

const QUICK_AMOUNTS = [100, 250, 500, 1000];
const MIN_DEPOSIT = 10;
const MIN_WITHDRAWAL = 100;
const MAX_WITHDRAWAL = 70000; // per withdrawal — keep in sync with MAX_WITHDRAWAL_AMOUNT on the server
const DAILY_WITHDRAWAL_LIMIT = 100000; // per rolling 24h — enforced by the server

const TABS = [
  { id: "deposit", label: "Deposit" },
  { id: "withdraw", label: "Withdraw" },
];

/* ---------------- Inline styles ---------------- */

const s = {
  page: {
    maxWidth: 560,
    margin: "0 auto",
    padding: "8px 0 32px",
  },
  title: {
    margin: "0 0 16px",
    fontSize: "1.6rem",
    fontWeight: 700,
    color: "var(--text-primary)",
  },
  card: {
    background: "var(--bg-panel)",
    border: "1px solid var(--border-subtle)",
    borderRadius: 12,
    marginBottom: 16,
    overflow: "hidden",
  },
  balanceBox: {
    padding: 20,
  },

  // success toast
  toast: {
    position: "fixed",
    top: 16,
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 1000,
    width: "min(92vw, 440px)",
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "12px 14px",
    background: "var(--green-tint)",
    color: "var(--green)",
    border: "1px solid rgba(34, 197, 94, 0.45)",
    borderRadius: 12,
    boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
    fontSize: "0.9rem",
    fontWeight: 600,
    boxSizing: "border-box",
  },
  toastText: { flex: 1, minWidth: 0, overflowWrap: "anywhere" },
  toastClose: {
    background: "transparent",
    border: "none",
    color: "inherit",
    fontSize: "1.2rem",
    lineHeight: 1,
    cursor: "pointer",
    padding: 2,
  },

  // tabs
  tabList: {
    display: "flex",
    borderBottom: "1px solid var(--border-subtle)",
  },
  tab: (active) => ({
    flex: 1,
    padding: "14px 12px",
    background: active ? "rgba(255, 255, 255, 0.04)" : "transparent",
    border: "none",
    borderBottom: `3px solid ${active ? "var(--brand-2)" : "transparent"}`,
    marginBottom: -1,
    color: active ? "var(--text-primary)" : "var(--text-dim)",
    fontSize: "0.95rem",
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
  }),
  panel: {
    padding: 20,
  },

  // form
  field: {
    marginBottom: 16,
  },
  label: {
    display: "block",
    marginBottom: 6,
    fontSize: "0.85rem",
    fontWeight: 600,
    color: "var(--text-secondary)",
  },
  input: (focused) => ({
    display: "block",
    width: "100%",
    height: 46,
    padding: "0 14px",
    background: "var(--bg-input)",
    border: `1px solid ${focused ? "var(--brand-2)" : "var(--border)"}`,
    boxShadow: focused ? "0 0 0 3px rgba(234, 93, 11, 0.18)" : "none",
    borderRadius: 10,
    color: "var(--text-primary)",
    fontSize: "1rem",
    outline: "none",
    boxSizing: "border-box",
  }),
  hint: {
    margin: "6px 0 0",
    fontSize: "0.8rem",
    color: "var(--text-dim)",
  },
  quickGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(76px, 1fr))",
    gap: 8,
    marginTop: 10,
  },
  quickBtn: (active) => ({
    height: 38,
    background: active ? "rgba(234, 93, 11, 0.16)" : "var(--bg-panel-alt)",
    border: `1px solid ${active ? "var(--brand-2)" : "var(--border-subtle)"}`,
    borderRadius: 10,
    color: active ? "var(--text-primary)" : "var(--text-secondary)",
    fontSize: "0.85rem",
    fontWeight: 600,
    cursor: "pointer",
  }),
  submit: (disabled) => ({
    display: "block",
    width: "100%",
    height: 48,
    marginTop: 8,
    background: "var(--brand-gradient)",
    border: "none",
    borderRadius: 10,
    color: "#ffffff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  }),

  // messages
  message: (kind) => {
    const map = {
      error: ["var(--red-tint)", "var(--red)", "rgba(239, 68, 68, 0.3)"],
      pending: ["var(--blue-chip-tint)", "var(--blue-chip)", "rgba(79, 142, 247, 0.3)"],
      success: ["var(--green-tint)", "var(--green)", "rgba(34, 197, 94, 0.3)"],
      warning: ["var(--gold-tint)", "var(--gold)", "rgba(255, 181, 71, 0.3)"],
    };
    const [bg, color, border] = map[kind] || map.pending;
    return {
      margin: "0 0 16px",
      padding: "10px 14px",
      background: bg,
      color,
      border: `1px solid ${border}`,
      borderRadius: 10,
      fontSize: "0.875rem",
    };
  },
};

const statusKind = (status) => {
  if (status === "FAILED") return "error";
  if (status === "TIMEOUT") return "warning";
  return "pending";
};

export default function Wallet() {
  const wallet = useWallet();
  const [searchParams, setSearchParams] = useSearchParams();
  const [amount, setAmount] = useState(500);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [error, setError] = useState("");
  const [focused, setFocused] = useState("");

  // The active tab lives in the URL (/wallet?tab=withdraw) so the navbar can link straight to it.
  const tab = searchParams.get("tab") === "withdraw" ? "withdraw" : "deposit";
  const isDeposit = tab === "deposit";
  const busy = Boolean(wallet.isProcessingDeposit);

  const switchTab = (id) => {
    setSearchParams({ tab: id }, { replace: true });
    setError("");
  };

  const handleDeposit = async () => {
    if (!phoneNumber || phoneNumber.length < 10) {
      setError("Please enter a valid phone number.");
      return;
    }
    if (amount < MIN_DEPOSIT) {
      setError(`Minimum deposit is KSh ${MIN_DEPOSIT}.`);
      return;
    }
    setError("");
    try {
      await wallet.initiateDeposit({ phoneNumber, amount });
    } catch (err) {
      console.error("Deposit error:", err);
    }
  };

  const handleWithdrawal = async () => {
    if (amount < MIN_WITHDRAWAL) {
      setError(`Minimum withdrawal is KSh ${MIN_WITHDRAWAL}.`);
      return;
    }
    if (amount > MAX_WITHDRAWAL) {
      setError(`Maximum withdrawal is KSh ${MAX_WITHDRAWAL.toLocaleString()} per transaction.`);
      return;
    }
    if (amount > parseFloat(wallet.balance)) {
      setError("Insufficient balance.");
      return;
    }
    setError("");
    try {
      await wallet.initiateWithdrawal({ amount });
    } catch (err) {
      // The failure message is shown through wallet.depositStatus.
      console.error("Withdrawal error:", err);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    return isDeposit ? handleDeposit() : handleWithdrawal();
  };

  // Only show the status that belongs to this tab. Success is shown by the pop-up only.
  const status =
    wallet.depositStatus?.action === tab && wallet.depositStatus.status !== "COMPLETED"
      ? wallet.depositStatus
      : null;

  return (
    <div style={s.page}>
      {wallet.notice && (
        <div key={wallet.notice.id} style={s.toast} role="status" aria-live="polite">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          <span style={s.toastText}>{wallet.notice.text}</span>
          <button type="button" style={s.toastClose} onClick={wallet.dismissNotice} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <h1 style={s.title}>Wallet</h1>

      {/* Balance */}
      <div style={{ ...s.card, ...s.balanceBox }}>
        <WalletBalance />
      </div>

      {/* Deposit / Withdraw */}
      <div style={s.card}>
        <div style={s.tabList} role="tablist" aria-label="Wallet actions">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="wallet-panel"
              style={s.tab(tab === t.id)}
              onClick={() => switchTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form
          id="wallet-panel"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          style={s.panel}
          onSubmit={handleSubmit}
          noValidate
        >
          {error && <p style={s.message("error")} role="alert">{error}</p>}

          {status?.message && (
            <p style={s.message(statusKind(status.status))} role="status">
              {status.message}
            </p>
          )}

          {isDeposit && (
            <div style={s.field}>
              <label htmlFor="wallet-phone" style={s.label}>M-Pesa phone number</label>
              <input
                id="wallet-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0712345678"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                onFocus={() => setFocused("phone")}
                onBlur={() => setFocused("")}
                style={s.input(focused === "phone")}
              />
              <p style={s.hint}>You will get an M-Pesa prompt on this number.</p>
            </div>
          )}

          <div style={s.field}>
            <label htmlFor="wallet-amount" style={s.label}>Amount (KSh)</label>
            <input
              id="wallet-amount"
              type="number"
              inputMode="numeric"
              min={isDeposit ? MIN_DEPOSIT : MIN_WITHDRAWAL}
              max={isDeposit ? undefined : MAX_WITHDRAWAL}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              onFocus={() => setFocused("amount")}
              onBlur={() => setFocused("")}
              style={s.input(focused === "amount")}
            />
            <p style={s.hint}>
              {isDeposit
                ? `Minimum deposit is KSh ${MIN_DEPOSIT}.`
                : `Minimum KSh ${MIN_WITHDRAWAL.toLocaleString()} and maximum KSh ${MAX_WITHDRAWAL.toLocaleString()} per withdrawal. Daily limit: KSh ${DAILY_WITHDRAWAL_LIMIT.toLocaleString()} per 24 hours.`}
            </p>

            <div style={s.quickGrid}>
              {QUICK_AMOUNTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  style={s.quickBtn(amount === q)}
                  onClick={() => setAmount(q)}
                >
                  {q.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <button type="submit" style={s.submit(busy)} disabled={busy}>
            {busy
              ? "Processing..."
              : `${isDeposit ? "Deposit" : "Withdraw"} KSh ${Number(amount || 0).toLocaleString()}`}
          </button>
        </form>
      </div>
    </div>
  );
}