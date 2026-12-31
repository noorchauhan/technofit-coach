/**
 * Frame-accurate decoding with real presentation timestamps (never assume fps).
 *
 * Primary: mp4box.js demux + WebCodecs VideoDecoder (MP4 / MOV).
 * Fallback: <video> element stepped frame by frame, with requestVideoFrameCallback giving the true media time.
 * Frames are downscaled so the long side is <= maxLongSide and rotated to display orientation.
 */

import { withLimit, watchQuiet } from './watchdog';

export type DecodedFrame = { bitmap: ImageBitmap; tMs: number; index: number };
export type DecodeInfo = {
  method: 'webcodecs' | 'video-element';
  width: number; // output frame size after rotation and downscale
  height: number;
  durationMs: number;
  frameCount: number | null;
  nominalFps: number | null;
  rotation: number;
  codec: string;
};
export type DecodeOptions = {
  maxLongSide?: number;
  signal?: AbortSignal;
  onInfo?: (info: DecodeInfo) => void;
  forceFallback?: boolean;
  /** analyse at most this many seconds from the start (default 20; the protocol asks for 8 to 15) */
  maxDurationS?: number;
  /** decoding starts again from the first frame with the fallback: forget every frame received so far */
  onRestart?: () => void | Promise<void>;
};

export const DEFAULT_MAX_DURATION_S = 20;

/** No decoder activity at all for this long means it has stopped. Slow pose work does not count (it has its own limit). */
const DECODER_QUIET_MS = 10_000;
/** A decoder that stops at the very end has already given us the run: keep it when this share of the frames arrived. */
const ENOUGH_FRAMES = 0.95;

/** An error from the caller's onFrame (the pose model, not the video): another decoder would not help. */
class FrameHandlerError extends Error {
  constructor(readonly original: unknown) {
    super('The frame handler failed');
  }
}

const abortErr = () => new DOMException('Analysis cancelled', 'AbortError');

function outSize(w: number, h: number, rotation: number, maxLong: number) {
  const rw = rotation % 180 === 0 ? w : h;
  const rh = rotation % 180 === 0 ? h : w;
  const s = Math.min(1, maxLong / Math.max(rw, rh));
  return { width: Math.round(rw * s), height: Math.round(rh * s), scale: s };
}

