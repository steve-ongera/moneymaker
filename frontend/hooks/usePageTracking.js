// hooks/usePageTracking.js
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "../services/analytics.js";

/** Records one anonymous page view every time the visitor lands on a new route. */
export function usePageTracking() {
  const { pathname } = useLocation();
  const last = useRef("");

  useEffect(() => {
    if (last.current === pathname) return; // React StrictMode runs effects twice in dev
    last.current = pathname;
    trackPageView(pathname);
  }, [pathname]);
}