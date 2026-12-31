import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StallError, watchQuiet, withLimit } from '../src/video/watchdog';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('watchQuiet', () => {
  it('fires once after a quiet spell, and touch() starts the wait again', () => {
    const quiet = vi.fn();
    const dog = watchQuiet(1000, quiet);
    vi.advanceTimersByTime(800);
    dog.touch();
    vi.advanceTimersByTime(800);
    expect(quiet).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(quiet).toHaveBeenCalledTimes(1);
  });
  it('does not count time while work is in hand, however slow', () => {
    const quiet = vi.fn();
    let busy = true;
    watchQuiet(1000, quiet, () => busy);
    vi.advanceTimersByTime(60_000);
    expect(quiet).not.toHaveBeenCalled();
    busy = false;
    vi.advanceTimersByTime(1250);
    expect(quiet).toHaveBeenCalledTimes(1);
  });
  it('does not count time the page spent frozen in the background', () => {
    const quiet = vi.fn();
    watchQuiet(1000, quiet);
    vi.setSystemTime(Date.now() + 10 * 60_000); // the clock jumps, but no timer ran
    vi.advanceTimersByTime(250);
    expect(quiet).not.toHaveBeenCalled();
  });
});

describe('withLimit', () => {
  it('passes results and errors through', async () => {
    await expect(withLimit(Promise.resolve(7), 1000, 'x')).resolves.toBe(7);
    await expect(withLimit(Promise.reject(new Error('no')), 1000, 'x')).rejects.toThrow('no');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('gives up on a promise that never settles', async () => {
    const p = expect(withLimit(new Promise(() => {}), 1000, 'the decoder')).rejects.toBeInstanceOf(StallError);
    await vi.advanceTimersByTimeAsync(1500);
    await p;
  });
  it('stops at once when cancelled', async () => {
    const ctrl = new AbortController();
    const p = expect(withLimit(new Promise(() => {}), 1000, 'x', ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
    ctrl.abort();
    await p;
    expect(vi.getTimerCount()).toBe(0);
  });
});
