//hooks/useWebSocket.js
import { useCallback, useEffect, useRef, useState } from "react";
import { getProfile, tokenStore } from "../services/api.js";

const WS_URL = import.meta.env.VITE_WS_URL || "ws://192.168.100.25:8000/ws/aviator/";

const HEARTBEAT_INTERVAL_MS = 15000;
const MAX_RECONNECT_DELAY_MS = 10000;
const TOKEN_REFRESH_MARGIN_MS = 30000;

function tokenExpiresSoon(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part));
    return payload.exp * 1000 - Date.now() < TOKEN_REFRESH_MARGIN_MS;
  } catch {
    return true; // unreadable token -> treat as expired and try to refresh
  }
}

// An expired access token makes the server REJECT the socket handshake, and
// nothing else would refresh it while the player sits on the game screen.
// Piggyback on the axios interceptor: any authenticated call that 401s
// triggers the refresh flow and stores the new token.
async function getFreshAccessToken() {
  let token = tokenStore.getAccess();
  if (!token) return null;
  if (tokenExpiresSoon(token)) {
    try {
      await getProfile();
    } catch {
      // refresh failed; the interceptor already redirects to /login if needed
    }
    token = tokenStore.getAccess();
  }
  return token;
}

/**
 * Manages a single authenticated WebSocket connection to the Aviator room, with
 * automatic reconnect (exponential backoff), token refresh before every connect,
 * and a ping/pong heartbeat. Consumers pass an `onMessage` callback; connection
 * status is exposed as `status`. Pass `enabled=false` to stay disconnected
 * (e.g. while logged out).
 */
export function useWebSocket(onMessage, enabled = true) {
  const [status, setStatus] = useState("disconnected"); // disconnected | connecting | connected
  const socketRef = useRef(null);
  const heartbeatRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const onMessageRef = useRef(onMessage);
  const manuallyClosedRef = useRef(false);
  const connectingRef = useRef(false);

  onMessageRef.current = onMessage;

  const clearTimers = () => {
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    heartbeatRef.current = null;
    reconnectTimerRef.current = null;
  };

  const connect = useCallback(async () => {
    // Reset BEFORE the guard so a StrictMode connect/disconnect/connect
    // sequence doesn't leave the in-flight connect believing it was cancelled.
    manuallyClosedRef.current = false;
    if (connectingRef.current) return;

    const existing = socketRef.current;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    connectingRef.current = true;
    setStatus("connecting");

    let token = null;
    try {
      token = await getFreshAccessToken();
    } finally {
      connectingRef.current = false;
    }

    if (manuallyClosedRef.current) return; // disconnect() ran while we were refreshing
    if (!token) {
      setStatus("disconnected");
      return;
    }

    const socket = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
    socketRef.current = socket;

    socket.onopen = () => {
      // Ignore events from a socket that's already been superseded.
      if (socketRef.current !== socket) return;
      setStatus("connected");
      reconnectAttemptRef.current = 0;
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      heartbeatRef.current = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "ping" }));
        }
      }, HEARTBEAT_INTERVAL_MS);
    };

    socket.onmessage = (event) => {
      if (socketRef.current !== socket) return;
      try {
        const data = JSON.parse(event.data);
        onMessageRef.current?.(data);
      } catch {
        // ignore malformed frames
      }
    };

    socket.onclose = () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (socketRef.current !== socket) return;
      setStatus("disconnected");
      if (!manuallyClosedRef.current) {
        const delay = Math.min(1000 * 2 ** reconnectAttemptRef.current, MAX_RECONNECT_DELAY_MS);
        reconnectAttemptRef.current += 1;
        // connect() re-checks the token, so a rejected/expired one gets refreshed
        reconnectTimerRef.current = setTimeout(connect, delay);
      }
    };

    socket.onerror = () => {
      socket.close();
    };
  }, []);

  const disconnect = useCallback(() => {
    manuallyClosedRef.current = true;
    clearTimers();
    socketRef.current?.close();
  }, []);

  const requestStateSync = useCallback(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: "state.request" }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    connect();

    // Browsers throttle timers in background tabs; when the player comes back,
    // reconnect immediately instead of waiting out the backoff.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const s = socketRef.current;
      if (!s || s.readyState === WebSocket.CLOSING || s.readyState === WebSocket.CLOSED) {
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectAttemptRef.current = 0;
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      disconnect();
    };
  }, [enabled, connect, disconnect]);

  return { status, requestStateSync, disconnect, reconnect: connect };
}