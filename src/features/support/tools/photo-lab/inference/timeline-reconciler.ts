import type { ActionEvent, FramePrediction } from './types';

/** Ghi đè `event.start` bằng `event.end` của cùng động tác, giữ thứ tự theo frame bắt đầu. */
export function upsertEvent(events: readonly ActionEvent[], event: ActionEvent): ActionEvent[] {
  const rest = events.filter(
    (e) => e.group !== event.group || e.start_frame !== event.start_frame,
  );
  return [...rest, event].sort((a, b) => a.start_frame - b.start_frame);
}

/** Dự đoán của đúng frame đang xem; `predictions` đã tăng dần theo `frame_index`. */
export function findPredictionAtFrame(
  predictions: readonly FramePrediction[],
  frameIndex: number,
): FramePrediction | null {
  let lo = 0;
  let hi = predictions.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const current = predictions[mid].frame_index;
    if (current === frameIndex) return predictions[mid];
    if (current < frameIndex) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

export function formatTechnique(label: string, side: string): string {
  if (side === 'LEFT') return `${label} · Trái`;
  if (side === 'RIGHT') return `${label} · Phải`;
  return label;
}
