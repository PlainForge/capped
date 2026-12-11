import { createContext, useContext, useEffect, useState } from 'react';

// Big screens show Profile, Spending and Group settings side by side as three columns ("panes").
// A page inside a pane gets { groupId } from this context (its route may not carry one) and hides
// the buttons that only move between those three pages.
export const PaneContext = createContext(null);
export const usePane = () => useContext(PaneContext);

export const WIDE_QUERY = '(min-width: 1200px)';

export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia?.(WIDE_QUERY).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE_QUERY);
    if (!mq) return undefined;
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}
