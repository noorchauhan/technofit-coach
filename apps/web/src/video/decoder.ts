/**
 * Frame-accurate decoding with real presentation timestamps (never assume fps).
 *
 * Primary: mp4box.js demux + WebCodecs VideoDecoder (MP4 / MOV).
 * Fallback: <video> element stepped frame by frame, with requestVideoFrameCallback giving the true media time.
 * Frames are downscaled so the long side is <= maxLongSide and rotated to display orientation.
 */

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
};

export const DEFAULT_MAX_DURATION_S = 20;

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
      if ((e as Error).name === 'AbortError') throw e;
      console.warn('WebCodecs path failed, using the video element fallback:', e);
    }
  }
  return decodeVideoElement(file, onFrame, maxLong, opts);
}

// ---------------- WebCodecs + mp4box ----------------

type Mp4Sample = { cts: number; duration: number; timescale: number; is_sync: boolean; data?: Uint8Array };

async function decodeWebCodecs(file: Blob, onFrame: (f: DecodedFrame) => Promise<void>, maxLong: number, opts: DecodeOptions): Promise<DecodeInfo> {
  const MP4Box = await import('mp4box');
  const buf = await file.arrayBuffer();
  if (opts.signal?.aborted) throw abortErr();
  const mp4 = MP4Box.createFile();
  const samples: Mp4Sample[] = [];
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
      mp4.setExtractionOptions(track.id, null, { nbSamples: Infinity });
      mp4.start();
    };
    mp4.onSamples = (_id: number, _user: unknown, s: Mp4Sample[]) => {
      for (const x of s) samples.push(x);
      if (track && samples.length >= track.nb_samples) resolve();
    };
    const b = MP4Box.MP4BoxBuffer.fromArrayBuffer(buf, 0);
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
  const support = await VideoDecoder.isConfigSupported(config);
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

  const MAX_PENDING = 2;
const STALL_TIMEOUT_MS = 8_000;

const withTimeout = async <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timerId = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
};
  let index = 0;
  let chain: Promise<void> = Promise.resolve();
  let pending = 0;
  let failure: unknown = null;
  const decoder = new VideoDecoder({
    output: (frame) => {
      const tMs = (frame.timestamp / 1e6 - t0) * 1000;
      // Frames past the length cap are dropped before they count as in flight: counting them first
      // left `pending` stuck above the back-pressure limit and the feed loop waited forever.
      if (tMs > maxS * 1000 + 1) {
        frame.close();
        return;
      }
      pending++;
      const i = index++;
      chain = chain
        .then(async () => {
          if (failure || opts.signal?.aborted) return;
          const bitmap = await toBitmap(frame as unknown as CanvasImageSource, frame.displayWidth, frame.displayHeight, rotation, width, height);
          frame.close();
          await onFrame({ bitmap, tMs, index: i });
        })
        .catch((e) => {
          failure = e;
        })
        .finally(() => {
          try {
            frame.close();
          } catch {
            /* already closed */
          }
          pending--;
        });
    },
    error: (e) => {
      failure = e;
    },
  });
  decoder.configure(config);

  try {
  for (const s of samples) {
    if (opts.signal?.aborted) break;
    if (s.cts / s.timescale - t0 > maxS + 1) continue; // decode order: keep a little slack for reordered frames
    if (failure) break;
    const waitStart = Date.now();
while ((decoder.decodeQueueSize > 8 || pending > MAX_PENDING) && !failure && !opts.signal?.aborted) {
  if (Date.now() - waitStart > STALL_TIMEOUT_MS) {
    failure = new Error('Decoder stalled waiting for frame buffer / back-pressure release');
    break;
  }
  await new Promise((r) => setTimeout(r, 4));
}
if (failure || opts.signal?.aborted) break;

try {
  decoder.decode(
    new EncodedVideoChunk({
      type: s.is_sync ? 'key' : 'delta',
      timestamp: Math.round((s.cts * 1e6) / s.timescale),
      duration: Math.round((s.duration * 1e6) / s.timescale),
      data: s.data!,
    }),
  );
} catch (e) {
  failure = e;
  break;
}
  }
  if (!opts.signal?.aborted && !failure) {
    try {
      await withTimeout(decoder.flush(), STALL_TIMEOUT_MS, 'VideoDecoder.flush()');
    } catch (e) {
      failure = e;
    }
  }

  await chain;
} finally {
  try {
    if (decoder.state !== 'closed') {
      decoder.close();
    }
  } catch {
    /* already closed */
  }
}
  if (opts.signal?.aborted) throw abortErr();
  if (failure) throw failure;
  if (index === 0) throw new Error('No frames decoded');
  return info;
}

// ---------------- <video> element fallback ----------------

function once(el: HTMLElement, ev: string, timeoutMs = 8000, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(abortErr());
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const onEvent = () => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      el.removeEventListener(ev, onEvent);
      reject(abortErr());
    };
    const t = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      el.removeEventListener(ev, onEvent);
      reject(new Error(`Timed out waiting for ${ev}`));
    }, timeoutMs);
    el.addEventListener(ev, onEvent, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await once(video, 'loadeddata', 15000, opts.signal);
    const fps = (await measureFps(video, opts.signal)) ?? 30;
    video.currentTime = 0;
    await once(video, 'seeked', 8000, opts.signal).catch(() => undefined);
    const { width, height } = outSize(video.videoWidth, video.videoHeight, 0, maxLong);
    const durS = Math.min(video.duration, opts.maxDurationS ?? DEFAULT_MAX_DURATION_S);
    const durationMs = durS * 1000;
    const total = Math.floor(durS * fps + 0.5);
    const info: DecodeInfo = { method: 'video-element', width, height, durationMs, frameCount: total, nominalFps: fps, rotation: 0, codec: 'browser' };
    opts.onInfo?.(info);
    const hasRvfc = 'requestVideoFrameCallback' in video;
    let lastT = -1;
    for (let k = 0; k < total; k++) {
      if (opts.signal?.aborted) throw abortErr();
      const target = (k + 0.5) / fps; // aim mid-frame so rounding lands on frame k
      if (target >= video.duration) break;
      const presented = hasRvfc
  ? new Promise<number>((resolve) => {
      let done = false;
      const finish = (t: number) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(t);
      };
      const timer = setTimeout(() => finish(target), 80);
      video.requestVideoFrameCallback((_n, meta) => finish(meta.mediaTime));
    })
  : null;
video.currentTime = target;
await once(video, 'seeked', 8000, opts.signal);
      const mediaT = presented ? await presented : target;
      const tMs = mediaT * 1000;
      if (tMs <= lastT) continue; // same frame presented twice
      lastT = tMs;
      const bitmap = await toBitmap(video, video.videoWidth, video.videoHeight, 0, width, height);
      await onFrame({ bitmap, tMs, index: k });
    }
    return info;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Capture still JPEGs at given times (ms from the first frame), sized to match the analysed frames. */
export async function captureStills(file: Blob, timesMs: number[], width: number, height: number, quality = 0.82): Promise<string[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  const out: string[] = [];
  try {
    await once(video, 'loadeddata', 15000);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    for (const t of timesMs) {
      video.currentTime = Math.max(0, t / 1000 + 0.0005);
      await once(video, 'seeked');
      ctx.drawImage(video, 0, 0, width, height);
      out.push(c.toDataURL('image/jpeg', quality));
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
  return out;
}
