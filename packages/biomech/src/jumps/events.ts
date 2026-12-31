
export type JumpFoot = 'L' | 'R';

export interface JumpPoint {
  x: number;
  y: number;
  visibility?: number;
}

export interface JumpPoseFrame {
  frameIndex: number;
  timeSec: number;
  leftAnkle: JumpPoint;
  rightAnkle: JumpPoint;
}

// Find the approximate ground position from the initial frames.
export function estimateGroundY(
  frames: JumpPoseFrame[],
  startIndex = 0,
  count = 10
): number {
  const groundPositions: number[] = [];

  for (let i = startIndex; i < startIndex + count && i < frames.length; i++) {
    groundPositions.push(
      Math.max(frames[i].leftAnkle.y, frames[i].rightAnkle.y)
    );
  }

  if (groundPositions.length === 0) return 0.85;

  groundPositions.sort((a, b) => a - b);

  return groundPositions[Math.floor(groundPositions.length / 2)];
}

// Detect the first sustained ankle lift after Start.
export function detectFirstHopTakeoff(
  frames: JumpPoseFrame[],
  startFrameIndex = 0
): {
  frameIndex: number;
  timeSec: number;
  foot: JumpFoot;
} | null {
  const groundY = estimateGroundY(frames, startFrameIndex);

  const liftThreshold = 0.045;
  const minAirborneFrames = 3;

  let leftCount = 0;
  let rightCount = 0;

  let leftStart: JumpPoseFrame | null = null;
  let rightStart: JumpPoseFrame | null = null;

  for (let i = startFrameIndex + 10; i < frames.length; i++) {
    const frame = frames[i];

    // Check left ankle.
    if (groundY - frame.leftAnkle.y >= liftThreshold) {
      if (leftCount === 0) leftStart = frame;
      leftCount++;
    } else {
      leftCount = 0;
      leftStart = null;
    }

    // Check right ankle.
    if (groundY - frame.rightAnkle.y >= liftThreshold) {
      if (rightCount === 0) rightStart = frame;
      rightCount++;
    } else {
      rightCount = 0;
      rightStart = null;
    }

    // Return the first confirmed take-off.
    if (leftCount >= minAirborneFrames && leftStart) {
      return {
        frameIndex: leftStart.frameIndex,
        timeSec: leftStart.timeSec,
        foot: 'L'
      };
    }

    if (rightCount >= minAirborneFrames && rightStart) {
      return {
        frameIndex: rightStart.frameIndex,
        timeSec: rightStart.timeSec,
        foot: 'R'
      };
    }
  }

  return null;
}
