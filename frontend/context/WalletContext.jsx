//context/WalletContext.jsx
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import * as api from "../services/api.js";
import { AuthContext } from "./AuthContext.jsx";

export const WalletContext = createContext(null);

const NOTICE_MS = 6000;

export function WalletProvider({ children }) {
  const auth = useContext(AuthContext);
  const [balance, setBalance] = useState("0.00");
  const [currency, setCurrency] = useState("KES");
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isProcessingDeposit, setIsProcessingDeposit] = useState(false);
  const [depositStatus, setDepositStatus] = useState(null);
  const [pollInterval, setPollInterval] = useState(null);
  const [notice, setNotice] = useState(null); // { id, kind, text } — success toast for deposit/withdraw
  const noticeTimerRef = useRef(null);

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = null;
    setNotice(null);
  }, []);

  const showNotice = useCallback((kind, text) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ id: Date.now(), kind, text });
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  useEffect(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!auth?.isAuthenticated) return;
    try {
      const data = await api.getWallet();
      setBalance(data.balance);
      setCurrency(data.currency);
    } catch {
      // handled globally by the api client's error interceptor
    }
  }, [auth?.isAuthenticated]);

  const refreshTransactions = useCallback(async () => {
    if (!auth?.isAuthenticated) return;
    setLoading(true);
    try {
      const data = await api.getTransactions();
      setTransactions(data.results || data);
    } finally {
      setLoading(false);
    }
  }, [auth?.isAuthenticated]);

  // ============================================================
  // Deposit
  // ============================================================
  const initiateDeposit = useCallback(async ({ phoneNumber, amount }) => {
    if (!auth?.isAuthenticated) {
      throw new Error("Please login to make a deposit");
    }

    setIsProcessingDeposit(true);
    setDepositStatus({ action: "deposit", status: "PENDING", message: "Initiating payment..." });

    try {
      const response = await api.initiateDeposit({ phoneNumber, amount });

      if (response.success) {
        setDepositStatus({
          action: "deposit",
          status: "PENDING",
          message: "STK Push sent. Please check your phone and enter M-Pesa PIN.",
          checkoutRequestId: response.data.checkout_request_id,
          depositId: response.data.deposit_id,
          isMock: response.data.is_mock || false,
        });

        // Start polling for deposit status
        const poll = api.pollDepositStatus(
          response.data.checkout_request_id,
          // onSuccess
          (result) => {
            setDepositStatus({
              action: "deposit",
              status: "COMPLETED",
              message: "Payment successful! Your wallet has been credited.",
              data: result.data,
            });
            setIsProcessingDeposit(false);
            showNotice(
              "success",
              `Deposit of KSh ${Number(amount).toLocaleString()} successful. Your wallet has been credited.`
            );
            refreshWallet();
            refreshTransactions();
          },
          // onError
          (error) => {
            setDepositStatus({
              action: "deposit",
              status: "FAILED",
              message: error || "Payment failed. Please try again.",
            });
            setIsProcessingDeposit(false);
          },
          // onTimeout
          (timeoutMsg) => {
            setDepositStatus({
              action: "deposit",
              status: "TIMEOUT",
              message: timeoutMsg || "Payment timeout. Please check your M-Pesa statement.",
            });
            setIsProcessingDeposit(false);
          }
        );

        setPollInterval(poll);
        return response;
      } else {
        setDepositStatus({
          action: "deposit",
          status: "FAILED",
          message: response.error || "Failed to initiate payment.",
        });
        setIsProcessingDeposit(false);
        throw new Error(response.error || "Failed to initiate payment");
      }
    } catch (error) {
      setDepositStatus({
        action: "deposit",
        status: "FAILED",
        message: error.message || "Failed to initiate payment.",
      });
      setIsProcessingDeposit(false);
      throw error;
    }
  }, [auth?.isAuthenticated, refreshWallet, refreshTransactions, showNotice]);

  const checkDepositStatus = useCallback(async (checkoutRequestId) => {
    try {
      const response = await api.checkDepositStatus(checkoutRequestId);
      setDepositStatus({
        action: "deposit",
        status: response.status,
        message: response.status === "COMPLETED"
          ? "Payment successful! Your wallet has been credited."
          : response.status === "FAILED"
          ? response.data?.result_desc || "Payment failed"
          : "Processing payment...",
        data: response.data,
      });

      if (response.status === "COMPLETED") {
        showNotice("success", "Deposit successful. Your wallet has been credited.");
        refreshWallet();
        refreshTransactions();
        setIsProcessingDeposit(false);
        if (pollInterval) {
          clearInterval(pollInterval);
          setPollInterval(null);
        }
      } else if (response.status === "FAILED") {
        setIsProcessingDeposit(false);
        if (pollInterval) {
          clearInterval(pollInterval);
          setPollInterval(null);
        }
      }

      return response;
    } catch (error) {
      console.error("Error checking deposit status:", error);
      throw error;
    }
  }, [pollInterval, refreshWallet, refreshTransactions, showNotice]);

  const resetDepositState = useCallback(() => {
    if (pollInterval) {
      clearInterval(pollInterval);
      setPollInterval(null);
    }
    setIsProcessingDeposit(false);
    setDepositStatus(null);
  }, [pollInterval]);

  // ============================================================
  // Withdrawal
  // ============================================================
  const initiateWithdrawal = useCallback(async ({ amount }) => {
    if (!auth?.isAuthenticated) {
      throw new Error("Please login to make a withdrawal");
    }

    setIsProcessingDeposit(true);
    setDepositStatus({ action: "withdraw", status: "PENDING", message: "Processing withdrawal..." });

    try {
      const response = await api.initiateWithdrawal({ amount });

      if (response.success) {
        const text = `Withdrawal of KSh ${Number(amount).toLocaleString()} submitted successfully.`;
        setDepositStatus({
          action: "withdraw",
          status: "COMPLETED",
          message: text,
          data: response.data,
        });
        showNotice("success", text);

        refreshWallet();
        refreshTransactions();
        setIsProcessingDeposit(false);
        return response;
      } else {
        setDepositStatus({
          action: "withdraw",
          status: "FAILED",
          message: response.error?.message || response.error || "Failed to process withdrawal.",
        });
        setIsProcessingDeposit(false);
        throw new Error(response.error?.message || response.error || "Failed to process withdrawal");
      }
    } catch (error) {
      setDepositStatus({
        action: "withdraw",
        status: "FAILED",
        message: error.message || "Failed to process withdrawal.",
      });
      setIsProcessingDeposit(false);
      throw error;
    }
  }, [auth?.isAuthenticated, refreshWallet, refreshTransactions, showNotice]);

  // ============================================================
  // Cleanup polling on unmount
  // ============================================================
  useEffect(() => {
    return () => {
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [pollInterval]);

  // Called by GameContext whenever a WS event reports a new balance, so the
  // wallet UI updates instantly without waiting for a REST refetch.
  const setBalanceFromServer = useCallback((newBalance) => {
    setBalance(newBalance);
  }, []);

  return (
    <WalletContext.Provider
      value={{
        balance,
        currency,
        transactions,
        loading,
        isProcessingDeposit,
        depositStatus,
        notice,
        dismissNotice,
        refreshWallet,
        refreshTransactions,
        setBalanceFromServer,
        initiateDeposit,
        checkDepositStatus,
        resetDepositState,
        initiateWithdrawal,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

// Custom hook for using wallet context
export function useWallet() {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error("useWallet must be used within a WalletProvider");
  }
  return context;
}