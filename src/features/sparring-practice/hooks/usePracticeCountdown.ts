import { useEffect, useState } from 'react';
import type { PracticeStatus } from '../domain/practice.types';

const COUNTDOWN_DURATION_MS = 3_000;
const MAX_CLOCK_SKEW_MS = 1_500;

export function usePracticeCountdown(
  status: PracticeStatus,
  countdownEndsAtEpochMs: number,
): number | null {
  const [countdown, setCountdown] = useState<{ endsAt: number; seconds: number } | null>(null);

  useEffect(() => {
    if (status !== 'COUNTDOWN') {
      return;
    }

    const now = Date.now();
    const rawRemaining = countdownEndsAtEpochMs - now;
    const targetEndMs =
      countdownEndsAtEpochMs > 0 &&
      rawRemaining > 0 &&
      Math.abs(rawRemaining - COUNTDOWN_DURATION_MS) <= MAX_CLOCK_SKEW_MS
        ? countdownEndsAtEpochMs
        : now + COUNTDOWN_DURATION_MS;

    const update = () => {
      const remaining = Math.max(0, targetEndMs - Date.now());
      const next = Math.max(1, Math.min(3, Math.ceil(remaining / 1000)));
      setCountdown({ endsAt: countdownEndsAtEpochMs, seconds: next });
    };

    update();
    const interval = setInterval(update, 100);
    return () => {
      clearInterval(interval);
      setCountdown(null);
    };
  }, [countdownEndsAtEpochMs, status]);

  // Ignore a value left over from an earlier countdown.
  return status === 'COUNTDOWN' && countdown?.endsAt === countdownEndsAtEpochMs
    ? countdown.seconds
    : null;
}

export function formatPracticeStatusLabel(
  status: PracticeStatus,
  countdownSeconds: number | null,
  connecting = false,
): string {
  if (connecting) return 'ĐANG KẾT NỐI';
  switch (status) {
    case 'WAITING':
      return 'CHỜ SẴN SÀNG';
    case 'COUNTDOWN':
      return countdownSeconds ? `ĐẾM NGƯỢC ${countdownSeconds}` : 'CHUẨN BỊ';
    case 'RUNNING':
      return 'ĐANG CHẤM ĐIỂM';
    case 'PAUSED':
      return 'TẠM DỪNG';
    case 'FINISHED':
      return 'KẾT THÚC';
    case 'CLOSED':
      return 'ĐÃ ĐÓNG';
  }
}

export function getPracticeWinnerLabel(redScore: number, blueScore: number): string {
  if (redScore > blueScore) return 'ĐỎ THẮNG';
  if (blueScore > redScore) return 'XANH THẮNG';
  return 'HÒA';
}
