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
