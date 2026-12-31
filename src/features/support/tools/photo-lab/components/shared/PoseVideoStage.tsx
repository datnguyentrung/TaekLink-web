import { useEffect, useRef, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatTimecode } from '../../core/segments';
import styles from '../../styles/photoLab.module.scss';

// Standard MediaPipe Pose skeleton connections (33 pose landmarks only)
export const POSE_CONNECTIONS: readonly [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
];

interface PoseVideoStageProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  currentTimeSec: number;
  currentFrameIndex: number;
  maxFrameIndex: number;
  isPlaying: boolean;
  /** Compact 33x4 [x, y, z, visibility] Float32Array for the current frame. */
  imageLandmarks: Float32Array | null;
  poseDetected: boolean;
  onLoadedMetadata: () => void;
  onTimeUpdate: (timeSec: number) => void;
  onEnded: () => void;
  onTogglePlay: () => void;
  onStepFrame?: (dir: -1 | 1) => void;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  extraRight?: React.ReactNode;
  overlayTopRight?: React.ReactNode;
  fillHeight?: boolean;
}

const INFERENCE_PLAYBACK_RATES = [0.25, 0.5, 1, 2] as const;

/**
 * Shared single `<video>` + `<canvas>` skeleton overlay stage reused across tabs.
 * Never remounts when switching model underline tabs.
 */
export function PoseVideoStage({
  videoRef,
  videoUrl,
  currentTimeSec,
  currentFrameIndex,
  maxFrameIndex,
  isPlaying,
  imageLandmarks,
  poseDetected,
  onLoadedMetadata,
  onTimeUpdate,
  onEnded,
  onTogglePlay,
  onStepFrame,
  playbackRate = 1,
  onPlaybackRateChange,
  extraRight,
  overlayTopRight,
  fillHeight = false,
}: PoseVideoStageProps) {
  const overlayRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = overlayRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const w = (canvas.width = video.clientWidth || 640);
      const h = (canvas.height = video.clientHeight || 360);
      ctx.clearRect(0, 0, w, h);

      if (!poseDetected || !imageLandmarks || imageLandmarks.length < 33 * 4) return;

      let drawX = 0;
      let drawY = 0;
      let drawW = w;
      let drawH = h;
      if (video.videoWidth > 0 && video.videoHeight > 0 && w > 0 && h > 0) {
        const videoRatio = video.videoWidth / video.videoHeight;
        const boxRatio = w / h;
        if (videoRatio > boxRatio) {
          drawW = w;
          drawH = w / videoRatio;
          drawY = (h - drawH) * 0.5;
        } else {
          drawH = h;
          drawW = h * videoRatio;
          drawX = (w - drawW) * 0.5;
        }
      }

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      for (const [a, b] of POSE_CONNECTIONS) {
        const ax = imageLandmarks[a * 4];
        const ay = imageLandmarks[a * 4 + 1];
        const av = imageLandmarks[a * 4 + 3];
        const bx = imageLandmarks[b * 4];
        const by = imageLandmarks[b * 4 + 1];
        const bv = imageLandmarks[b * 4 + 3];
        if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
          continue;
        }
        if (av < 0.35 || bv < 0.35) continue;
        ctx.beginPath();
        ctx.moveTo(drawX + ax * drawW, drawY + ay * drawH);
        ctx.lineTo(drawX + bx * drawW, drawY + by * drawH);
        ctx.stroke();
      }

      for (let i = 0; i < 33; i++) {
        const px = imageLandmarks[i * 4];
        const py = imageLandmarks[i * 4 + 1];
        const pv = imageLandmarks[i * 4 + 3];
        if (!Number.isFinite(px) || !Number.isFinite(py) || pv < 0.35) continue;
        const isLeft = [11, 13, 15, 23, 25, 27, 29, 31].includes(i);
        ctx.fillStyle = isLeft ? '#34d399' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(drawX + px * drawW, drawY + py * drawH, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(draw);
    ro.observe(video);
    return () => ro.disconnect();
  }, [imageLandmarks, poseDetected, videoRef]);

  return (
    <div className={`${styles.reviewVideoCard} ${fillHeight ? styles.reviewVideoCardFill : ''}`}>
      <div className={`${styles.videoOverlayStage} ${fillHeight ? styles.videoOverlayStageFill : ''}`}>
        <video
          ref={videoRef}
          src={videoUrl}
          className={`${styles.videoEl} ${fillHeight ? styles.videoElFill : ''}`}
          muted
          playsInline
          onLoadedMetadata={onLoadedMetadata}
          onTimeUpdate={() => {
            if (videoRef.current) onTimeUpdate(videoRef.current.currentTime);
          }}
          onEnded={onEnded}
        />
        <canvas ref={overlayRef} className={styles.poseOverlayCanvas} />
        {overlayTopRight ? (
          <div className={styles.videoCornerOverlay}>{overlayTopRight}</div>
        ) : null}
      </div>
      <div className={`${styles.transportRow} ${fillHeight ? styles.transportRowCompact : ''}`}>
        <div className={styles.transportGroup}>
          <Button
            variant="secondary"
            size="sm"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
          >
            {isPlaying ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {!fillHeight ? <span>{isPlaying ? 'Tạm dừng' : 'Phát'}</span> : null}
          </Button>
          {onStepFrame ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onStepFrame(-1)}
                aria-label="Lùi 1 frame"
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onStepFrame(1)}
                aria-label="Tiến 1 frame"
              >
                <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
        <span className={styles.timeReadout}>
          {formatTimecode(currentTimeSec)} · {currentFrameIndex}/{maxFrameIndex}
        </span>
        <div className={styles.transportRightGroup}>
          {onPlaybackRateChange ? (
            <div className={styles.inferZoomPresets} role="group" aria-label="Tốc độ phát video">
              {INFERENCE_PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={`${styles.inferZoomPresetBtn} ${
                    playbackRate === rate ? styles.inferZoomPresetBtnActive : ''
                  }`}
                  onClick={() => onPlaybackRateChange(rate)}
                  aria-pressed={playbackRate === rate}
                  data-testid={`playback-rate-${rate}`}
                  title={`Tốc độ phát ${rate}x`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          ) : null}
          {extraRight ?? null}
        </div>
      </div>
    </div>
  );
}
