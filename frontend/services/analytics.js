// services/analytics.js
// Anonymous page-view beacon for the PLAYER site (never called from /admin).
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://192.168.100.25:8000/api/v1";

// Don't pollute real statistics with development traffic.
const DEV_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

let firstViewOfSession = true;

function randomId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function stableId(storage, key) {
  try {
    let value = storage.getItem(key);
    if (!value) {
      value = randomId();
      storage.setItem(key, value);
    }
    return value;
  } catch {
    return randomId(); // storage blocked (private mode) — still counts, just not as a returning visitor
  }
}

function externalReferrer() {
  try {
    const host = new URL(document.referrer).hostname;
    return host && host !== window.location.hostname ? host : "";
  } catch {
    return "";
  }
}

export function trackPageView(path) {
  try {
    if (DEV_HOST.test(window.location.hostname)) return;

    const body = {
      path,
      visitor_id: stableId(localStorage, "mm_vid"),
      session_id: stableId(sessionStorage, "mm_sid"),
      // the referrer only describes how the visitor ARRIVED, so send it once per session
      referrer: firstViewOfSession ? externalReferrer() : "",
    };
    firstViewOfSession = false;

    fetch(`${API_BASE_URL}/track/pageview/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  } catch {
    /* analytics must never break the app */
  }
}