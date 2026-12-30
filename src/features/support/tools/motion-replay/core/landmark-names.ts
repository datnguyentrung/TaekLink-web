/**
 * Official MediaPipe Pose (33) and Hand (21) landmark names.
 * Left/right follow the subject's own body (odd pose indices are left, even > 0 are right).
 */
export const POSE_LANDMARK_NAMES: readonly string[] = [
  'Nose',
  'Left Eye Inner',
  'Left Eye',
  'Left Eye Outer',
  'Right Eye Inner',
  'Right Eye',
  'Right Eye Outer',
  'Left Ear',
  'Right Ear',
  'Mouth Left',
  'Mouth Right',
  'Left Shoulder',
  'Right Shoulder',
  'Left Elbow',
  'Right Elbow',
  'Left Wrist',
  'Right Wrist',
  'Left Pinky',
  'Right Pinky',
  'Left Index',
  'Right Index',
  'Left Thumb',
  'Right Thumb',
  'Left Hip',
  'Right Hip',
  'Left Knee',
  'Right Knee',
  'Left Ankle',
  'Right Ankle',
  'Left Heel',
  'Right Heel',
  'Left Foot Index',
  'Right Foot Index',
];

export const HAND_LANDMARK_NAMES: readonly string[] = [
  'Wrist',
  'Thumb CMC',
  'Thumb MCP',
  'Thumb IP',
  'Thumb Tip',
  'Index Finger MCP',
  'Index Finger PIP',
  'Index Finger DIP',
  'Index Finger Tip',
  'Middle Finger MCP',
  'Middle Finger PIP',
  'Middle Finger DIP',
  'Middle Finger Tip',
  'Ring Finger MCP',
  'Ring Finger PIP',
  'Ring Finger DIP',
  'Ring Finger Tip',
  'Pinky MCP',
  'Pinky PIP',
  'Pinky DIP',
  'Pinky Tip',
];

export const LEFT_POSE_INDICES = new Set<number>([
  1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31,
]);

export const RIGHT_POSE_INDICES = new Set<number>([
  4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32,
]);

export const POSE_LEFT_WRIST_INDEX = 15;
export const POSE_RIGHT_WRIST_INDEX = 16;

export type PoseSide = 'left' | 'right' | 'center';

export function getPoseLandmarkSide(index: number): PoseSide {
  if (LEFT_POSE_INDICES.has(index)) return 'left';
  if (RIGHT_POSE_INDICES.has(index)) return 'right';
  return 'center';
}

export function getLandmarkName(group: 'pose' | 'leftHand' | 'rightHand', index: number): string {
  if (group === 'pose') {
    return POSE_LANDMARK_NAMES[index] ?? `Pose ${index}`;
  }
  const base = HAND_LANDMARK_NAMES[index] ?? `Landmark ${index}`;
  return `${group === 'leftHand' ? 'L' : 'R'} ${base}`;
}
