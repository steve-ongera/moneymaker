import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://192.168.100.25:8000/api/v1";

const ACCESS_TOKEN_KEY = "mm_access_token";
const REFRESH_TOKEN_KEY = "mm_refresh_token";

export const tokenStore = {
  getAccess: () => localStorage.getItem(ACCESS_TOKEN_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_TOKEN_KEY),
  set: (access, refresh) => {
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  },
  clear: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  },
};

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  const token = tokenStore.getAccess();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Queue concurrent requests while a token refresh is in flight, so we don't fire
// multiple refresh calls at once.
let isRefreshing = false;
let pendingQueue = [];

function resolveQueue(error, token = null) {
  pendingQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(token);
  });
  pendingQueue = [];
}

// Turns any DRF error response body into a single readable string.
// Handles: {"error": {"message": "..."}}, {"detail": "..."},
// {"non_field_errors": ["..."]}, and field-level errors like
// {"password": ["This password is too common."]}.
function extractErrorMessage(data) {
  if (!data) return "Something went wrong. Please try again.";
  if (typeof data === "string") return data;
  if (data.error?.message) return data.error.message;
  if (data.detail) return data.detail;
  if (Array.isArray(data.non_field_errors) && data.non_field_errors[0]) {
    return data.non_field_errors[0];
  }
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && typeof val[0] === "string") {
      return val[0];
    }
    if (typeof val === "string") return val;
  }
  return "Something went wrong. Please try again.";
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;

    if (!error.response) {
      return Promise.reject({ networkError: true, message: "Network error — please check your connection." });
    }

    if (error.response.status === 401 && !original._retry && tokenStore.getRefresh()) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({ resolve, reject });
        }).then((token) => {
          original.headers.Authorization = `Bearer ${token}`;
          return client(original);
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post(`${API_BASE_URL}/auth/token/refresh/`, {
          refresh: tokenStore.getRefresh(),
        });
        tokenStore.set(data.access, tokenStore.getRefresh());
        resolveQueue(null, data.access);
        original.headers.Authorization = `Bearer ${data.access}`;
        return client(original);
      } catch (refreshError) {
        resolveQueue(refreshError, null);
        tokenStore.clear();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    if (error.response.status === 403) {
      return Promise.reject({ forbidden: true, message: "You don't have permission to do that." });
    }

    const message = extractErrorMessage(error.response.data);
    return Promise.reject({ message, status: error.response.status, raw: error.response.data });
  }
);


// ============================================================
// Auth (phone number + password)
// ============================================================
export async function register({ phone_number, password, password2 }) {
  const { data } = await client.post("/auth/register/", { phone_number, password, password2 });
  // The backend now returns { access, refresh, user } so the new player is signed in straight away.
  tokenStore.set(data.access, data.refresh);
  return data;
}

export async function login(phoneNumber, password) {
  const { data } = await client.post("/auth/login/", { phone_number: phoneNumber, password });
  tokenStore.set(data.access, data.refresh);
  return data;
}

export function logout() {
  tokenStore.clear();
}

export async function getProfile() {
  const { data } = await client.get("/me/");
  return data;
}

// Forgot password: step 1 sends a code to the player's WhatsApp, step 2 sets the new password.
export async function forgotPassword(phoneNumber) {
  const { data } = await client.post("/auth/forgot-password/", { phone_number: phoneNumber });
  return data; // { success, reset_token, message }
}

export async function resetPassword({ resetToken, code, password, password2 }) {
  const { data } = await client.post("/auth/reset-password/", {
    reset_token: resetToken,
    code,
    password,
    password2,
  });
  return data;
}

// ============================================================
// Wallet
// ============================================================
export async function getWallet() {
  const { data } = await client.get("/wallet/");
  return data;
}

export async function getTransactions(page = 1) {
  const { data } = await client.get("/wallet/transactions/", { params: { page } });
  return data;
}

// ============================================================
// Deposits (M-Pesa STK Push)
// ============================================================
export async function initiateDeposit({ phoneNumber, amount }) {
  const { data } = await client.post("/deposit/initiate/", {
    phone_number: phoneNumber,
    amount: amount.toString(),
  });
  return data;
}

export async function checkDepositStatus(checkoutRequestId) {
  const { data } = await client.get(`/deposit/status/${checkoutRequestId}/`);
  return data;
}

export async function pollDepositStatus(checkoutRequestId, onSuccess, onError, onTimeout) {
  let attempts = 0;
  const maxAttempts = 30; // 30 * 5 seconds = 2.5 minutes
  const interval = 5000; // 5 seconds

  const poll = setInterval(async () => {
    attempts++;
    try {
      const response = await checkDepositStatus(checkoutRequestId);

      if (response.status === "COMPLETED") {
        clearInterval(poll);
        if (onSuccess) onSuccess(response);
        return;
      } else if (response.status === "FAILED") {
        clearInterval(poll);
        if (onError) onError(response.data?.result_desc || "Payment failed");
        return;
      }

      // If max attempts reached, timeout
      if (attempts >= maxAttempts) {
        clearInterval(poll);
        if (onTimeout) onTimeout("Payment timeout. Please check your M-Pesa statement.");
      }
    } catch (error) {
      console.error("Polling error:", error);
      // Don't stop polling on network errors
    }
  }, interval);

  return poll;
}

// ============================================================
// Withdrawals
// ============================================================
export async function initiateWithdrawal({ amount }) {
  const { data } = await client.post("/withdrawal/initiate/", {
    amount: amount.toString(),
  });
  return data;
}

// ============================================================
// Aviator
// ============================================================
export async function getCurrentRound() {
  const { data } = await client.get("/aviator/current-round/");
  return data;
}

export async function getGameHistory() {
  const { data } = await client.get("/aviator/history/");
  return data;
}

export async function getBetHistory(page = 1) {
  const { data } = await client.get("/aviator/my-bets/", { params: { page } });
  return data;
}

export async function placeBet({ amount, requestId, autoCashoutMultiplier }) {
  const { data } = await client.post("/aviator/bet/", {
    amount,
    request_id: requestId,
    auto_cashout_multiplier: autoCashoutMultiplier || null,
  });
  return data;
}

export async function cashOut({ betId, requestId }) {
  const { data } = await client.post("/aviator/cashout/", {
    bet_id: betId,
    request_id: requestId,
  });
  return data;
}

export async function verifyFairness({ serverSeed, serverSeedHash, clientSeed, nonce }) {
  const { data } = await client.post("/aviator/fairness/verify/", {
    server_seed: serverSeed,
    server_seed_hash: serverSeedHash,
    client_seed: clientSeed,
    nonce,
  });
  return data;
}

export default client;