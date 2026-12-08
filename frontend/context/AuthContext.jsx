//context/AuthContext.jsx
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as api from "../services/api.js";
import { tokenStore } from "../services/api.js";

export const AuthContext = createContext(null);

// Log the player out after this long without any interaction.
const INACTIVITY_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 hours
const CHECK_EVERY_MS = 30 * 1000;
const WRITE_THROTTLE_MS = 5 * 1000;
const LAST_ACTIVITY_KEY = "mm_last_activity";
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll", "mousemove"];

function readLastActivity() {
  try {
    return Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeLastActivity(ts) {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(ts));
  } catch {
    // storage unavailable — inactivity tracking simply degrades
  }
}

function clearLastActivity() {
  try {
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {
    // ignore
  }
}

function isInactiveTooLong() {
  const last = readLastActivity();
  return last > 0 && Date.now() - last > INACTIVITY_LIMIT_MS;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    api.logout();
    clearLastActivity();
    setUser(null);
  }, []);

  const loadProfile = useCallback(async () => {
    if (!tokenStore.getAccess()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      // Came back after being away too long: end the session instead of resuming it.
      if (isInactiveTooLong()) {
        api.logout();
        clearLastActivity();
        setUser(null);
        return;
      }
      const profile = await api.getProfile();
      writeLastActivity(Date.now());
      setUser(profile);
    } catch {
      tokenStore.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Inactivity watcher — only runs while someone is signed in.
  useEffect(() => {
    if (!user) return undefined;

    let lastWrite = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite > WRITE_THROTTLE_MS) {
        lastWrite = now;
        writeLastActivity(now);
      }
    };

    const check = () => {
      if (isInactiveTooLong()) logout();
    };

    // Phones freeze timers while the screen is off, so also check the moment
    // the page becomes visible again.
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, onActivity, { passive: true })
    );
    document.addEventListener("visibilitychange", onVisible);
    const id = setInterval(check, CHECK_EVERY_MS);

    return () => {
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(id);
    };
  }, [user, logout]);

  // Players sign in with phone number + password
  const login = async (phoneNumber, password) => {
    await api.login(phoneNumber, password);
    writeLastActivity(Date.now());
    await loadProfile();
  };

  // api.register() now stores the tokens the backend returns, so the new player
  // is already signed in — no second login call (it used to send an email).
  const register = async ({ phone_number, password, password2 }) => {
    await api.register({ phone_number, password, password2 });
    writeLastActivity(Date.now());
    await loadProfile();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}