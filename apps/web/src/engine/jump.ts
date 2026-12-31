/**
 * Long and triple jump: track the athlete once (slow), then measure as often as the coach corrects a moment (instant),
 * then save the key-moment stills.
 */
import { analyseJump, decodeKeypoints, withJumpBands, type Band, type JumpOptions, type JumpResult, type KeypointsFile } from '@stridewise/biomech';
import { captureStills } from '../video/decoder';
import { renderSkeletonStills, trackVideo, type KeyframeStill, type RunOutput, type TrackInput, type Tracked } from './run';

export type JumpSource = { kind: 'video'; file: File } | { kind: 'keypoints'; file: KeypointsFile; name?: string };
export type TrackedJump = Tracked & { file: File | null };

export async function trackJump(source: JumpSource, inp: Omit<TrackInput, 'zoom'>): Promise<TrackedJump> {
  if (source.kind === 'keypoints') {
    const { frames, width, height } = decodeKeypoints(source.file);
    return { frames, width, height, multiFrames: 0, cameraMoved: false, keypoints: source.file, poseMode: 'keypoints file', file: null };
  }
  return { ...(await trackVideo(source.file, { ...inp, zoom: true })), file: source.file };
}

export const measureJump = (t: TrackedJump, heightCm: number, bands: Band[], o: JumpOptions): JumpResult =>
  analyseJump(t.frames, { heightCm }, { ...o, multiPersonFrames: t.multiFrames, cameraMoved: t.cameraMoved }, withJumpBands(bands));

export async function finishJump(t: TrackedJump, result: JumpResult): Promise<RunOutput> {
  let keyframes: KeyframeStill[] = [];
  let stillsFromVideo = false;
  if (t.file) {
    try {
      const shots = await captureStills(t.file, result.keyframes.map((k) => k.tMs), t.width, t.height);
      keyframes = result.keyframes.map((k, i) => ({ ...k, dataUrl: shots[i] }));
      stillsFromVideo = true;
    } catch (e) {
      console.warn('Could not capture video stills; using skeleton stills instead', e);
    }
  }
  if (!keyframes.length) keyframes = renderSkeletonStills(result, t.frames, t.width, t.height, 'side');
  return { result, keypoints: t.keypoints, frames: t.frames, keyframes, stillsFromVideo, width: t.width, height: t.height, decode: t.decode, poseMode: t.poseMode };
}
