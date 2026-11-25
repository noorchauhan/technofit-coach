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
