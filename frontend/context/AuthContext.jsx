//context/AuthContext.jsx
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as api from "../services/api.js";
import { tokenStore } from "../services/api.js";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    if (!tokenStore.getAccess()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await api.getProfile();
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

  // Players sign in with phone number + password
  const login = async (phoneNumber, password) => {
    await api.login(phoneNumber, password);
    await loadProfile();
  };

  // api.register() now stores the tokens the backend returns, so the new player
  // is already signed in — no second login call (it used to send an email).
  const register = async ({ phone_number, password, password2 }) => {
    await api.register({ phone_number, password, password2 });
    await loadProfile();
  };

  const logout = () => {
    api.logout();
    setUser(null);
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