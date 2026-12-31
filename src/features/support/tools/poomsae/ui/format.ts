import type { SessionPhase } from '../pipeline/session';

export const PHASE_LABEL: Record<SessionPhase, string> = {
  idle: 'Sẵn sàng',
  'loading-model': 'Đang tải mô hình nhận diện',
  'preparing-camera': 'Đang mở camera',
  ready: 'Camera sẵn sàng',
  analyzing: 'Đang phân tích video',
  recording: 'Đang ghi và chấm điểm',
  draining: 'Đang xử lý các khung hình còn lại',
  recognizing: 'Đang nhận diện động tác',
  scoring: 'Đang tổng hợp điểm',
  done: 'Hoàn tất',
  error: 'Có lỗi',
};

export const BUSY_PHASES: readonly SessionPhase[] = ['loading-model', 'preparing-camera', 'analyzing', 'recording', 'draining', 'recognizing', 'scoring'];

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const fmt1 = (n: number) => n.toFixed(1);
export const mmss = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export function formatDate(ts: number): string {
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ts);
}