/** Draw a source (VideoFrame / video element) rotated and scaled into an ImageBitmap. */
async function toBitmap(src: CanvasImageSource & { displayWidth?: number }, srcW: number, srcH: number, rotation: number, width: number, height: number) {
  if (rotation === 0 && typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(src as ImageBitmapSource, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium' });
    } catch {
      /* fall through to canvas */
    }
  }
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const dw = rotation % 180 === 0 ? width : height;
  const dh = rotation % 180 === 0 ? height : width;
  ctx.drawImage(src, 0, 0, srcW, srcH, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  return createImageBitmap(canvas as unknown as ImageBitmapSource);
}

function rotationFromMatrix(m: ArrayLike<number> | undefined): number {
  if (!m || m.length < 4) return 0;
  const a = m[0] / 65536,
    b = m[1] / 65536;
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

export async function decodeVideo(file: Blob, onFrame: (f: DecodedFrame) => Promise<void>, opts: DecodeOptions = {}): Promise<DecodeInfo> {
  const maxLong = opts.maxLongSide ?? 1280;
  const canWebCodecs = typeof VideoDecoder !== 'undefined' && typeof EncodedVideoChunk !== 'undefined';
  if (canWebCodecs && !opts.forceFallback) {
    try {
      return await decodeWebCodecs(file, onFrame, maxLong, opts);
    } catch (e) {
      if (e instanceof FrameHandlerError) throw e.original;
      if ((e as Error).name === 'AbortError') throw e;
      console.warn('WebCodecs path failed, using the video element fallback:', e);
      await opts.onRestart?.();
    }
  }
  return decodeVideoElement(file, onFrame, maxLong, opts);
}

// ---------------- WebCodecs + mp4box ----------------

type Mp4Sample = { cts: number; duration: number; timescale: number; is_sync: boolean; offset: number; size: number; data?: Uint8Array };

/**
 * The parts of the file mp4box needs. For an ordinary phone recording that is the index only (ftyp + moov, a few
 * hundred KB): holding a whole 4K clip in memory, twice, can crash a phone's browser tab. Sample offsets in the
 * index count from the start of the file, so frames are read from it one at a time. Fragmented files keep their
 * index in many pieces and are read whole.
 */
async function readIndex(file: Blob): Promise<{ buffer: ArrayBuffer; whole: boolean }> {
  const parts: Blob[] = [];
  let pos = 0;
  let moov = false;
  let fragmented = false;
  while (pos + 8 <= file.size) {
    const head = new DataView(await file.slice(pos, pos + 16).arrayBuffer());
    let size = head.getUint32(0);
    const type = String.fromCharCode(head.getUint8(4), head.getUint8(5), head.getUint8(6), head.getUint8(7));
    if (size === 1 && head.byteLength >= 16) size = head.getUint32(8) * 2 ** 32 + head.getUint32(12);
    else if (size === 0) size = file.size - pos; // runs to the end of the file
    if (size < 8) break;
    if (type === 'ftyp' || type === 'moov') parts.push(file.slice(pos, pos + size));
    if (type === 'moov') moov = true;
    if (type === 'moof') {
      fragmented = true;
      break;
    }
    pos += size;
  }
  if (moov && !fragmented) return { buffer: await new Blob(parts).arrayBuffer(), whole: false };
  return { buffer: await file.arrayBuffer(), whole: true };
}

async function decodeWebCodecs(file: Blob, onFrame: (f: DecodedFrame) => Promise<void>, maxLong: number, opts: DecodeOptions): Promise<DecodeInfo> {
  const MP4Box = await import('mp4box');
  const index = await readIndex(file);
  if (opts.signal?.aborted) throw abortErr();
  const mp4 = MP4Box.createFile();
  let samples: Mp4Sample[] = [];
  let track: any = null;
  let description: Uint8Array | undefined;
  await new Promise<void>((resolve, reject) => {
    mp4.onError = (_mod: string, msg: string) => reject(new Error(`Could not read the video file: ${msg}`));
    mp4.onReady = (info: any) => {
      track = info.videoTracks?.[0];
      if (!track) {
        reject(new Error('No video track found'));
        return;
      }
      const trak = (mp4 as any).getTrackById(track.id);
      for (const entry of trak.mdia.minf.stbl.stsd.entries) {
        const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
        if (box) {
          const stream = new MP4Box.DataStream(undefined, 0, MP4Box.Endianness.BIG_ENDIAN);
          box.write(stream);
          description = new Uint8Array(stream.buffer, 8); // skip the box header
          break;
        }
      }
      if (!index.whole) {
        samples = (mp4 as any).getTrackSamplesInfo(track.id) as Mp4Sample[];
        resolve();
        return;
      }
      mp4.setExtractionOptions(track.id, null, { nbSamples: Infinity });
      mp4.start();
    };
    mp4.onSamples = (_id: number, _user: unknown, s: Mp4Sample[]) => {
      for (const x of s) samples.push(x);
      if (track && samples.length >= track.nb_samples) resolve();
    };
    const b = MP4Box.MP4BoxBuffer.fromArrayBuffer(index.buffer, 0);
    mp4.appendBuffer(b);
    mp4.flush();
    // some files deliver fewer samples than nb_samples; resolve once parsing is done
    setTimeout(() => (samples.length ? resolve() : reject(new Error('No video samples found'))), 50);
  });
  if (!track || !samples.length) throw new Error('No video samples found');

  const codedW = track.video?.width ?? track.track_width;
  const codedH = track.video?.height ?? track.track_height;
  const rotation = rotationFromMatrix(track.matrix);
  const config: VideoDecoderConfig = { codec: track.codec.startsWith('vp08') ? 'vp8' : track.codec, codedWidth: codedW, codedHeight: codedH, ...(description ? { description } : {}) };
  const support = await withLimit(VideoDecoder.isConfigSupported(config), DECODER_QUIET_MS, 'the video decoder', opts.signal);
  if (!support.supported) throw new Error(`This browser can’t decode ${track.codec}`);

  const { width, height } = outSize(codedW, codedH, rotation, maxLong);
  const sortedAll = samples.slice().sort((a, b) => a.cts - b.cts);
  const t0 = sortedAll[0].cts / sortedAll[0].timescale;
  const maxS = opts.maxDurationS ?? DEFAULT_MAX_DURATION_S;
  const sorted = sortedAll.filter((s) => s.cts / s.timescale - t0 <= maxS);
  const durS = (sorted[sorted.length - 1].cts - sorted[0].cts) / sorted[0].timescale;
  const info: DecodeInfo = {
    method: 'webcodecs',
    width,
    height,
    durationMs: durS * 1000,
    frameCount: sorted.length,
    nominalFps: sorted.length > 1 ? (sorted.length - 1) / Math.max(durS, 1e-6) : null,
    rotation,
    codec: track.codec,
  };
  opts.onInfo?.(info);

  let count = 0;
  let chain: Promise<void> = Promise.resolve();
  let pending = 0;
  let failure: unknown = null;
  let stalled = false;
  const stopped = () => !!failure || stalled || !!opts.signal?.aborted;

  // Quiet = nothing decoded, fed or processed. While frames are with the pose model the decoder is not to blame.
  let wake: () => void = () => {};
  const stall = new Promise<void>((resolve) => (wake = resolve));
  const dog = watchQuiet(
    DECODER_QUIET_MS,
    () => {
      stalled = true;
      wake();
    },
    () => pending > 0,
  );
  opts.signal?.addEventListener('abort', wake, { once: true });

  const decoder = new VideoDecoder({
    output: (frame) => {
      dog.touch();
      const tMs = (frame.timestamp / 1e6 - t0) * 1000;
      // Frames past the length cap are dropped before they count as in flight: counting them first
      // left `pending` stuck above the back-pressure limit and the feed loop waited forever.
      if (stopped() || tMs > maxS * 1000 + 1) {
        frame.close();
        return;
      }
      pending++;
      const i = count++;
      // Copy and release the decoder's frame straight away. Phones have only a few hardware frame buffers;
      // holding them while the pose model works can stop the decoder for good.
      const copy = withLimit(
        toBitmap(frame as unknown as CanvasImageSource, frame.displayWidth, frame.displayHeight, rotation, width, height),
        DECODER_QUIET_MS,
        'a video frame',
      ).finally(() => frame.close());
      copy.catch(() => {}); // handled below, in frame order
      chain = chain
        .then(async () => {
          const bitmap = await copy;
          if (failure || opts.signal?.aborted) {
            bitmap.close();
            return;
          }
          try {
            await onFrame({ bitmap, tMs, index: i });
          } catch (e) {
            throw new FrameHandlerError(e);
          }
        })
        .catch((e) => {
          failure ??= e;
          wake();
        })
        .finally(() => {
          pending--;
        });
    },
    error: (e) => {
      failure ??= e;
      wake();
    },
  });

  try {
    decoder.configure(config);
    for (const s of samples) {
      if (stopped()) break;
      if (s.cts / s.timescale - t0 > maxS + 1) continue; // decode order: keep a little slack for reordered frames
      while ((decoder.decodeQueueSize > 4 || pending > 3) && !stopped()) await new Promise((r) => setTimeout(r, 4));
      if (stopped()) break;
      const data = s.data ?? (await withLimit(file.slice(s.offset, s.offset + s.size).arrayBuffer(), DECODER_QUIET_MS, 'the video file', opts.signal));
      if (stopped()) break;
      decoder.decode(
        new EncodedVideoChunk({
          type: s.is_sync ? 'key' : 'delta',
          timestamp: Math.round((s.cts * 1e6) / s.timescale),
          duration: Math.round((s.duration * 1e6) / s.timescale),
          data,
        }),
      );
      dog.touch();
    }
    // Some phones never finish flush(), so the watchdog can end the wait.
    if (!stopped()) await Promise.race([decoder.flush(), stall]);
  } catch (e) {
    if (!stalled) failure ??= e;
  } finally {
    dog.stop();
    opts.signal?.removeEventListener('abort', wake);
    try {
      if (decoder.state !== 'closed') decoder.close();
    } catch {
      /* already closed */
    }
  }
  if (opts.signal?.aborted) throw abortErr();
  await chain; // each frame has its own limit, here and in the pose engine
  if (opts.signal?.aborted) throw abortErr();
  if (failure) throw failure;
  if (count === 0) throw new Error('No frames decoded');
  if (stalled) {
    if (count < sorted.length * ENOUGH_FRAMES) throw new Error(`The decoder stopped after ${count} of ${sorted.length} frames`);
    console.warn(`The decoder did not finish cleanly; using the ${count} of ${sorted.length} frames it gave`);
  }
  return info;
}

// ---------------- <video> element fallback ----------------

function once(el: HTMLElement, ev: string, timeoutMs = 8000, signal?: AbortSignal) {
  let off = () => {};
  const fired = new Promise<void>((resolve) => {
    const on = () => resolve();
    el.addEventListener(ev, on, { once: true });
    off = () => el.removeEventListener(ev, on);
  });
  return withLimit(fired, timeoutMs, ev, signal).finally(off);
}

/** Load a file into a hidden video element. iPhones may not load any picture until play() is called. */
async function openVideo(url: string, signal?: AbortSignal): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const loaded = once(video, 'loadeddata', 20_000, signal);
  const nudge = setTimeout(() => {
    video.play().then(
      () => video.pause(),
      () => {},
    );
  }, 2500);
  video.src = url;
  video.load();
  try {
    await loaded;
    return video;
  } catch (e) {
    closeVideo(video);
    throw e;
  } finally {
    clearTimeout(nudge);
  }
}

function closeVideo(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

async function seek(video: HTMLVideoElement, t: number, signal?: AbortSignal) {
  const seeked = once(video, 'seeked', 8000, signal);
  video.currentTime = t;
  await seeked;
}

async function measureFps(video: HTMLVideoElement, signal?: AbortSignal): Promise<number | null> {
  if (!('requestVideoFrameCallback' in video) || signal?.aborted) return null;
  const times: number[] = [];
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, 6000);
    signal?.addEventListener('abort', finish, { once: true });

    const cb = (_now: number, meta: VideoFrameCallbackMetadata) => {
      if (done || signal?.aborted) {
        finish();
        return;
      }
      times.push(meta.mediaTime);
      if (times.length >= 24 || video.ended) finish();
      else video.requestVideoFrameCallback(cb);
    };
    video.requestVideoFrameCallback(cb);
    video.playbackRate = 0.25; // slow playback so no frame is skipped while measuring
    video.play().catch(() => finish());
  });
  video.pause();
  if (signal?.aborted) return null;
  const d = times
    .slice(1)
    .map((t, i) => t - times[i])
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  if (d.length < 3) return null;
  return 1 / d[Math.floor(d.length / 2)];
}

