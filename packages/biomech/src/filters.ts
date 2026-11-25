/** Linear interpolation over runs of NaN no longer than maxGap samples. Longer gaps stay NaN. */
export function fillGaps(x: number[], maxGap: number): number[] {
  const y = x.slice();
  let i = 0;
  while (i < y.length) {
    if (!Number.isNaN(y[i])) { i++; continue; }
    let j = i;
    while (j < y.length && Number.isNaN(y[j])) j++;
    const gap = j - i;
    if (i > 0 && j < y.length && gap <= maxGap) {
      const a = y[i - 1], b = y[j];
      for (let k = 0; k < gap; k++) y[i + k] = a + ((b - a) * (k + 1)) / (gap + 1);
    }
    i = j;
  }
  return y;
}

/**
 * Zero-lag 2nd-order Butterworth low-pass (forward + backward pass).
 * Assumes uniform sampling: resample to a uniform rate first if timestamps are irregular.
 * The cutoff is corrected for the double pass (Winter, factor 0.802).
 */
export function lowpass(x: number[], fs: number, cutoffHz: number): number[] {
  if (x.length < 6) return x.slice();
  const fc = Math.min(cutoffHz / 0.802, fs * 0.45);
  const w = Math.tan((Math.PI * fc) / fs);
  const k = Math.SQRT2;
  const n = 1 / (1 + k * w + w * w);
  const b0 = w * w * n, b1 = 2 * b0, b2 = b0;
  const a1 = 2 * (w * w - 1) * n, a2 = (1 - k * w + w * w) * n;
  const pass = (s: number[]) => {
    const out = new Array<number>(s.length);
    let x1 = s[0], x2 = s[0], y1 = s[0], y2 = s[0];
    for (let i = 0; i < s.length; i++) {
      const y = b0 * s[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = s[i]; y2 = y1; y1 = y; out[i] = y;
    }
    return out;
  };
  const pad = Math.min(x.length - 1, Math.round(fs / 2));
  const head = x.slice(1, pad + 1).reverse().map((v) => 2 * x[0] - v);
  const tail = x.slice(-pad - 1, -1).reverse().map((v) => 2 * x[x.length - 1] - v);
  const padded = [...head, ...x, ...tail];
  const fwd = pass(padded);
  const bwd = pass(fwd.reverse()).reverse();
  return bwd.slice(pad, pad + x.length);
}

/** Central-difference derivative per second. */
export function derivative(x: number[], tMs: number[]): number[] {
  return x.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(x.length - 1, i + 1);
    const dt = (tMs[b] - tMs[a]) / 1000;
    return dt > 0 ? (x[b] - x[a]) / dt : 0;
  });
}

export const median = (x: number[]) => {
  const s = x.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const percentile = (x: number[], p: number) => {
  const s = x.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
};

/** Hampel filter: replace samples more than k scaled MADs from the window median with the median. NaN-aware. */
export function hampel(x: number[], half = 3, k = 3): number[] {
  const y = x.slice();
  for (let i = 0; i < x.length; i++) {
    if (Number.isNaN(x[i])) continue;
    const w: number[] = [];
    for (let j = Math.max(0, i - half); j <= Math.min(x.length - 1, i + half); j++) if (!Number.isNaN(x[j])) w.push(x[j]);
    if (w.length < 3) continue;
    const m = median(w);
    const mad = 1.4826 * median(w.map((v) => Math.abs(v - m)));
    if (mad > 0 && Math.abs(x[i] - m) > k * mad) y[i] = m;
  }
  return y;
}

/** Low-pass each contiguous run of finite samples separately; NaN runs stay NaN. */
export function lowpassNaN(x: number[], fs: number, cutoffHz: number): number[] {
  const y = x.slice();
  let i = 0;
  while (i < x.length) {
    if (Number.isNaN(x[i])) {
      i++;
      continue;
    }
    let j = i;
    while (j < x.length && !Number.isNaN(x[j])) j++;
    const seg = lowpass(x.slice(i, j), fs, cutoffHz);
    for (let k = 0; k < seg.length; k++) y[i + k] = seg[k];
    i = j;
  }
  return y;
}

/** Linear resampling of (t, x) onto a uniform grid. A grid point between a NaN neighbour stays NaN. */
export function resample(tMs: number[], x: number[], grid: number[]): number[] {
  const out = new Array<number>(grid.length).fill(NaN);
  let j = 0;
  for (let i = 0; i < grid.length; i++) {
    const t = grid[i];
    while (j < tMs.length - 2 && tMs[j + 1] < t) j++;
    if (t < tMs[0] || t > tMs[tMs.length - 1]) continue;
    const t0 = tMs[j],
      t1 = tMs[j + 1] ?? t0;
    if (t1 === t0) {
      out[i] = x[j];
      continue;
    }
    const f = (t - t0) / (t1 - t0);
    const a = x[j],
      b = x[j + 1];
    if (Number.isNaN(a) || Number.isNaN(b)) {
      out[i] = f < 0.5 ? a : b;
      continue;
    }
    out[i] = a + f * (b - a);
  }
  return out;
}

export const mean = (x: number[]) => {
  const s = x.filter((v) => Number.isFinite(v));
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN;
};

export const finite = (x: number[]) => x.filter((v) => Number.isFinite(v));

/** Value of x at fractional index f (linear interpolation). */
export function at(x: number[], f: number): number {
  if (!Number.isFinite(f)) return NaN;
  const i = Math.floor(f);
  if (i < 0 || i >= x.length) return NaN;
  if (i === x.length - 1) return x[i];
  const r = f - i;
  return x[i] + r * (x[i + 1] - x[i]);
}
