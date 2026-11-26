import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/client';

export type AsyncState<T> = { data: T | undefined; error: string | null; loading: boolean; reload: () => void; setData: (d: T) => void };

/** Load data for a screen; re-runs when deps change. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fnRef
      .current()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(errorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, setData };
}

export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtShortDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const fmtDateTime = (ms: number) => `${fmtDate(ms)}, ${fmtTime(ms)}`;
/** "Today", "Yesterday", or "Mon 24 Nov 2026": headings for lists grouped by day. */
export function dayHeading(ms: number, now = Date.now()) {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const diff = Math.round((day(now) - day(ms)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
export const fmtPace = (sPerKm: number | null | undefined) => {
  if (!sPerKm) return '';
  const m = Math.floor(sPerKm / 60),
    s = Math.round(sPerKm % 60);
  return `${m}:${String(s).padStart(2, '0')} /km`;
};
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
export const useDocumentTitle = (title: string) => {
  useEffect(() => {
    document.title = title ? `${title} · Stridewise` : 'Stridewise';
  }, [title]);
};
