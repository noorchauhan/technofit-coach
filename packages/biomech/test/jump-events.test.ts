import { describe, expect, it } from 'vitest';
import { detectFirstHopTakeoff, type JumpPoseFrame } from '../src/jumps/events.js';

function makeFrame(
  frameIndex: number,
  leftY: number,
  rightY: number,
  leftVis = 0.95,
  rightVis = 0.95
): JumpPoseFrame {
  return {
    frameIndex,
    timeSec: frameIndex / 30,
    leftAnkle: { x: 0.48, y: leftY, visibility: leftVis },
    rightAnkle: { x: 0.52, y: rightY, visibility: rightVis },
  };
}

describe('detectFirstHopTakeoff', () => {
  it('returns null for standing/prep frames only', () => {
    const frames = Array.from(
      { length: 25 },
      (_, i) => makeFrame(i, 0.85, 0.85)
    );

    expect(detectFirstHopTakeoff(frames, 2)).toBeNull();
  });

  it('detects the first hop takeoff after startFrameIndex', () => {
    const frames = Array.from({ length: 25 }, (_, i) => {
      if (i >= 15 && i <= 19) {
        return makeFrame(i, 0.72, 0.85);
      }

      return makeFrame(i, 0.85, 0.85);
    });

    expect(detectFirstHopTakeoff(frames, 2)).toEqual({
      frameIndex: 15,
      timeSec: 15 / 30,
      foot: 'L',
    });
  });

  it('ignores 1-frame jitter', () => {
    const frames = Array.from({ length: 25 }, (_, i) => {
      if (i === 14) {
        return makeFrame(i, 0.7, 0.85);
      }

      return makeFrame(i, 0.85, 0.85);
    });

    expect(detectFirstHopTakeoff(frames, 2)).toBeNull();
  });
});