async function decodeVideoElement(file: Blob, onFrame: (f: DecodedFrame) => Promise<void>, maxLong: number, opts: DecodeOptions): Promise<DecodeInfo> {
  const url = URL.createObjectURL(file);
  let video: HTMLVideoElement | null = null;
  try {
    video = await openVideo(url, opts.signal);
    const v = video;
    const fps = (await measureFps(v, opts.signal)) ?? 30;
    if (opts.signal?.aborted) throw abortErr();
    const { width, height } = outSize(v.videoWidth, v.videoHeight, 0, maxLong);
    const maxS = opts.maxDurationS ?? DEFAULT_MAX_DURATION_S;
    const durS = Number.isFinite(v.duration) ? Math.min(v.duration, maxS) : maxS;
    const total = Math.floor(durS * fps + 0.5);
    const info: DecodeInfo = { method: 'video-element', width, height, durationMs: durS * 1000, frameCount: total, nominalFps: fps, rotation: 0, codec: 'browser' };
    opts.onInfo?.(info);
    // The true frame time comes from requestVideoFrameCallback. Some phones never call it for a hidden video:
    // after a few misses in a row stop asking, or a second is lost on every frame.
    let misses = 'requestVideoFrameCallback' in v ? 0 : Infinity;
    let failedSeeks = 0;
    let lastT = -1;
    for (let k = 0; k < total; k++) {
      if (opts.signal?.aborted) throw abortErr();
      const target = (k + 0.5) / fps; // aim mid-frame so rounding lands on frame k
      if (target >= v.duration) break;
      let handle = 0;
      const presented =
        misses < 3
          ? new Promise<number>((resolve) => {
              handle = v.requestVideoFrameCallback((_n, meta) => resolve(meta.mediaTime));
            })
          : null;
      try {
        await seek(v, target, opts.signal);
        failedSeeks = 0;
      } catch (e) {
        if (handle) v.cancelVideoFrameCallback(handle);
        if ((e as Error).name === 'AbortError' || ++failedSeeks >= 2) throw e;
        continue; // one frame lost; the engine fills short gaps
      }
      let mediaT = k / fps; // when frame k starts, the same thing mediaTime reports
      if (presented) {
        const got = await Promise.race([presented, new Promise<null>((r) => setTimeout(() => r(null), 1000))]);
        if (got === null) {
          misses++;
          v.cancelVideoFrameCallback(handle);
        } else {
          misses = 0;
          mediaT = got;
        }
      }
      const tMs = mediaT * 1000;
      if (tMs <= lastT) continue; // same frame presented twice
      lastT = tMs;
      const bitmap = await withLimit(toBitmap(v, v.videoWidth, v.videoHeight, 0, width, height), DECODER_QUIET_MS, 'a video frame', opts.signal);
      await onFrame({ bitmap, tMs, index: k });
    }
    if (lastT < 0) throw new Error('No frames decoded');
    return info;
  } finally {
    if (video) closeVideo(video);
    URL.revokeObjectURL(url);
  }
}

/** Capture still JPEGs at given times (ms from the first frame), sized to match the analysed frames. */
export async function captureStills(file: Blob, timesMs: number[], width: number, height: number, quality = 0.82, signal?: AbortSignal): Promise<string[]> {
  const url = URL.createObjectURL(file);
  const out: string[] = [];
  let video: HTMLVideoElement | null = null;
  try {
    video = await openVideo(url, signal);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    for (const t of timesMs) {
      await seek(video, Math.max(0, t / 1000 + 0.0005), signal);
      ctx.drawImage(video, 0, 0, width, height);
      out.push(c.toDataURL('image/jpeg', quality));
    }
  } finally {
    if (video) closeVideo(video);
    URL.revokeObjectURL(url);
  }
  return out;
}
