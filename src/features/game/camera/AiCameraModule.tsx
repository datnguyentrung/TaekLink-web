import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../state/useGameStore';

/**
 * Isolated AI Camera Module (GDD Ch.03 & C03).
 * - Feature-flagged OFF by default (`featureFlags.aiCameraEnabled`).
 * - Requires explicit parent consent (`policy.cameraConsentGranted`).
 * - Never records/uploads video or raw landmarks; stops tracks immediately on hide/back/revoke.
 */
export function AiCameraModule({
  targetReps,
  durationSec,
  onComplete,
  onFallbackQuiz,
}: {
  targetReps: number;
  durationSec: number;
  onComplete: (reps: number, outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE') => void;
  onFallbackQuiz: () => void;
}) {
  const { policy, featureFlags } = useGameStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<'IDLE' | 'CALIBRATING' | 'ACTIVE' | 'ERROR'>('IDLE');
  const [reps] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopCameraTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        stopCameraTracks();
        setStatus('ERROR');
        setErrorMsg('Camera đã tự động đóng khi chuyển tab để bảo vệ quyền riêng tư.');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopCameraTracks();
    };
  }, []);

  useEffect(() => {
    if (status !== 'ACTIVE') return;
    const t = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          stopCameraTracks();
          onComplete(reps, reps >= targetReps ? 'PASS' : 'FAIL');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [status, reps, targetReps, onComplete]);

  if (!featureFlags.aiCameraEnabled || !policy.cameraConsentGranted || policy.cameraProfile === 'P0') {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-sm text-amber-100">
        <p className="font-semibold">Camera AI hiện chưa bật</p>
        <p className="mt-1 text-xs text-amber-200/80">
          Tính năng nhận diện động tác qua camera đang được tắt để bảo vệ quyền riêng tư của em. Em có thể làm bài Kiến thức thay thế để nhận đủ điểm &amp; Vàng (G)!
        </p>
        <button
          type="button"
          onClick={onFallbackQuiz}
          className="mt-3 min-h-[44px] w-full rounded-xl bg-amber-500 px-4 py-2 font-bold text-slate-950"
        >
          Chuyển sang Quiz thay thế (Đủ 100% thưởng)
        </button>
      </div>
    );
  }

  const startCamera = async () => {
    try {
      setStatus('CALIBRATING');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 640 }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      // 2s calibration window per GDD Ch.03
      window.setTimeout(() => setStatus('ACTIVE'), 2000);
    } catch {
      stopCameraTracks();
      setStatus('ERROR');
      setErrorMsg('Không thể mở camera. Em có thể chuyển sang Quiz thay thế.');
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-4">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span>Số lần hợp lệ: <strong className="text-emerald-400">{reps}/{targetReps}</strong></span>
        <span>Còn lại: <strong>{timeLeft}s</strong></span>
      </div>
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-slate-950">
        <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
        {status === 'CALIBRATING' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 p-4 text-center text-sm text-cyan-200">
            Đang hiệu chỉnh khung hình toàn thân (2 giây)...
          </div>
        )}
      </div>
      {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}
      <div className="flex gap-2">
        {status === 'IDLE' && (
          <button type="button" onClick={startCamera} className="min-h-[44px] flex-1 rounded-xl bg-emerald-500 font-bold text-slate-950">
            Bắt đầu Camera
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            stopCameraTracks();
            onFallbackQuiz();
          }}
          className="min-h-[44px] flex-1 rounded-xl border border-slate-600 bg-slate-800 px-3 text-xs font-semibold text-slate-200"
        >
          Dừng / Chuyển Quiz
        </button>
      </div>
    </div>
  );
}
