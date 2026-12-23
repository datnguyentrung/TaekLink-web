// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
export interface Vec3 { x: number; y: number; z: number }
export interface Landmark extends Vec3 { visibility?: number }
/** Flat joint array: [x,y,z,vis] * 33 */
export const NUM_LANDMARKS = 33;
export const STRIDE = 4;
export const LM = { nose: 0, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28 } as const;
/** BlazePose skeleton topology (standard MediaPipe pose connections). */
export const POSE_CONNECTIONS: [number, number][] = [
  [0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,8],[9,10],
  [11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[17,19],
  [12,14],[14,16],[16,18],[16,20],[16,22],[18,20],
  [11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28],
  [27,29],[28,30],[29,31],[30,32],[27,31],[28,32],
];
export function flatten(lms: Landmark[]): number[] {
  const out = new Array(NUM_LANDMARKS * STRIDE);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    const l = lms[i];
    out[i * 4] = l.x; out[i * 4 + 1] = l.y; out[i * 4 + 2] = l.z; out[i * 4 + 3] = l.visibility ?? 1;
  }
  return out;
}
