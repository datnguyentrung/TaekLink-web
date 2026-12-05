/**
 * Đồng bộ timeline video giữa operator (web) và giám định (mobile).
 *
 * Server là nguồn sự thật: mỗi snapshot mang `mediaOffsetMs` = vị trí video tại thời điểm server
 * phát snapshot. Client ghi lại thời điểm nhận (`receivedAt`, performance.now) rồi tự ngoại suy vị trí
 * hiện tại bằng đồng hồ cục bộ, nên hai thiết bị chỉ lệch nhau bằng chênh lệch độ trễ mạng.
 */
import type { PracticeStatus } from './practice.types';

/** Lệch quá ngưỡng này (ms) thì tua lại cho khớp; nhỏ hơn thì để video tự chạy, tránh giật. */
export const DRIFT_SEEK_THRESHOLD_MS = 200;
/** Khoảng nghỉ tối thiểu giữa hai lần tự tua để không bị vòng lặp tua khi video seek kém chính xác. */
export const RESEEK_COOLDOWN_MS = 1_000;

/** Bù sai lệch nhỏ mà không làm gián đoạn bộ giải mã bằng currentTime. */
export function syncPlaybackRate(currentMs: number, expectedMs: number): number {
  const drift = expectedMs - currentMs;
  if (Math.abs(drift) <= DRIFT_SEEK_THRESHOLD_MS) return 1;
  return drift > 0 ? 1.02 : 0.98;
}

export function expectedPositionMs(
  status: PracticeStatus,
  mediaOffsetMs: number,
  receivedAt: number,
  now: number,
): number {
  if (status !== 'RUNNING') return mediaOffsetMs;
  return mediaOffsetMs + Math.max(0, now - receivedAt);
}

export function shouldReseek(
  currentMs: number,
  expectedMs: number,
  sinceLastSeekMs: number,
  force = false,
): boolean {
  // Tua chủ động/lúc bắt đầu vẫn căn chính xác; khi đang phát chỉ tua nếu lệch lớn.
  if (Math.abs(currentMs - expectedMs) <= (force ? DRIFT_SEEK_THRESHOLD_MS : 1_000)) return false;
  return force || sinceLastSeekMs >= RESEEK_COOLDOWN_MS;
}
