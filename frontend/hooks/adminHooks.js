// hooks/adminHooks.js
import { useEffect, useState } from "react";

/**
 * Calls `fn` immediately and then every `ms` while the tab is visible.
 * `fn` should be wrapped in useCallback — when its identity changes
 * (e.g. a filter changed) the hook reloads straight away.
 */
export function usePolling(fn, ms = 8000) {
  useEffect(() => {
    fn();
    const t = setInterval(() => {
      if (!document.hidden) fn();
    }, ms);
    return () => clearInterval(t);
  }, [fn, ms]);
}

export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}