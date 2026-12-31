/**
 * Waiting without hanging. A phone can stop answering part-way (decoder, video element or pose model), and a
 * plain `await` then waits for ever. These helpers give up only after real, visible waiting time:
 * a page in the background is frozen or slowed, so each check adds at most two ticks, whatever the clock says.
 */
const TICK_MS = 250;

export class StallError extends Error {
  constructor(what: string) {
    super(`Timed out waiting for ${what}`);
    this.name = 'StallError';
  }
}

export type Quiet = { touch(): void; stop(): void };

/** Calls `onQuiet` once when `ms` pass without a touch(). Time while `busy()` is true does not count. */
export function watchQuiet(ms: number, onQuiet: () => void, busy: () => boolean = () => false): Quiet {
  let quiet = 0;
  let last = Date.now();
  const id = setInterval(() => {
    const now = Date.now();
    const step = Math.min(now - last, 2 * TICK_MS);
    last = now;
    if (busy()) quiet = 0;
    else quiet += Math.max(0, step);
    if (quiet >= ms) {
      clearInterval(id);
      onQuiet();
    }
  }, TICK_MS);
  return {
    touch: () => {
      quiet = 0;
    },
    stop: () => clearInterval(id),
  };
}

/** The promise, or a StallError after `ms` of waiting. Rejects at once with the signal's AbortError on cancel. */
export function withLimit<T>(promise: Promise<T>, ms: number, what: string, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => done(() => reject(new DOMException('Analysis cancelled', 'AbortError')));
    const dog = watchQuiet(ms, () => done(() => reject(new StallError(what))));
    const done = (settle: () => void) => {
      dog.stop();
      signal?.removeEventListener('abort', abort);
      settle();
    };
    promise.then(
      (v) => done(() => resolve(v)),
      (e) => done(() => reject(e)),
    );
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}
